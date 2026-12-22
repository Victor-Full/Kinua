"""O banco recusa dado inválido e protege o que já foi emitido.

Revision ID: b12220260003
Revises: b12220260002
"""

import sqlalchemy as sa
from alembic import op

from app.core.guards import install

revision = "b12220260003"
down_revision = "b12220260002"
branch_labels = None
depends_on = None

REVIEW = "'detected', 'needs_review', 'professional_confirmed', 'professional_rejected'"
CHECKS = {
    "clinics": {
        "plan_code": "plan_code IN ('trial', 'monthly', 'quarterly', 'annual', "
        "'custom', 'lifetime')",
        "subscription_status": "subscription_status IN ('trial', 'active', "
        "'suspended', 'expired', 'cancelled')",
        "max_users": "max_users >= 1",
    },
    "users": {
        "role": "role IN ('admin', 'physiotherapist', 'platform_admin')",
        "email": "email = lower(email)",
    },
    "assessments": {
        "kind": "kind IN ('postural', 'functional', 'movement', 'sports', 'followup')",
        "mode": "mode IN ('photo', 'camera', 'video')",
        "side": "side IN ('bilateral', 'left', 'right')",
        "status": "status IN ('draft', 'review', 'completed')",
    },
    "processing_jobs": {
        "state": "state IN ('pending', 'running', 'succeeded', 'failed', 'cancelled')"
    },
    "assessment_step_results": {
        "state": "state IN ('not_started', 'in_progress', 'completed', 'skipped')"
    },
    "attention_findings": {"state": f"state IN ({REVIEW})"},
    "professional_reviews": {"state": f"state IN ({REVIEW})"},
}
TRIGGERS = {
    "clinics": ["demo_mark_is_final"],
    "assessments": ["completed_is_final", "keep"],
    "attention_findings": ["completed_is_final"],
    "assessment_media": ["open_assessment", "keep"],
    "analyses": ["open_assessment", "immutable", "keep"],
    "processing_jobs": ["open_assessment"],
    "pose_frames": ["immutable"],
    "pose_landmarks": ["immutable"],
    "biomechanical_measurements": ["immutable"],
    "rom_measurements": ["immutable"],
    "professional_reviews": ["immutable"],
    "reports": ["immutable", "keep"],
    "audit_logs": ["immutable", "keep"],
    "patients": ["keep"],
}
FUNCTIONS = (
    "kinua_immutable",
    "kinua_keep_clinic_row",
    "kinua_keep_assessment_row",
    "kinua_completed_assessment",
    "kinua_open_assessment",
    "kinua_open_finding",
)
OLD_PATIENT_KEY = "assessments_patient_id_fkey"


def upgrade():
    postgres = op.get_bind().dialect.name == "postgresql"
    for table, checks in CHECKS.items():
        with op.batch_alter_table(table) as batch:
            for name, rule in checks.items():
                batch.create_check_constraint(f"ck_{table}_{name}", sa.text(rule))
    with op.batch_alter_table("patients") as batch:
        batch.alter_column(
            "birth_date",
            existing_type=sa.String(10),
            type_=sa.Date(),
            existing_nullable=False,
            postgresql_using="birth_date::date",
        )
        batch.create_unique_constraint("uq_patients_id_clinic_id", ["id", "clinic_id"])
    with op.batch_alter_table("assessments") as batch:
        if postgres:
            batch.drop_constraint(OLD_PATIENT_KEY, type_="foreignkey")
        batch.create_foreign_key(
            "fk_assessments_patient_same_clinic",
            "patients",
            ["patient_id", "clinic_id"],
            ["id", "clinic_id"],
        )
    install(op.get_bind(), "guards_v1.sql")


def downgrade():
    postgres = op.get_bind().dialect.name == "postgresql"
    if postgres:
        for table, names in TRIGGERS.items():
            for name in names:
                op.execute(f"DROP TRIGGER {name} ON {table}")
        for name in FUNCTIONS:
            op.execute(f"DROP FUNCTION {name}()")
        op.execute("DROP FUNCTION kinua_demo_clinic(text)")
    with op.batch_alter_table("assessments") as batch:
        batch.drop_constraint("fk_assessments_patient_same_clinic", type_="foreignkey")
        if postgres:
            batch.create_foreign_key(
                OLD_PATIENT_KEY, "patients", ["patient_id"], ["id"]
            )
    with op.batch_alter_table("patients") as batch:
        batch.drop_constraint("uq_patients_id_clinic_id", type_="unique")
        batch.alter_column(
            "birth_date",
            existing_type=sa.Date(),
            type_=sa.String(10),
            existing_nullable=False,
            postgresql_using="to_char(birth_date, 'YYYY-MM-DD')",
        )
    for table, checks in CHECKS.items():
        with op.batch_alter_table(table) as batch:
            for name in checks:
                batch.drop_constraint(f"ck_{table}_{name}", type_="check")
