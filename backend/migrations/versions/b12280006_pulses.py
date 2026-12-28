"""Sinal de vida do processador.

Revision ID: b12280260006
Revises: b12280260005
"""

import sqlalchemy as sa
from alembic import op

revision = "b12280260006"
down_revision = "b12280260005"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "pulses",
        sa.Column("part", sa.String(20), nullable=False),
        sa.Column("seen_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("part"),
    )


def downgrade():
    op.drop_table("pulses")
