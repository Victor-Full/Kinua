"""Paciente pode ser arquivado, sem apagar nada.

Revision ID: b12230260005
Revises: b12230260004
"""

import sqlalchemy as sa
from alembic import op

revision = "b12230260005"
down_revision = "b12230260004"
branch_labels = None
depends_on = None

INDEX = ["clinic_id", sa.text("created_at DESC"), "id"]


def upgrade():
    op.add_column("patients", sa.Column("archived_at", sa.DateTime(timezone=True)))
    op.drop_index("ix_patients_list", "patients")
    op.create_index(
        "ix_patients_list", "patients", INDEX, postgresql_include=["archived_at"]
    )


def downgrade():
    op.drop_index("ix_patients_list", "patients")
    op.create_index("ix_patients_list", "patients", INDEX)
    op.drop_column("patients", "archived_at")
