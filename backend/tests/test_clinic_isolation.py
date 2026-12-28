"""O banco separa as clínicas mesmo quando a consulta esquece o filtro."""

import os
from datetime import date

import pytest
from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    Float,
    Integer,
    String,
    Text,
    func,
    select,
    text,
)
from sqlalchemy.exc import DBAPIError

from app import models as m
from app.core.isolation import use_clinic, use_platform, use_worker

pytestmark = pytest.mark.skipif(
    not os.environ.get("TEST_DATABASE_URL"), reason="regra do PostgreSQL"
)

# Conta e catálogo: precisam ser lidos antes de saber a clínica, ou valem para todas.
SHARED = {
    "clinics",
    "users",
    "clinic_members",
    "sessions",
    "login_attempts",
    "emails",
    "account_links",
    "recovery_codes",
    "protocol_categories",
    "protocols",
    "protocol_versions",
    "clinical_rules",
    "video_turns",
    "pulses",
    "failures",
    "demo_media_cleanup",
}
# Uma linha de cada clínica em cada tabela com dado de paciente.
# O nome é a coluna com que as tabelas seguintes apontam para ela.
ISOLATED = {
    m.Patient: "patient_id",
    m.Assessment: "assessment_id",
    m.AuditLog: None,
    m.AssessmentMedia: "media_id",
    m.Analysis: "analysis_id",
    m.ProcessingJob: None,
    m.Report: None,
    m.ROMSession: None,
    m.PoseFrame: None,
    m.BiomechanicalMeasurement: "measurement_id",
    m.AttentionFinding: "finding_id",
    m.ProfessionalReview: None,
    m.ROMMeasurement: None,
    m.AssessmentProtocol: "assessment_protocol_id",
    m.AssessmentStepResult: None,
}
SAMPLES = {
    String: "x",
    Text: "x",
    Integer: 1,
    Float: 1.0,
    JSON: {},
    Boolean: False,
    Date: date(1990, 1, 1),
}


def fill(session, number):
    """Uma linha em cada tabela. Os campos obrigatórios recebem um valor qualquer."""
    links = {"clinic_id": f"clinic-{number}"}
    links |= dict.fromkeys(
        ("created_by", "owner_id", "actor_id", "reviewer_id"), f"user-{number}"
    )
    links["version_id"] = f"version-{number}"
    session.add(m.ProtocolCategory(id=f"c{number}", name="x"))
    session.flush()
    session.add(m.Protocol(id=f"p{number}", category_id=f"c{number}", name="x"))
    session.flush()
    session.add(
        m.ProtocolVersion(
            id=f"version-{number}", protocol_id=f"p{number}", version="1", definition={}
        )
    )
    session.flush()
    special = {"kind": "postural", "mode": "photo"}
    for model, link in ISOLATED.items():
        values = {}
        for column in model.__table__.columns:
            if column.name in links:
                values[column.name] = links[column.name]
            elif column.name in special:
                values[column.name] = special[column.name]
            elif not (column.nullable or column.default or column.primary_key):
                values[column.name] = SAMPLES[type(column.type)]
        if model is m.AssessmentMedia:
            values["storage_key"] = f"arquivo-{number}"
        if model is m.ProfessionalReview:
            values["state"] = "needs_review"
        item = model(**values)
        session.add(item)
        session.flush()
        if link:
            links[link] = item.id
    return links["assessment_id"]


@pytest.fixture
def clinics(db):
    with db() as session:
        found = [fill(session, number) for number in (1, 2)]
        session.commit()
    return found


def test_every_table_with_patient_data_is_isolated(db):
    with db() as session:
        protected = set(
            session.scalars(
                text(
                    "SELECT relname FROM pg_class WHERE relrowsecurity "
                    "AND relnamespace = current_schema()::regnamespace"
                )
            )
        )
    # Tabela nova precisa entrar nas regras, ou aqui com um motivo.
    assert protected == set(m.Base.metadata.tables) - SHARED
    assert protected == {model.__tablename__ for model in ISOLATED}


def count(session, model):
    return session.scalar(select(func.count()).select_from(model))


def test_query_without_filter_sees_one_clinic(db, clinics):
    with db() as session:
        assert {count(session, model) for model in ISOLATED} == {2}
    with db.app_sessions() as session:
        assert [count(session, model) for model in ISOLATED] == [0] * len(ISOLATED)
    with db.app_sessions() as session:
        use_clinic(session, "clinic-1")
        assert [count(session, model) for model in ISOLATED] == [1] * len(ISOLATED)
        assert session.scalar(select(m.Assessment.id)) == clinics[0]
        # A clínica continua valendo depois de salvar.
        session.commit()
        assert session.scalar(select(m.Assessment.id)) == clinics[0]
        use_clinic(session, "clinic-2")
        assert session.scalar(select(m.Assessment.id)) == clinics[1]


def test_connection_goes_back_clean(db, clinics):
    for _ in range(3):
        with db.app_sessions() as session:
            use_clinic(session, "clinic-1")
            assert count(session, m.Patient) == 1
        with db.app_sessions() as session:
            assert count(session, m.Patient) == 0


def test_platform_sees_no_patient_and_only_its_own_actions(db, clinics):
    with db() as session:
        session.add(
            m.AuditLog(
                clinic_id="clinic-2",
                actor_id="user-2",
                action="platform.x",
                resource_id="r",
            )
        )
        session.commit()
    with db.app_sessions() as session:
        use_platform(session, "outra")
        assert count(session, m.Patient) == count(session, m.Assessment) == 0
        assert list(session.scalars(select(m.AuditLog.action))) == ["platform.x"]


def test_worker_sees_the_queue_but_no_patient(db, clinics):
    with db.app_sessions() as session:
        use_worker(session)
        assert count(session, m.ProcessingJob) == 2
        assert count(session, m.Patient) == 0


@pytest.mark.parametrize(
    "command",
    [
        "INSERT INTO audit_logs (id, clinic_id, actor_id, action, resource_id, changes,"
        " created_at) VALUES ('x', 'clinic-2', 'user-1', 'a', 'r', '{}', now())",
        "UPDATE patients SET clinic_id = 'clinic-2'",
        "DELETE FROM patients",
        "DELETE FROM audit_logs",
        "UPDATE reports SET sha256 = 'x'",
        "UPDATE protocol_versions SET version = 'x'",
        "ALTER TABLE patients DISABLE ROW LEVEL SECURITY",
        "DROP TABLE reports",
        "TRUNCATE sessions",
    ],
)
def test_running_system_cannot(db, clinics, command):
    with db.app_sessions() as session:
        use_clinic(session, "clinic-1")
        with pytest.raises(DBAPIError) as refused:
            session.execute(text(command))
    # 42501: sem permissão.
    assert refused.value.orig.sqlstate == "42501"


def test_other_clinic_patient_cannot_be_changed(db, clinics):
    with db.app_sessions() as session:
        use_clinic(session, "clinic-1")
        changed = session.execute(
            text("UPDATE patients SET name = 'x' WHERE clinic_id = 'clinic-2'")
        )
        assert changed.rowcount == 0
