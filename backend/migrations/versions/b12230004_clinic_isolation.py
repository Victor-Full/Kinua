"""Cada clínica só enxerga o que é dela, dentro do próprio banco.

Revision ID: b12230260004
Revises: b12230260003
"""

from alembic import op

from app.core.guards import install

revision = "b12230260004"
down_revision = "b12230260003"
branch_labels = None
depends_on = None

TABLES = (
    "patients",
    "assessments",
    "audit_logs",
    "assessment_media",
    "analyses",
    "processing_jobs",
    "reports",
    "rom_sessions",
    "assessment_protocols",
    "pose_frames",
    "biomechanical_measurements",
    "rom_measurements",
    "attention_findings",
    "professional_reviews",
    "assessment_step_results",
)


def upgrade():
    if op.get_bind().dialect.name != "postgresql":
        return
    install(op.get_bind(), "isolation_v1.sql")
    # Com a separação, o banco filtra a clínica antes do nome e não usa mais este
    # índice. Sem ele, cadastrar paciente fica mais leve.
    op.drop_index("ix_patients_name_search", "patients")


def downgrade():
    if op.get_bind().dialect.name != "postgresql":
        return
    op.execute(
        "CREATE INDEX ix_patients_name_search ON patients "
        "USING gin (sem_acento(name) public.gin_trgm_ops)"
    )
    op.execute("DROP POLICY platform_actions ON audit_logs")
    for table in TABLES:
        op.execute(f"DROP POLICY same_clinic ON {table}")
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")
