from datetime import date, timedelta

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.orm import sessionmaker

from app import jobs
from app import models as m


@pytest.fixture
def factory(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path}/tidy.db")
    m.Base.metadata.create_all(engine)
    yield sessionmaker(engine)
    engine.dispose()


def test_expired_sessions_and_old_attempts_are_erased(factory, monkeypatch):
    monkeypatch.setattr(jobs, "SessionLocal", factory)
    now = m.now()
    with factory() as db:
        db.add(m.User(id="u", name="U", email="u@test.local", password_hash="x"))
        for name, expires in (("old", -1), ("open", 1)):
            db.add(
                m.Session(
                    token_hash=name,
                    user_id="u",
                    expires_at=now + timedelta(hours=expires),
                )
            )
        for name, days in (("old", 2), ("recent", 0)):
            db.add(
                m.LoginAttempt(
                    key=name, count=5, window_start=now - timedelta(days=days)
                )
            )
        db.commit()
    jobs.clean_up()
    with factory() as db:
        assert list(db.scalars(select(m.Session.token_hash))) == ["open"]
        assert list(db.scalars(select(m.LoginAttempt.key))) == ["recent"]


def test_failed_clean_up_never_stops_the_queue(monkeypatch):
    runs = []

    def broken():
        runs.append(1)
        raise OperationalError("DELETE", {}, Exception("fora do ar"))

    monkeypatch.setattr(jobs, "clean_up", broken)
    last = jobs.clean_up_hourly()
    assert jobs.clean_up_hourly(last) == last
    assert len(runs) == 1
    jobs.clean_up_hourly(last - 3601)
    assert len(runs) == 2


@pytest.mark.parametrize(
    "field, value", [("biological_sex", "x"), ("dominance", "x"), ("phone", None)]
)
def test_invalid_patient_record_is_refused(factory, field, value):
    with factory() as db:
        db.add(m.Clinic(id="c", name="C"))
        db.commit()
        patient = m.Patient(clinic_id="c", name="P", birth_date=date(1990, 1, 1))
        db.add(patient)
        db.commit()
        setattr(patient, field, value)
        with pytest.raises(IntegrityError):
            db.commit()
