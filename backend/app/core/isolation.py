"""Diz ao PostgreSQL de qual clínica é cada transação.

As regras ficam em app/sql/isolation_v1.sql. Esquecer de chamar uma destas
funções não vaza nada: sem clínica definida, o banco devolve zero linhas.
"""

from sqlalchemy import event, text
from sqlalchemy.orm import Session

APP_ROLE = "kinua_app"
_SCOPE = "kinua_scope"
_APPLY = text(
    "SELECT set_config('kinua.clinic', :clinic, true), "
    "set_config('kinua.access', :access, true)"
)


def use_clinic(db: Session, clinic_id: str) -> None:
    _use(db, clinic=clinic_id, access="clinic")


def use_platform(db: Session, clinic_id: str) -> None:
    """Administração da plataforma: cadastro e registro de ações, sem pacientes."""
    _use(db, clinic=clinic_id, access="platform")


def use_worker(db: Session) -> None:
    """Fila de vídeos: avaliações e pedidos de todas as clínicas, sem pacientes."""
    _use(db, clinic="", access="worker")


def _use(db: Session, **scope: str) -> None:
    db.info[_SCOPE] = scope
    if db.in_transaction():
        _apply(db.connection(), scope)


def _apply(connection, scope) -> None:
    if connection.dialect.name == "postgresql":
        connection.execute(_APPLY, scope)


@event.listens_for(Session, "after_begin")
def _every_transaction(db, _transaction, connection):
    # O valor vale só na transação: a conexão volta limpa para a próxima pessoa.
    if scope := db.info.get(_SCOPE):
        _apply(connection, scope)
