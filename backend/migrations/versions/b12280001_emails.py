"""Fila de e-mails.

Revision ID: b12280260001
Revises: b12230260005
"""

import sqlalchemy as sa
from alembic import op

revision = "b12280260001"
down_revision = "b12230260005"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "emails",
        sa.Column("id", sa.String(36), nullable=False),
        sa.Column("kind", sa.String(30), nullable=False),
        sa.Column("member_id", sa.String(36), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("next_attempt_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("kind IN ('clinic_invite')", name="ck_emails_kind"),
        sa.ForeignKeyConstraint(
            ["member_id"], ["clinic_members.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_emails_member_id", "emails", ["member_id"])
    op.create_index("ix_emails_next_attempt_at", "emails", ["next_attempt_at"])


def downgrade():
    op.drop_table("emails")
