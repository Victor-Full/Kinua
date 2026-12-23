"""Consultas rápidas: índices que faltavam, repetidos removidos e busca sem acento.

Revision ID: b12220260002
Revises: b12220260001
"""

import sqlalchemy as sa
from alembic import op

revision = "b12220260002"
down_revision = "b12220260001"
branch_labels = None
depends_on = None

# Cada um repete o começo de outro índice da mesma tabela.
REPEATED = (
    ("ix_pose_landmarks_frame_id", "pose_landmarks", ["frame_id"]),
    ("ix_pose_frames_analysis_id", "pose_frames", ["analysis_id"]),
    ("ix_assessments_patient_id", "assessments", ["patient_id"]),
    ("ix_assessments_clinic_id", "assessments", ["clinic_id"]),
    ("ix_patients_clinic_id", "patients", ["clinic_id"]),
    ("ix_patients_clinic_created_at", "patients", ["clinic_id", "created_at"]),
    ("ix_audit_logs_clinic_id", "audit_logs", ["clinic_id"]),
    ("ix_processing_jobs_state", "processing_jobs", ["state"]),
    (
        "ix_assessment_step_results_assessment_protocol_id",
        "assessment_step_results",
        ["assessment_protocol_id"],
    ),
    ("ix_protocol_steps_version_id", "protocol_steps", ["version_id"]),
    ("ix_protocol_versions_protocol_id", "protocol_versions", ["protocol_id"]),
)


def upgrade():
    postgres = op.get_bind().dialect.name == "postgresql"
    op.create_index(
        "ix_patients_list",
        "patients",
        ["clinic_id", sa.text("created_at DESC"), "id"],
    )
    op.create_index("ix_assessments_created_by", "assessments", ["created_by"])
    op.create_index(
        "ix_attention_findings_measurement_id",
        "attention_findings",
        ["measurement_id"],
    )
    pending = sa.text("status <> 'completed'")
    op.create_index(
        "ix_assessments_pending",
        "assessments",
        ["clinic_id"],
        postgresql_where=pending,
        sqlite_where=pending,
    )
    platform = sa.text("action LIKE 'platform.%'")
    op.create_index(
        "ix_audit_logs_platform",
        "audit_logs",
        [sa.text("created_at DESC")],
        postgresql_where=platform,
        sqlite_where=platform,
    )
    if postgres:
        op.execute("CREATE EXTENSION IF NOT EXISTS unaccent SCHEMA public")
        op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm SCHEMA public")
        op.execute(
            """
            CREATE OR REPLACE FUNCTION sem_acento(texto text) RETURNS text
            LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
            AS $$ SELECT lower(public.unaccent('public.unaccent'::regdictionary, texto)) $$
            """
        )
        op.create_index(
            "ix_patients_name_search",
            "patients",
            [sa.literal_column("sem_acento(name)").label("busca")],
            postgresql_using="gin",
            postgresql_ops={"busca": "public.gin_trgm_ops"},
        )
    for name, table, _ in REPEATED:
        op.drop_index(name, table_name=table)


def downgrade():
    for name, table, columns in REPEATED:
        op.create_index(name, table, columns)
    if op.get_bind().dialect.name == "postgresql":
        op.drop_index("ix_patients_name_search", table_name="patients")
        op.execute("DROP FUNCTION sem_acento(text)")
    op.drop_index("ix_audit_logs_platform", table_name="audit_logs")
    op.drop_index("ix_assessments_pending", table_name="assessments")
    op.drop_index(
        "ix_attention_findings_measurement_id", table_name="attention_findings"
    )
    op.drop_index("ix_assessments_created_by", table_name="assessments")
    op.drop_index("ix_patients_list", table_name="patients")
