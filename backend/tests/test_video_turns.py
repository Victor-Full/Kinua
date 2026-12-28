"""Rodízio da fila: uma clínica com muitos vídeos não atrasa as outras."""

import os
import signal
import threading
from datetime import date, timedelta
from types import SimpleNamespace

import pytest
from sqlalchemy.exc import OperationalError

from app import jobs, watch
from app import models as m


@pytest.fixture
def queue(db, monkeypatch):
    monkeypatch.setattr(jobs, "SessionLocal", db.app_sessions)
    start = m.now()

    def add(clinic, name, minute):
        with db() as session:
            patient = m.Patient(
                clinic_id=f"clinic-{clinic}", name=name, birth_date=date(1990, 1, 1)
            )
            session.add(patient)
            session.flush()
            assessment = m.Assessment(
                clinic_id=patient.clinic_id,
                patient_id=patient.id,
                created_by=f"user-{clinic}",
                kind="movement",
                mode="video",
            )
            session.add(assessment)
            session.flush()
            media = m.AssessmentMedia(
                assessment_id=assessment.id,
                owner_id=assessment.created_by,
                storage_key=name,
                sha256="0" * 64,
                mime="video/mp4",
                size=1,
                width=1,
                height=1,
                view="anterior",
                metadata_json={},
            )
            session.add(media)
            session.flush()
            session.add(
                m.ProcessingJob(
                    id=name,
                    assessment_id=assessment.id,
                    media_id=media.id,
                    owner_id=assessment.created_by,
                    options={},
                    created_at=start + timedelta(minutes=minute),
                )
            )
            session.commit()

    return add


def test_clinics_take_turns(queue):
    for index in range(4):
        queue(1, f"a{index}", index)
    queue(2, "b0", 10)
    queue(2, "b1", 11)
    assert [jobs.claim() for _ in range(7)] == [
        "a0",
        "b0",
        "a1",
        "b1",
        "a2",
        "a3",
        None,
    ]


def test_new_clinic_goes_next(queue):
    queue(1, "a0", 0)
    queue(1, "a1", 1)
    assert jobs.claim() == "a0"
    queue(2, "b0", 20)
    assert jobs.claim() == "b0"
    assert jobs.claim() == "a1"


def test_worker_waits_when_database_is_down(monkeypatch):
    answers = [OperationalError("", {}, Exception()), None]
    waits = []

    def claim():
        answer = answers.pop(0)
        if answer:
            raise answer

    monkeypatch.setattr(jobs, "claim", claim)
    monkeypatch.setattr(jobs, "pulse", lambda _part: None)
    monkeypatch.setattr(jobs.stopping, "wait", waits.append)
    monkeypatch.setattr("sys.argv", ["jobs", "--once"])
    jobs.main()
    assert answers == [] and waits == [5]


def test_stopping_finishes_the_current_video(queue, db, monkeypatch):
    """Uma atualização não interrompe o vídeo de ninguém, nem começa outro."""
    monkeypatch.setattr(jobs, "SessionLocal", db.app_sessions)
    monkeypatch.setattr(jobs, "send_forever", lambda: None)
    monkeypatch.setattr(jobs, "pulse", lambda _part: None)
    monkeypatch.setattr(jobs, "stopping", threading.Event())
    queue(1, "primeiro", -2)
    queue(2, "segundo", -1)
    ran = []

    def video(command, **_):
        ran.append(command)
        os.kill(os.getpid(), signal.SIGTERM)
        return SimpleNamespace(returncode=0)

    monkeypatch.setattr(jobs.subprocess, "run", video)
    monkeypatch.setattr("sys.argv", ["jobs"])
    before = signal.getsignal(signal.SIGTERM)
    try:
        jobs.main()
    finally:
        signal.signal(signal.SIGTERM, before)
    assert len(ran) == 1


def test_long_wait_becomes_an_alert(queue, db, monkeypatch):
    monkeypatch.setattr(watch, "SessionLocal", db.app_sessions)
    queue(1, "recente", 0)
    assert watch.videos() is None
    queue(2, "parado", -45)
    assert watch.videos() == "2 vídeo(s) na fila, o mais antigo há 45 min."
