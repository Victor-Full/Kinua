"""Rodízio da fila de vídeos entre as clínicas.

Revision ID: b12220260001
Revises: a91809260001
"""

import sqlalchemy as sa
from alembic import op

revision = "b12220260001"
down_revision = "a91809260001"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "video_turns",
        sa.Column("clinic_id", sa.String(36), nullable=False),
        sa.Column("served_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["clinic_id"], ["clinics.id"]),
        sa.PrimaryKeyConstraint("clinic_id"),
    )


def downgrade():
    op.drop_table("video_turns")
