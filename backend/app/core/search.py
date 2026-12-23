"""Busca por nome sem ligar para acento nem maiúscula: "joao" encontra "João"."""

import sqlite3
import unicodedata

from sqlalchemy import DDL, Engine, event, func

from .database import Base

# IMMUTABLE permite usar a função no índice; por isso o dicionário vai explícito.
SETUP = (
    "CREATE EXTENSION IF NOT EXISTS unaccent SCHEMA public",
    "CREATE EXTENSION IF NOT EXISTS pg_trgm SCHEMA public",
    """
    CREATE OR REPLACE FUNCTION sem_acento(texto text) RETURNS text
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$ SELECT lower(public.unaccent('public.unaccent'::regdictionary, texto)) $$
    """,
)


def contains(column, typed: str):
    """Filtro "contém o que foi digitado". `%` e `_` valem como texto."""
    escaped = typed.replace("/", "//").replace("%", "/%").replace("_", "/_")
    return func.sem_acento(column).like(func.sem_acento(f"%{escaped}%"), escape="/")


for statement in SETUP:
    event.listen(
        Base.metadata,
        "before_create",
        DDL(statement).execute_if(dialect="postgresql"),
    )


def _plain(text: str | None):
    if text is None:
        return None
    parts = unicodedata.normalize("NFKD", text)
    return "".join(c for c in parts if not unicodedata.combining(c)).lower()


@event.listens_for(Engine, "connect")
def _sqlite_function(connection, _):
    if isinstance(connection, sqlite3.Connection):
        connection.create_function("sem_acento", 1, _plain, deterministic=True)
