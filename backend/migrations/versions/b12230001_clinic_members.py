"""Um login para várias clínicas: a pessoa em `users`, o vínculo em `clinic_members`.

Revision ID: b12230260001
Revises: b12220260003
"""

import sqlalchemy as sa
from alembic import op

revision = "b12230260001"
down_revision = "b12220260003"
branch_labels = None
depends_on = None

MOVED = (
    "clinic_id, role, is_active, access_starts_at, access_expires_at, "
    "suspended_at, suspension_reason"
)
ROLES = "role IN ('admin', 'physiotherapist', 'platform_admin')"


def moment(name):
    return sa.Column(name, sa.DateTime(timezone=True))


def upgrade():
    postgres = op.get_bind().dialect.name == "postgresql"
    op.create_table(
        "clinic_members",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "clinic_id", sa.String(36), sa.ForeignKey("clinics.id"), nullable=False
        ),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("role", sa.String(20), nullable=False),
        sa.Column(
            "invite_pending", sa.Boolean(), server_default="false", nullable=False
        ),
        sa.Column("is_active", sa.Boolean(), server_default="true", nullable=False),
        moment("access_starts_at"),
        moment("access_expires_at"),
        moment("suspended_at"),
        sa.Column("suspension_reason", sa.Text()),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.UniqueConstraint(
            "user_id", "clinic_id", name="uq_clinic_members_user_clinic"
        ),
        sa.CheckConstraint(ROLES, name="ck_clinic_members_role"),
    )
    op.create_index("ix_clinic_members_clinic_id", "clinic_members", ["clinic_id"])
    # O vínculo de quem já existe usa o mesmo id da pessoa: os endereços não mudam.
    op.execute(
        f"INSERT INTO clinic_members (id, user_id, {MOVED}, created_at, updated_at) "
        f"SELECT id, id, {MOVED}, created_at, updated_at FROM users"
    )
    with op.batch_alter_table("sessions") as batch:
        batch.add_column(sa.Column("member_id", sa.String(36)))
        batch.create_foreign_key(
            "sessions_member_id_fkey",
            "clinic_members",
            ["member_id"],
            ["id"],
            ondelete="CASCADE",
        )
        batch.create_index("ix_sessions_member_id", ["member_id"])
    op.execute("UPDATE sessions SET member_id = user_id")
    with op.batch_alter_table("users") as batch:
        batch.drop_index("ix_users_clinic_id")
        batch.drop_constraint("ck_users_role", type_="check")
        if postgres:
            batch.drop_constraint("users_clinic_id_fkey", type_="foreignkey")
        for column in MOVED.split(", "):
            batch.drop_column(column)


def downgrade():
    # Cada pessoa volta a ter uma clínica só: fica a do vínculo mais antigo.
    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("clinic_id", sa.String(36)))
        batch.add_column(
            sa.Column(
                "role", sa.String(20), server_default="physiotherapist", nullable=False
            )
        )
        batch.add_column(
            sa.Column("is_active", sa.Boolean(), server_default="true", nullable=False)
        )
        for name in ("access_starts_at", "access_expires_at", "suspended_at"):
            batch.add_column(moment(name))
        batch.add_column(sa.Column("suspension_reason", sa.Text()))
    first = (
        "SELECT {column} FROM clinic_members WHERE user_id = users.id "
        "ORDER BY created_at, id LIMIT 1"
    )
    values = ", ".join(
        f"{column} = ({first.format(column=column)})" for column in MOVED.split(", ")
    )
    op.execute(f"UPDATE users SET {values}")
    with op.batch_alter_table("sessions") as batch:
        batch.drop_index("ix_sessions_member_id")
        batch.drop_constraint("sessions_member_id_fkey", type_="foreignkey")
        batch.drop_column("member_id")
    op.drop_table("clinic_members")
    with op.batch_alter_table("users") as batch:
        batch.alter_column("clinic_id", existing_type=sa.String(36), nullable=False)
        batch.alter_column("role", existing_type=sa.String(20), server_default=None)
        batch.create_foreign_key(
            "users_clinic_id_fkey", "clinics", ["clinic_id"], ["id"]
        )
        batch.create_check_constraint("ck_users_role", sa.text(ROLES))
        batch.create_index("ix_users_clinic_id", ["clinic_id"])
