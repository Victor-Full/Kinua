"""Conexão com o banco.

Cada pedido só recebe uma conexão quando há vaga. Sem isso, os pedidos em excesso
ocupavam todas as threads esperando conexão, e quem já tinha conexão não conseguia
thread para terminar: o sistema parava por 30 segundos.
"""

import asyncio
from pathlib import Path
from weakref import WeakKeyDictionary

from fastapi import Depends, HTTPException
from sqlalchemy import create_engine, event
from sqlalchemy.dialects import postgresql, sqlite
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .config import settings
from .isolation import APP_ROLE


class Base(DeclarativeBase):
    pass


def connection_options(url: str) -> dict:
    if url.startswith("sqlite"):
        return {"check_same_thread": False}
    config = settings()
    limits = {
        # Um registro preso não pode segurar as outras clínicas.
        "lock_timeout": config.db_lock_timeout_ms,
        "statement_timeout": config.db_statement_timeout_ms,
        # O sistema em uso não é o dono das tabelas: não muda a estrutura, não
        # apaga paciente e obedece à separação por clínica.
        "role": APP_ROLE,
    }
    return {"options": " ".join(f"-c {name}={value}" for name, value in limits.items())}


url = settings().database_url
if url.startswith("sqlite:///"):
    Path(url.removeprefix("sqlite:///")).parent.mkdir(parents=True, exist_ok=True)
engine = create_engine(
    url,
    connect_args=connection_options(url),
    pool_pre_ping=True,
    pool_size=settings().db_connections,
    max_overflow=0,
)
if url.startswith("sqlite"):

    @event.listens_for(engine, "connect")
    def foreign_keys(connection, _):
        connection.execute("PRAGMA foreign_keys=ON")


SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


def owner_sessions() -> sessionmaker:
    """Só para comandos de administração, como criar a primeira conta."""
    return sessionmaker(
        bind=create_engine(settings().owner_url), expire_on_commit=False
    )


def one_moment(db) -> None:
    """Até o próximo commit, todas as leituras enxergam o mesmo instante."""
    db.commit()
    if db.bind.dialect.name == "postgresql":
        db.connection(execution_options={"isolation_level": "REPEATABLE READ"})


def insert_into(db, model):
    """INSERT que aceita `on_conflict_do_update`, no PostgreSQL e no SQLite."""
    dialect = postgresql if db.bind.dialect.name == "postgresql" else sqlite
    return dialect.insert(model)


class ConnectionSlots:
    """Fila de espera: no máximo `limit` pedidos usam o banco ao mesmo tempo."""

    def __init__(self, limit: int, wait_seconds: float):
        self.limit, self.wait_seconds = limit, wait_seconds
        # Um semáforo pertence ao loop em que é usado; os testes criam vários.
        self._by_loop: WeakKeyDictionary = WeakKeyDictionary()

    async def __call__(self):
        loop = asyncio.get_running_loop()
        slots = self._by_loop.setdefault(loop, asyncio.Semaphore(self.limit))
        try:
            await asyncio.wait_for(slots.acquire(), self.wait_seconds)
        except TimeoutError:
            raise HTTPException(
                503,
                "O sistema está com muitos acessos agora. Tente novamente em instantes.",
                headers={"Retry-After": "5"},
            ) from None
        try:
            yield
        finally:
            slots.release()


connection_slot = ConnectionSlots(settings().db_connections, settings().db_wait_seconds)


def get_db(_: None = Depends(connection_slot, scope="function")):
    with SessionLocal() as db:
        yield db
