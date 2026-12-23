"""Regras de proteção gravadas no próprio PostgreSQL (`app/sql/`)."""

from pathlib import Path

from sqlalchemy import CheckConstraint, event

from .database import Base

SQL = Path(__file__).parents[1] / "sql"


def one_of(table: str, column: str, *values: str) -> CheckConstraint:
    """Só aceita os valores da lista."""
    allowed = ", ".join(f"'{value}'" for value in values)
    return CheckConstraint(f"{column} IN ({allowed})", name=f"ck_{table}_{column}")


def install(connection, name: str) -> None:
    if connection.dialect.name == "postgresql":
        # Direto no driver: o SQLAlchemy trataria os `%` das funções como parâmetros.
        with connection.connection.cursor() as cursor:
            cursor.execute((SQL / name).read_text(encoding="utf-8"))


@event.listens_for(Base.metadata, "after_create")
def _install_in_tests(_target, connection, **_):
    for name in ("guards_v1.sql", "isolation_v1.sql", "app_role.sql"):
        install(connection, name)
