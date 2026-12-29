"""Quem pode abrir cada rota da API, e o que cada um encontra lá.

As rotas vêm da própria aplicação: rota nova sem regra declarada reprova aqui.
"""

import re

import pytest
from sqlalchemy import func, select

from app import jobs
from app import models as m
from app.main import app
from tests.test_access_admin import platform  # noqa: F401
from tests.test_api import upload
from tests.test_clinic_members import login
from tests.test_protocols_rom import pose
from tests.test_two_factor import OPEN
from tests.test_video import enqueue, setup_video

ROUTES = [
    (method, path)
    for path, methods in app.openapi()["paths"].items()
    for method in methods
]
CLOSED = [route for route in ROUTES if route[1] not in OPEN]
# Valem para qualquer conta que entrou, seja qual for o papel.
ACCOUNT = [route for route in CLOSED if route[1].startswith("/auth/")]
PLATFORM = [route for route in CLOSED if route[1].startswith("/platform/")]
CLINIC_ADMIN = [route for route in CLOSED if route[1].startswith("/admin/")] + [
    ("post", "/patients/{patient_id}/archive")
]
CLINIC = [route for route in CLOSED if route not in ACCOUNT + PLATFORM]


def ask(client, route, **options):
    method, path = route
    return client.request(method, re.sub(r"\{\w+\}", "x", path), **options)


def rows(session):
    """Quantas linhas há em cada tabela: uma recusa não pode mudar nenhuma."""
    return {
        table.name: session.scalar(select(func.count()).select_from(table))
        for table in m.Base.metadata.sorted_tables
    }


def test_no_route_opens_without_a_session(client, db):
    with db() as session:
        before = rows(session)
    for route in CLOSED:
        answer = ask(client, route, json={})
        assert answer.status_code == 401, (route, answer.text)
    with db() as session:
        assert rows(session) == before


@pytest.mark.parametrize("origin", ["http://localhost:3000", "https://outro.site"])
def test_no_other_site_can_write(auth, db, origin):
    """Sem o cabeçalho próprio, ou vindo de outro endereço, nada é gravado."""
    if origin == "http://localhost:3000":
        del auth.headers["X-Requested-With"]
    auth.headers["Origin"] = origin
    with db() as session:
        before = rows(session)
    for route in ROUTES:
        if route[0] != "get":
            answer = ask(auth, route, json={})
            assert answer.status_code == 403, (route, answer.text)
    with db() as session:
        assert rows(session) == before


def test_physiotherapist_manages_nothing(client, db):
    login(client, "user2@test.local")
    with db() as session:
        before = rows(session)
    for route in PLATFORM + CLINIC_ADMIN:
        answer = ask(client, route, json={})
        assert answer.status_code == 403, (route, answer.text)
    with db() as session:
        assert rows(session) == before


def test_clinic_admin_does_not_reach_the_platform(auth):
    for route in PLATFORM:
        answer = ask(auth, route, json={})
        assert answer.status_code == 403, (route, answer.text)


def test_platform_admin_opens_no_clinical_route(platform):  # noqa: F811
    for route in CLINIC:
        answer = ask(platform, route, json={})
        assert answer.status_code == 403, (route, answer.text)


class Provider:
    version = "fixture/rotas"

    def detect(self, rgb, timestamp):
        return pose("knee_flexion", 60)

    def close(self):
        pass


@pytest.fixture
def records(auth, db, catalog, video, monkeypatch, landmarks):
    """Um registro de cada tipo na clínica 1, criado pelas próprias rotas."""
    monkeypatch.setattr(jobs, "SessionLocal", db.app_sessions)
    film, movie = setup_video(auth, video)
    job = enqueue(auth, film, movie).json()
    patient_id = film["patient_id"]
    photo = auth.post(
        "/assessments",
        json={"patient_id": patient_id, "kind": "postural", "mode": "camera"},
    ).json()
    picture = upload(auth, photo)
    analysed = auth.post(
        f"/assessments/{photo['id']}/analyze",
        json={
            "media_id": picture["id"],
            "landmarks": landmarks,
            "provider": "MediaPipePoseProvider",
            "provider_version": "fixture",
            "camera_level_confirmed": True,
            "view_confirmed": True,
        },
    )
    assert analysed.status_code == 201, analysed.text
    analysis = analysed.json()["analyses"][0]
    version = auth.get("/protocols").json()["versions"][0]["id"]
    protocol = auth.post(
        "/assessment-protocols", json={"patient_id": patient_id, "version_id": version}
    ).json()["assessment_id"]
    step = auth.get(f"/assessment-protocols/{protocol}").json()["steps"][0]
    return {
        "patient": patient_id,
        "photo": photo["id"],
        "picture": picture["id"],
        "film": film["id"],
        "movie": movie["id"],
        "job": job["id"],
        "analysis": analysis["id"],
        "finding": analysis["findings"][0]["id"],
        "protocol": protocol,
        "step": step["step_key"],
        "version": version,
        "member": "user-1",
        "landmarks": landmarks,
    }


def requests(r):
    """Um pedido completo e válido para cada rota que recebe um registro da clínica."""
    photo = {"file": ("a.jpg", b"x", "image/jpeg")}
    film = {"file": ("a.webm", b"x", "video/webm")}
    view = {"view": "anterior"}
    analyze = {
        "media_id": r["picture"],
        "landmarks": r["landmarks"],
        "provider": "MediaPipePoseProvider",
        "provider_version": "fixture",
        "camera_level_confirmed": True,
        "view_confirmed": True,
    }
    job = {
        "media_id": r["movie"],
        "fps": 5,
        "camera_level_confirmed": True,
        "view_confirmed": True,
    }
    return {
        ("get", "/patients/{patient_id}"): ("patient", {}),
        ("patch", "/patients/{patient_id}"): (
            "patient",
            {"json": {"name": "Outro", "birth_date": "1990-01-01"}},
        ),
        ("post", "/patients/{patient_id}/archive"): (
            "patient",
            {"json": {"archived": True}},
        ),
        ("get", "/patients/{patient_id}/assessments"): ("patient", {}),
        ("get", "/patients/{patient_id}/rom"): ("patient", {}),
        ("get", "/assessments/{assessment_id}"): ("photo", {}),
        ("patch", "/assessments/{assessment_id}"): ("photo", {"json": {"notes": "x"}}),
        ("post", "/assessments/{assessment_id}/media"): (
            "photo",
            {"files": photo, "data": view},
        ),
        ("post", "/assessments/{assessment_id}/analyze"): ("photo", {"json": analyze}),
        ("get", "/assessments/{assessment_id}/report"): ("photo", {}),
        ("post", "/assessments/{assessment_id}/videos"): (
            "film",
            {"files": film, "data": view},
        ),
        ("get", "/assessments/{assessment_id}/jobs"): ("film", {}),
        ("post", "/assessments/{assessment_id}/jobs"): ("film", {"json": job}),
        ("post", "/jobs/{job_id}/cancel"): ("job", {}),
        ("get", "/media/{media_id}"): ("picture", {}),
        ("get", "/analyses/{analysis_id}/series"): ("analysis", {}),
        ("post", "/findings/{finding_id}/review"): (
            "finding",
            {"json": {"state": "professional_confirmed"}},
        ),
        ("get", "/assessment-protocols/{assessment_id}"): ("protocol", {}),
        ("patch", "/assessment-protocols/{assessment_id}/steps/{key}"): (
            "protocol",
            {"json": {"revision": 0, "state": "in_progress"}},
        ),
        ("post", "/assessment-protocols/{assessment_id}/steps/{key}/capture"): (
            "protocol",
            {"json": {}},
        ),
        ("post", "/assessment-protocols/{assessment_id}/complete"): (
            "protocol",
            {"json": {"conclusion": "x"}},
        ),
        ("patch", "/admin/users/{identifier}"): (
            "member",
            {"json": {"is_active": False}},
        ),
        ("post", "/admin/users/{identifier}/invite"): ("member", {}),
        ("post", "/admin/users/{identifier}/invite/cancel"): ("member", {}),
        # Estas recebem o registro no corpo ou no endereço, não no caminho.
        ("post", "/assessments"): (
            "",
            {"json": {"patient_id": r["patient"], "kind": "postural"}},
        ),
        ("post", "/assessment-protocols"): (
            "",
            {"json": {"patient_id": r["patient"], "version_id": r["version"]}},
        ),
        ("post", "/rom/assessments"): (
            "",
            {"json": {"patient_id": r["patient"], "movement": "knee_flexion"}},
        ),
        ("get", "/comparisons"): (
            "",
            {"params": {"a": r["analysis"], "b": r["analysis"]}},
        ),
    }


def test_records_of_another_clinic_do_not_exist(records, auth, client, db):
    asked = requests(records)
    missing = {route for route in CLINIC if "{" in route[1]} - set(asked)
    assert not missing, "rota nova: declare aqui o pedido de cada uma"

    def send(route):
        name, options = asked[route]
        path = route[1].replace("{key}", records["step"])
        path = re.sub(r"\{\w+\}", records.get(name, ""), path)
        return client.request(route[0], path, **options)

    # Quem é da clínica encontra tudo: a recusa abaixo é pela clínica.
    for route in asked:
        if route[0] == "get":
            assert send(route).status_code in (200, 422), route
    auth.post("/auth/logout")
    with db() as session:
        # Administrador da outra clínica: o papel não pode ser o motivo da recusa.
        session.get(m.ClinicMember, "user-2").role = "admin"
        session.commit()
    login(client, "user2@test.local")
    with db() as session:
        before = rows(session)
    for route in asked:
        answer = send(route)
        assert answer.status_code == 404, (route, answer.status_code, answer.text)
    with db() as session:
        assert rows(session) == before
        assert session.get(m.Patient, records["patient"]).archived_at is None
        assert session.get(m.ProcessingJob, records["job"]).state == "pending"
        assert session.get(m.ClinicMember, "user-1").is_active


def test_totals_and_lists_belong_to_one_clinic(records, auth, client, db):
    """Painel, busca e pendências contam só a clínica de quem está usando."""
    auth.post("/auth/logout")
    login(client, "user2@test.local")
    for name in ("Um", "Dois", "Três"):
        client.post("/patients", json={"name": name, "birth_date": "1990-01-01"})
    found = client.post("/patients/search", json={}).json()
    assert found["total"] == 3
    assert "Paciente Teste" not in client.get("/dashboard").text
    assert client.get("/dashboard").json()["patients"] == 3
    assert client.get("/protocols/pending").json() == []
    client.post("/auth/logout")
    login(client, "user1@test.local")
    assert client.get("/dashboard").json()["patients"] == 1
    assert len(client.get("/protocols/pending").json()) == 1
