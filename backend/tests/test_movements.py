"""Cada roteiro e cada movimento, do início ao laudo, com medidas conhecidas."""

import io
from datetime import date
from functools import partial
from pathlib import Path

import pytest
from pypdf import PdfReader
from sqlalchemy import select

from app import jobs
from app import models as m
from app.core.config import settings
from app.rom import DEFINITIONS, ROMEngine, definition
from tests.test_api import assessment, patient
from tests.test_limits import limb
from tests.test_video import enqueue, setup_video

BODY = ["whole_body", "shoulder", "spine", "hip", "knee", "ankle", "sports"]


def text_of(pdf):
    pages = [page.extract_text() for page in PdfReader(io.BytesIO(pdf)).pages]
    return " ".join(" ".join(pages).split()), len(pages)


class Provider:
    """Devolve, a cada quadro, a pose que o teste escolheu para aquele instante."""

    version = "fixture/movimentos"

    def __init__(self, at):
        self.at = at

    def detect(self, rgb, timestamp):
        return self.at(timestamp)

    def close(self):
        pass


@pytest.fixture
def worker(db, monkeypatch):
    monkeypatch.setattr(jobs, "SessionLocal", db.app_sessions)
    process = jobs.process_job

    def run(at):
        job = jobs.claim()
        with db() as session:
            token = session.get(m.ProcessingJob, job).run_token
        seen = partial(process, provider_factory=lambda: Provider(at))
        monkeypatch.setattr(jobs, "process_job", seen)
        jobs.run_job(job, token)

    return run


@pytest.mark.parametrize("name", BODY)
def test_each_protocol_starts_with_its_own_steps(auth, catalog, name):
    versions = auth.get("/protocols").json()["versions"]
    (version,) = [v for v in versions if v["id"].split("@")[0] == name]
    started = auth.post(
        "/assessment-protocols",
        json={"patient_id": patient(auth)["id"], "version_id": version["id"]},
    ).json()["assessment_id"]
    run = auth.get(f"/assessment-protocols/{started}").json()
    assert run["snapshot"] == version["definition"]
    planned = [step["key"] for step in version["definition"]["steps"]]
    assert [step["step_key"] for step in run["steps"]] == planned


@pytest.mark.parametrize("movement", DEFINITIONS)
def test_each_movement_from_video_to_history(auth, db, video, worker, movement):
    frontal = definition(movement)["plane"] == "frontal"
    person = patient(auth)

    def begin(side):
        return auth.post(
            "/rom/assessments",
            json={"patient_id": person["id"], "movement": movement, "side": side},
        )

    assert begin("bilateral").status_code == (201 if frontal else 422)
    a = {"id": begin("right").json()["assessment_id"]}
    media = auth.post(
        f"/assessments/{a['id']}/videos",
        files={"file": ("a.webm", video.read_bytes(), "video/webm")},
        data={"view": "anterior" if frontal else "lateral_right"},
    )
    assert enqueue(auth, a, media.json()).status_code == 202

    # Começa parado em 20°, vai a 80° e volta a 40°.
    def at(timestamp):
        degrees = {0: 20, 200: 20, 400: 20, 600: 50, 800: 80}.get(timestamp, 40)
        inner = degrees if movement.startswith("shoulder") else 180 - degrees
        return limb(movement, inner, 640, 480)

    worker(at)
    analysis = auth.get("/assessments/" + a["id"]).json()["analyses"][0]
    (saved,) = analysis["rom_measurements"]
    peak = 20 if movement.endswith("extension") else 80
    assert saved["side"] == "right"
    assert saved["peak_value"] == pytest.approx(peak, abs=0.01)
    assert saved["excursion"] == pytest.approx(60, abs=0.01)
    series = auth.get(f"/analyses/{analysis['id']}/series").json()
    values = [f["measurements"]["values"]["right_rom"] for f in series]
    pick = min if movement.endswith("extension") else max
    assert pick(values) == pytest.approx(saved["peak_value"])
    (listed, *_) = auth.get(f"/patients/{person['id']}/rom").json()
    assert listed["movement"] == movement
    assert listed["peak_value"] == saved["peak_value"]
    text, _ = text_of(auth.get(f"/assessments/{a['id']}/report").content)
    assert ("%.1f" % peak) in text


def test_video_without_a_person_gives_no_number(auth, video, worker):
    """Tudo coberto: falha explicada, sem medida inventada. O próximo funciona."""
    a, media = setup_video(auth, video)
    enqueue(auth, a, media)
    worker(lambda _: [])
    shown = auth.get("/assessments/" + a["id"]).json()
    assert shown["analyses"] == [] and shown["jobs"][0]["state"] == "failed"
    assert "Nenhum frame" in shown["jobs"][0]["error"]

    a, media = setup_video(auth, video)
    enqueue(auth, a, media)
    worker(lambda _: limb("knee_flexion", 90, 640, 480))
    shown = auth.get("/assessments/" + a["id"]).json()
    assert shown["jobs"][0]["state"] == "succeeded"
    # O que não foi visto continua sem valor, e nunca vira zero.
    for measure in shown["analyses"][0]["measurements"]:
        if measure["value"] is None:
            assert measure["details"]["reason"]


def test_broken_video_does_not_stop_the_queue(auth, db, video, worker):
    """O arquivo passou na entrada e se estragou depois no disco."""
    a, media = setup_video(auth, video)
    enqueue(auth, a, media)
    with db() as session:
        key = session.scalar(select(m.AssessmentMedia.storage_key))
    stored = Path(settings().storage_dir) / key
    stored.write_bytes(stored.read_bytes()[: stored.stat().st_size // 2])
    worker(lambda _: limb("knee_flexion", 90, 640, 480))
    shown = auth.get("/assessments/" + a["id"]).json()
    assert shown["analyses"] == [] and shown["jobs"][0]["state"] == "failed"
    b, media = setup_video(auth, video)
    enqueue(auth, b, media)
    worker(lambda _: limb("knee_flexion", 90, 640, 480))
    assert auth.get("/assessments/" + b["id"]).json()["jobs"][0]["state"] == "succeeded"


def test_gap_in_the_series_has_no_invented_speed():
    engine = ROMEngine(definition("knee_flexion"))
    records = []
    for index, value in enumerate([10, 20, None, None, 60, 70]):
        points = [] if value is None else limb("knee_flexion", 180 - value, 640, 480)
        found, quality = engine.measure(
            points, 640, 480, "lateral_right", "rom", "right", 0.7
        )
        records.append(
            {
                "frame_index": index,
                "timestamp_ms": index * 100,
                "measurements": {v["key"]: v for v in found},
                "quality": quality,
            }
        )
    engine.summarize(records, "lateral_right", "rom", "right", 10)
    speeds = [record["velocity"]["right_rom"] for record in records]
    assert [speed is None for speed in speeds] == [True, False, True, True, True, False]
    assert records[2]["measurements"]["right_rom"]["details"]["reason"]


def test_long_report_is_complete_on_every_page(auth):
    """Notas no limite, com acentos: nada cortado, e o excesso é recusado."""
    a = assessment(auth)
    url = "/assessments/" + a["id"]
    line = "Observação número {:04d}: rotação, tração e coração à direita.\n"
    notes = "".join(line.format(n) for n in range(320))[:20000].strip()
    assert auth.patch(url, json={"notes": notes + "x" * 20000}).status_code == 422
    assert auth.patch(url, json={"notes": notes}).status_code == 200
    assert auth.get(url).json()["notes"] == notes
    text, pages = text_of(auth.get(url + "/report").content)
    assert pages > 3
    for number in range(notes.count("\n")):
        assert f"Observação número {number:04d}: rotação" in text


def test_same_name_in_two_unicode_forms(auth):
    """ "José" pode chegar em um ou em dois caracteres: são achados do mesmo jeito."""
    ids = set()
    for name in ("Jos\u00e9 Gra\u00e7a", "Jose\u0301 Grac\u0327a"):
        body = {"name": name, "birth_date": str(date(1990, 1, 1))}
        ids.add(auth.post("/patients", json=body).json()["id"])
    for typed in ("JOSE", "jos\u00e9", "jose\u0301", "GRACA"):
        found = auth.post("/patients/search", json={"q": typed}).json()["items"]
        assert {item["id"] for item in found} == ids, typed
