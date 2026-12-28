"""Senha esquecida e aviso de troca: e-mail da pessoa, e não de uma clínica.

Revision ID: b12280260003
Revises: b12280260002
"""

import sqlalchemy as sa
from alembic import op

revision = "b12280260003"
down_revision = "b12280260002"
branch_labels = None
depends_on = None

KINDS = {
    "emails": ("clinic_invite", "password_reset", "password_changed"),
    "account_links": ("invite", "password_reset"),
}


def allow(table, kinds):
    name = f"ck_{table}_kind"
    accepted = ", ".join(f"'{kind}'" for kind in kinds)
    with op.batch_alter_table(table) as changed:
        changed.drop_constraint(name, type_="check")
        changed.create_check_constraint(name, f"kind IN ({accepted})")


def upgrade():
    op.add_column("emails", sa.Column("user_id", sa.String(36)))
    op.execute(
        "UPDATE emails SET user_id = (SELECT user_id FROM clinic_members "
        "WHERE clinic_members.id = emails.member_id)"
    )
    with op.batch_alter_table("emails") as emails:
        emails.alter_column("user_id", existing_type=sa.String(36), nullable=False)
        emails.alter_column("member_id", existing_type=sa.String(36), nullable=True)
        emails.create_foreign_key(
            "emails_user_id_fkey", "users", ["user_id"], ["id"], ondelete="CASCADE"
        )
    op.create_index("ix_emails_user_id", "emails", ["user_id"])
    for table, kinds in KINDS.items():
        allow(table, kinds)


def downgrade():
    for table, kinds in KINDS.items():
        # Mensagem ou link que a estrutura anterior não conhece.
        op.execute(f"DELETE FROM {table} WHERE kind <> '{kinds[0]}'")
        allow(table, kinds[:1])
    op.drop_index("ix_emails_user_id", "emails")
    with op.batch_alter_table("emails") as emails:
        emails.drop_constraint("emails_user_id_fkey", type_="foreignkey")
        emails.drop_column("user_id")
        emails.alter_column("member_id", existing_type=sa.String(36), nullable=False)
