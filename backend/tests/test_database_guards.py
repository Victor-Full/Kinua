"""Regras gravadas no banco: valem mesmo se o código errar."""

import os
from datetime import date

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from app import models as m

only_postgres = pytest.mark.skipif(
    "TEST_DATABASE_URL" not in os.environ, reason="Regras do PostgreSQL"
)


def person(clinic=1):
    return m.Patient(
        id=f"patient-{clinic}",
        clinic_id=f"clinic-{clinic}",
        name="Fictício",
        birth_date=date(1990, 1, 1),
    )


def assessment(clinic=1, patient=1, **fields):
    values = {"kind": "postural", "mode": "photo", "status": "draft", **fields}
    return m.Assessment(
        clinic_id=f"clinic-{clinic}",
        patient_id=f"patient-{patient}",
        created_by=f"user-{clinic}",
        **values,
    )


def refused(session, action):
    with pytest.raises(IntegrityError):
        action()
        session.flush()
    session.rollback()


@pytest.fixture
def session(db):
    with db() as session:
        session.add_all([person(1), person(2)])
        session.commit()
        yield session


def test_patient_of_another_clinic_is_refused(session):
    refused(session, lambda: session.add(assessment(clinic=1, patient=2)))


@pytest.mark.parametrize(
    "field", [{"status": "feito"}, {"mode": "x"}, {"side": "x"}, {"kind": "x"}]
)
def test_unknown_value_is_refused(session, field):
    refused(session, lambda: session.add(assessment(**field)))


@pytest.mark.parametrize(
    "model, field, value",
    [
        (m.ClinicMember, "role", "root"),
        (m.User, "email", "MAIUSCULA@test.local"),
    ],
)
def test_invalid_account_is_refused(session, model, field, value):
    setattr(session.get(model, "user-1"), field, value)
    refused(session, lambda: None)


@only_postgres
def test_completed_assessment_is_final(session):
    done = assessment(status="completed")
    session.add(done)
    session.commit()
    identifier = done.id

    def change():
        session.get(m.Assessment, identifier).notes = "depois"

    def attach():
        session.add(
            m.AssessmentMedia(
                assessment_id=identifier,
                owner_id="user-1",
                storage_key="k",
                sha256="0" * 64,
                mime="image/png",
                size=1,
                width=1,
                height=1,
                view="anterior",
            )
        )

    refused(session, change)
    refused(session, attach)


@only_postgres
def test_audit_cannot_be_rewritten_or_erased(session):
    session.add(
        m.AuditLog(clinic_id="clinic-1", actor_id="user-1", action="a", resource_id="r")
    )
    session.commit()
    for command in (
        "UPDATE audit_logs SET action = 'b'",
        "DELETE FROM audit_logs",
        "TRUNCATE audit_logs",
        "DELETE FROM patients",
        "UPDATE clinics SET is_demo = true",
    ):
        refused(session, lambda command=command: session.execute(text(command)))


@only_postgres
def test_demo_clinic_can_be_erased(session):
    session.add(m.Clinic(id="demo", name="Demo", is_demo=True))
    session.flush()
    session.add(m.Patient(clinic_id="demo", name="X", birth_date=date(1990, 1, 1)))
    session.commit()
    session.execute(text("DELETE FROM patients WHERE clinic_id = 'demo'"))
    session.commit()
