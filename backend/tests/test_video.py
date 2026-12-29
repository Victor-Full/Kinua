import subprocess

import cv2
import numpy as np
import pytest
from sqlalchemy import select
from test_api import patient

from app import jobs
from app import models as m
from app.main import compact_report_snapshot
from app.schemas import Landmark
from app.vision.video import Refused, frames, probe, validate_upload


def setup_video(auth, video):
    p = patient(auth)
    a = auth.post(
        "/assessments",
        json={
            "patient_id": p["id"],
            "kind": "movement",
            "mode": "video",
            "protocol": "bilateral_squat",
        },
    ).json()
    response = auth.post(
        f"/assessments/{a['id']}/videos",
        files={"file": ("fixture.webm", video.read_bytes(), "video/webm")},
        data={"view": "anterior"},
    )
    assert response.status_code == 201, response.text
    return a, response.json()


def enqueue(auth, a, media):
    return auth.post(
        f"/assessments/{a['id']}/jobs",
        json={
            "media_id": media["id"],
            "fps": 5,
            "camera_level_confirmed": True,
            "view_confirmed": True,
        },
    )


def test_video_timestamps_and_sampling(video):
    metadata = probe(video)
    samples = list(frames(video, 5, metadata))
    assert metadata["frame_count"] == 20
    assert metadata["duration_seconds"] == pytest.approx(2)
    assert len(samples) == 10
    assert [r[1] for r in samples] == pytest.approx(list(range(0, 2000, 200)))


def test_upload_and_queue_leave_a_trail_without_personal_data(auth, video, logged):
    a, media = setup_video(auth, video)
    job = enqueue(auth, a, media).json()
    lines = {line["event"]: line for line in logged()}
    accepted = lines["video_accepted"]
    assert accepted["assessment"] == a["id"] and accepted["media"] == media["id"]
    assert accepted["seconds"] == 2 and accepted["frames"] == 20
    assert accepted["bytes"] == video.stat().st_size
    queued = lines["video_queued"]
    assert (queued["media"], queued["job"]) == (media["id"], job["id"])
    assert "fixture.webm" not in str(lines)


@pytest.mark.parametrize(
    ("write", "reason", "advice"),
    [
        (lambda path: path.write_bytes(b""), "format", "MP4, MOV ou WebM"),
        (lambda path: one_frame(path), "too_short", "Grave de novo"),
    ],
)
def test_refused_video_says_how_to_retry_and_is_logged(
    auth, db, video, logged, tmp_path, write, reason, advice
):
    a, _ = setup_video(auth, video)
    bad = tmp_path / "curto.webm"
    write(bad)
    response = auth.post(
        f"/assessments/{a['id']}/videos",
        files={"file": ("curto.webm", bad.read_bytes(), "video/webm")},
        data={"view": "anterior"},
    )
    assert response.status_code == 422 and advice in response.json()["detail"]
    [line] = [line for line in logged() if line["event"] == "video_refused"]
    assert (line["reason"], line["assessment"]) == (reason, a["id"])
    # Só o primeiro vídeo ficou guardado.
    with db() as session:
        assert len(session.scalars(select(m.AssessmentMedia)).all()) == 1


def one_frame(path):
    writer = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"VP80"), 10, (320, 240))
    writer.write(np.zeros((240, 320, 3), np.uint8))
    writer.release()


def test_validator_that_dies_is_a_clear_refusal(monkeypatch, tmp_path):
    result = subprocess.CompletedProcess([], -9, stdout="", stderr="")
    monkeypatch.setattr(subprocess, "run", lambda *_, **__: result)
    with pytest.raises(Refused, match="Tente de novo") as refused:
        validate_upload(tmp_path / "x.webm")
    assert refused.value.reason == "validator_failed"


def test_queue_cancel_retry_and_scope(auth, db, video, monkeypatch):
    monkeypatch.setattr(jobs, "SessionLocal", db.app_sessions)
    a, media = setup_video(auth, video)
    job = enqueue(auth, a, media)
    assert job.status_code == 202
    assert enqueue(auth, a, media).status_code == 409
    assert auth.post("/jobs/" + job.json()["id"] + "/cancel").status_code == 200
    assert jobs.claim() is None
    assert enqueue(auth, a, media).status_code == 202
    assert jobs.claim() == job.json()["id"]
    assert auth.post("/jobs/" + job.json()["id"] + "/cancel").status_code == 200
    with pytest.raises(jobs.Cancelled):
        jobs.heartbeat(job.json()["id"], 0.5)
    auth.post("/auth/logout")
    auth.post(
        "/auth/login",
        json={"email": "user2@test.local", "password": "Test-password-123"},
    )
    assert auth.get(f"/assessments/{a['id']}/jobs").status_code == 404
    assert auth.post("/jobs/" + job.json()["id"] + "/cancel").status_code == 404
    assert auth.get("/media/" + media["id"]).status_code == 404


def test_worker_persists_series_report_and_immutability(
    auth, db, video, monkeypatch, landmarks
):
    monkeypatch.setattr(jobs, "SessionLocal", db.app_sessions)

    class FixtureProvider:
        version = "test-fixture/1"

        def detect(self, rgb, timestamp):
            return [Landmark(**p) for p in landmarks]

        def close(self):
            pass

    a, media = setup_video(auth, video)
    job = enqueue(auth, a, media).json()
    assert jobs.claim() == job["id"]
    jobs.process_job(job["id"], FixtureProvider)
    result = auth.get("/assessments/" + a["id"]).json()
    assert result["jobs"][0]["state"] == "succeeded"
    analysis = result["analyses"][0]
    assert analysis["frames"] == []
    assert analysis["series_deferred"] is True
    series = auth.get("/analyses/" + analysis["id"] + "/series")
    assert series.status_code == 200
    frames_result = series.json()
    assert len(frames_result) == 10
    assert len(frames_result[1]["landmarks"]) == len(landmarks)
    # O que a tela recebe são os pontos exatos, sem a lista interna do banco.
    received = {p["name"]: p for p in frames_result[1]["landmarks"]}
    assert received == {p["name"]: {"z": None, **p} for p in landmarks}
    assert "points" not in frames_result[1]
    assert analysis["motion"]["phase_detection"]["cycles"] == []
    assert analysis["measurements"][0]["details"]["statistic"] == "mean"
    assert enqueue(auth, a, media).status_code == 409
    assert auth.get("/assessments/" + a["id"] + "/report").content.startswith(b"%PDF")
    with db() as session:
        assert len(list(session.scalars(select(m.Analysis)))) == 1
        report = session.scalar(
            select(m.Report)
            .where(m.Report.assessment_id == a["id"])
            .order_by(m.Report.created_at.desc())
        )
        stored_analysis = report.snapshot["assessment"]["analyses"][0]
        assert stored_analysis["frames"] == []
        assert stored_analysis["frame_count"] == 10
        assert stored_analysis["series_deferred"] is True
    assert auth.post("/jobs/" + job["id"] + "/cancel").status_code == 409


def test_video_validation_and_empty_detection(auth, db, video, monkeypatch):
    monkeypatch.setattr(jobs, "SessionLocal", db.app_sessions)
    a, media = setup_video(auth, video)
    bad = auth.post(
        f"/assessments/{a['id']}/videos",
        files={"file": ("bad.mp4", b"not-video", "video/mp4")},
        data={"view": "anterior"},
    )
    assert bad.status_code == 422
    job = enqueue(auth, a, media).json()
    jobs.claim()

    class EmptyProvider:
        version = "test-fixture/1"

        def detect(self, rgb, timestamp):
            return []

        def close(self):
            pass

    with pytest.raises(ValueError, match="Nenhum frame"):
        jobs.process_job(job["id"], EmptyProvider)
    jobs.fail(job["id"], "Nenhum frame utilizável.")
    result = auth.get("/assessments/" + a["id"]).json()
    assert result["analyses"] == [] and result["jobs"][0]["state"] == "failed"


def test_mov_container_upload_and_worker_pipeline(
    auth, db, mov_video, monkeypatch, landmarks
):
    monkeypatch.setattr(jobs, "SessionLocal", db.app_sessions)
    p = patient(auth)
    assessment = auth.post(
        "/assessments",
        json={
            "patient_id": p["id"],
            "kind": "movement",
            "mode": "video",
            "protocol": "bilateral_squat",
        },
    ).json()
    uploaded = auth.post(
        f"/assessments/{assessment['id']}/videos",
        files={"file": ("iphone.mov", mov_video.read_bytes(), "video/quicktime")},
        data={"view": "anterior"},
    )
    assert uploaded.status_code == 201, uploaded.text
    assert probe(mov_video)["mime"] == "video/mp4"

    queued = enqueue(auth, assessment, uploaded.json())
    assert queued.status_code == 202, queued.text
    job_id = queued.json()["id"]
    assert jobs.claim() == job_id

    class FixtureProvider:
        version = "test-mov/1"

        def detect(self, rgb, timestamp):
            return [Landmark(**point) for point in landmarks]

        def close(self):
            pass

    jobs.process_job(job_id, FixtureProvider)
    result = auth.get("/assessments/" + assessment["id"]).json()
    assert result["jobs"][0]["state"] == "succeeded"
    analysis = result["analyses"][0]
    assert analysis["frames"] == []
    assert analysis["series_deferred"] is True
    assert len(auth.get("/analyses/" + analysis["id"] + "/series").json()) == 10


def test_compact_report_snapshot_preserves_shared_protocol_frame_count():
    analysis = {"id": "analysis-1", "frames": [{"frame_index": 0}, {"frame_index": 1}]}
    snapshot = {
        "assessment": {"analyses": [analysis]},
        "protocol_children": [{"analyses": [analysis]}],
    }
    compacted = compact_report_snapshot(snapshot)
    parent_analysis = compacted["assessment"]["analyses"][0]
    child_analysis = compacted["protocol_children"][0]["analyses"][0]
    assert parent_analysis["frames"] == []
    assert parent_analysis["frame_count"] == 2
    assert child_analysis["frame_count"] == 2
