"""Contagem de falhas recentes, para o vigia.

Revision ID: b12280260007
Revises: b12280260006
"""

import sqlalchemy as sa
from alembic import op

revision = "b12280260007"
down_revision = "b12280260006"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "failures",
        sa.Column("id", sa.String(36), nullable=False),
        sa.Column("event", sa.String(40), nullable=False),
        sa.Column("at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_failures_at", "failures", ["at"])


def downgrade():
    op.drop_table("failures")
