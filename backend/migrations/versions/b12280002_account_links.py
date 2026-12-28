"""Convite por link: a pessoa cria a própria senha.

Revision ID: b12280260002
Revises: b12280260001
"""

import sqlalchemy as sa
from alembic import op

revision = "b12280260002"
down_revision = "b12280260001"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("users") as users:
        users.alter_column("password_hash", existing_type=sa.Text(), nullable=True)
    op.create_table(
        "account_links",
        sa.Column("token_hash", sa.String(64), nullable=False),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("user_id", sa.String(36), nullable=False),
        sa.Column("member_id", sa.String(36)),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("kind IN ('invite')", name="ck_account_links_kind"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["member_id"], ["clinic_members.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("token_hash"),
    )
    for column in ("user_id", "member_id", "expires_at"):
        op.create_index(f"ix_account_links_{column}", "account_links", [column])


def downgrade():
    op.drop_table("account_links")
    # Sem senha criada, ninguém entra: um valor que nunca confere.
    op.execute("UPDATE users SET password_hash = '!' WHERE password_hash IS NULL")
    with op.batch_alter_table("users") as users:
        users.alter_column("password_hash", existing_type=sa.Text(), nullable=False)
