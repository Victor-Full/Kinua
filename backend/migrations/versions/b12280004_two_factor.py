"""Verificação em duas etapas.

Revision ID: b12280260004
Revises: b12280260003
"""

import sqlalchemy as sa
from alembic import op

revision = "b12280260004"
down_revision = "b12280260003"
branch_labels = None
depends_on = None

KINDS = ("clinic_invite", "password_reset", "password_changed")
NEW_KINDS = ("two_factor_enabled", "two_factor_released", "recovery_code_used")


def allow(kinds):
    accepted = ", ".join(f"'{kind}'" for kind in kinds)
    with op.batch_alter_table("emails") as emails:
        emails.drop_constraint("ck_emails_kind", type_="check")
        emails.create_check_constraint("ck_emails_kind", f"kind IN ({accepted})")


def upgrade():
    op.add_column("users", sa.Column("totp_secret", sa.Text()))
    op.add_column("users", sa.Column("totp_pending", sa.Text()))
    op.add_column("users", sa.Column("totp_last_step", sa.BigInteger()))
    op.add_column(
        "sessions",
        sa.Column("verified", sa.Boolean(), nullable=False, server_default="false"),
    )
    op.create_table(
        "recovery_codes",
        sa.Column("user_id", sa.String(36), nullable=False),
        sa.Column("code_hash", sa.String(64), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id", "code_hash"),
    )
    allow(KINDS + NEW_KINDS)


def downgrade():
    op.execute(f"DELETE FROM emails WHERE kind NOT IN {KINDS}")
    allow(KINDS)
    op.drop_table("recovery_codes")
    # Sem a coluna, ninguém saberia quais sessões passaram pela segunda etapa.
    op.execute("DELETE FROM sessions")
    op.drop_column("sessions", "verified")
    for column in ("totp_last_step", "totp_pending", "totp_secret"):
        op.drop_column("users", column)
