"""Prazo sem uso e aparelho de cada sessão.

Revision ID: b12280260005
Revises: b12280260004
"""

import sqlalchemy as sa
from alembic import op

revision = "b12280260005"
down_revision = "b12280260004"
branch_labels = None
depends_on = None


def upgrade():
    # Ninguém sabe o aparelho nem o último uso das antigas: todos entram de novo.
    op.execute("DELETE FROM sessions")
    with op.batch_alter_table("sessions") as sessions:
        sessions.add_column(sa.Column("id", sa.String(36), nullable=False))
        sessions.add_column(sa.Column("device", sa.String(80), nullable=False))
        for column in ("created_at", "last_seen_at"):
            sessions.add_column(
                sa.Column(column, sa.DateTime(timezone=True), nullable=False)
            )
        sessions.create_unique_constraint("uq_sessions_id", ["id"])


def downgrade():
    with op.batch_alter_table("sessions") as sessions:
        sessions.drop_constraint("uq_sessions_id", type_="unique")
        for column in ("last_seen_at", "created_at", "device", "id"):
            sessions.drop_column(column)
