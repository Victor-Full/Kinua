"""Ficha do paciente em colunas e fim das tabelas e colunas sem uso.

Revision ID: b12230260002
Revises: b12230260001
"""

import sqlalchemy as sa
from alembic import op

revision = "b12230260002"
down_revision = "b12230260001"
branch_labels = None
depends_on = None

TEXTS = {
    "biological_sex": sa.String(20),
    "dominance": sa.String(20),
    "phone": sa.String(40),
    "email": sa.String(254),
    "occupation": sa.String(160),
    "sport": sa.String(160),
    "notes": sa.Text(),
    "history": sa.Text(),
    "complaint": sa.Text(),
}
NUMBERS = ("height_cm", "weight_kg")
CHECKS = {
    "biological_sex": "biological_sex IN ('', 'female', 'male', 'intersex')",
    "dominance": "dominance IN ('', 'right', 'left', 'both')",
}
UNUSED = {
    "provider": sa.String(40),
    "external_subscription_id": sa.String(200),
    "external_customer_id": sa.String(200),
    "period_start": sa.DateTime(timezone=True),
    "period_end": sa.DateTime(timezone=True),
}


def upgrade():
    postgres = op.get_bind().dialect.name == "postgresql"

    def field(name):
        return (
            f"details->>'{name}'" if postgres else f"json_extract(details, '$.{name}')"
        )

    with op.batch_alter_table("patients") as batch:
        for name, kind in TEXTS.items():
            batch.add_column(sa.Column(name, kind, server_default="", nullable=False))
        for name in NUMBERS:
            batch.add_column(sa.Column(name, sa.Float()))
    values = [f"{name} = coalesce({field(name)}, '')" for name in TEXTS]
    values += [f"{name} = CAST({field(name)} AS double precision)" for name in NUMBERS]
    op.execute(f"UPDATE patients SET {', '.join(values)}")
    with op.batch_alter_table("patients") as batch:
        batch.drop_column("details")
        for name, rule in CHECKS.items():
            batch.create_check_constraint(f"ck_patients_{name}", sa.text(rule))

    op.add_column(
        "users",
        sa.Column("registration", sa.String(80), server_default="", nullable=False),
    )
    op.execute(
        "UPDATE users SET registration = coalesce((SELECT p.registration "
        "FROM professionals p WHERE p.user_id = users.id), '')"
    )
    op.drop_table("professionals")
    op.drop_table("protocol_steps")
    with op.batch_alter_table("clinics") as batch:
        for name in UNUSED:
            batch.drop_column(name)


def downgrade():
    postgres = op.get_bind().dialect.name == "postgresql"
    with op.batch_alter_table("clinics") as batch:
        for name, kind in UNUSED.items():
            batch.add_column(sa.Column(name, kind))
    op.create_table(
        "protocol_steps",
        sa.Column("id", sa.String(140), primary_key=True),
        sa.Column(
            "version_id",
            sa.String(100),
            sa.ForeignKey("protocol_versions.id"),
            nullable=False,
        ),
        sa.Column("key", sa.String(40), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("definition", sa.JSON(), nullable=False),
        sa.UniqueConstraint("version_id", "key"),
    )
    # As etapas sempre foram uma cópia do que está na versão do protocolo.
    versions = sa.table(
        "protocol_versions", sa.column("id"), sa.column("definition", sa.JSON())
    )
    steps = sa.table(
        "protocol_steps",
        *(sa.column(name) for name in ("id", "version_id", "key", "position")),
        sa.column("definition", sa.JSON()),
    )
    copies = [
        {
            "id": f"{version.id}:{step['key']}",
            "version_id": version.id,
            "key": step["key"],
            "position": position,
            "definition": step,
        }
        for version in op.get_bind().execute(sa.select(versions)).all()
        for position, step in enumerate(version.definition["steps"])
    ]
    if copies:
        op.bulk_insert(steps, copies)
    op.create_table(
        "professionals",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "user_id",
            sa.String(36),
            sa.ForeignKey("users.id"),
            nullable=False,
            unique=True,
        ),
        sa.Column("registration", sa.String(80), nullable=False),
    )
    op.execute(
        "INSERT INTO professionals (id, user_id, registration) "
        "SELECT id, id, registration FROM users"
    )
    with op.batch_alter_table("users") as batch:
        batch.drop_column("registration")

    with op.batch_alter_table("patients") as batch:
        for name in CHECKS:
            batch.drop_constraint(f"ck_patients_{name}", type_="check")
        batch.add_column(sa.Column("details", sa.JSON()))
    pairs = ", ".join(f"'{name}', {name}" for name in (*TEXTS, *NUMBERS))
    build = "json_build_object" if postgres else "json_object"
    op.execute(f"UPDATE patients SET details = {build}({pairs})")
    with op.batch_alter_table("patients") as batch:
        batch.alter_column("details", existing_type=sa.JSON(), nullable=False)
        for name in (*TEXTS, *NUMBERS):
            batch.drop_column(name)
