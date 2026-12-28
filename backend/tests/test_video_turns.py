"""Rodízio da fila: uma clínica com muitos vídeos não atrasa as outras."""

from datetime import date, timedelta

import pytest
from sqlalchemy.exc import OperationalError

from app import jobs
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
    monkeypatch.setattr(jobs.time, "sleep", waits.append)
    monkeypatch.setattr("sys.argv", ["jobs", "--once"])
    jobs.main()
    assert answers == [] and waits == [5]
