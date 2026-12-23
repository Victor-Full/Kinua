"""Muitos acessos ao mesmo tempo, limites de espera e entrada inválida."""

import asyncio
import os
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import httpx
import pytest
from fastapi import Depends, FastAPI
from sqlalchemy import create_engine, event, select, text
from sqlalchemy.exc import OperationalError

from app import models as m
from app.core import database
from app.core.config import settings
from app.core.login_limit import count_login_attempt
from app.core.security import digest
from app.main import app


def test_requests_over_the_limit_wait_and_finish():
    """Mais pedidos do que threads e conexões: todos terminam, sem estourar o limite."""
    limit = 3
    slot = database.ConnectionSlots(limit, wait_seconds=30)
    using, peak, lock = 0, 0, threading.Lock()

    def session(_: None = Depends(slot, scope="function")):
        nonlocal using, peak
        with lock:
            using += 1
            peak = max(peak, using)
        yield
        with lock:
            using -= 1

    probe = FastAPI()

    def user(_: None = Depends(session, scope="function")):
        threading.Event().wait(0.01)

    @probe.get("/")
    def read(_: None = Depends(user), __: None = Depends(session, scope="function")):
        threading.Event().wait(0.01)
        return "ok"

    async def crowd():
        transport = httpx.ASGITransport(app=probe)
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as http:
            return await asyncio.gather(*[http.get("/") for _ in range(120)])

    responses = asyncio.run(crowd())
    assert {r.status_code for r in responses} == {200}
    assert peak == limit and using == 0


def test_full_queue_answers_503_instead_of_hanging():
    slot = database.ConnectionSlots(1, wait_seconds=0.05)
    release = threading.Event()
    probe = FastAPI()

    @probe.get("/")
    def read(_: None = Depends(slot, scope="function")):
        release.wait(5)
        return "ok"

    async def crowd():
        transport = httpx.ASGITransport(app=probe)
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as http:
            first = asyncio.create_task(http.get("/"))
            await asyncio.sleep(0.02)
            second = await http.get("/")
            release.set()
            return await first, second, await http.get("/")

    first, second, third = asyncio.run(crowd())
    assert (first.status_code, second.status_code, third.status_code) == (200, 503, 200)
    assert second.headers["retry-after"]


def test_every_route_takes_a_slot_before_a_connection():
    """Rota com banco fora da fila traz o travamento de volta."""

    def walk(dependant):
        yield dependant
        for child in dependant.dependencies:
            yield from walk(child)

    checked = 0
    for route in app.routes:
        for item in (
            walk(getattr(route, "dependant", None))
            if hasattr(route, "dependant")
            else ()
        ):
            if item.call is database.get_db:
                checked += 1
                assert item.scope == "function", route.path
                assert any(
                    child.call is database.connection_slot
                    for child in item.dependencies
                ), route.path
    assert checked


def test_simultaneous_wrong_passwords_are_all_counted(db):
    key = digest("alvo@test.local")

    def attempt(_):
        with db() as session:
            return count_login_attempt(session, key)

    with ThreadPoolExecutor(8) as pool:
        counts = sorted(pool.map(attempt, range(24)))
    assert counts == list(range(1, 25))


def test_right_password_clears_the_count(client, db):
    bad = {"email": "user1@test.local", "password": "errada"}
    for _ in range(4):
        assert client.post("/auth/login", json=bad).status_code == 401
    good = {**bad, "password": "Test-password-123"}
    assert client.post("/auth/login", json=good).status_code == 200
    with db() as session:
        assert session.get(m.LoginAttempt, digest(bad["email"])) is None


def test_block_ends_after_the_window(client, db):
    body = {"email": "user1@test.local", "password": "Test-password-123"}
    with db() as session:
        session.add(m.LoginAttempt(key=digest(body["email"]), count=9))
        session.commit()
    assert client.post("/auth/login", json=body).status_code == 429
    with db() as session:
        attempt = session.get(m.LoginAttempt, digest(body["email"]))
        attempt.window_start = m.now() - timedelta(minutes=16)
        session.commit()
    assert client.post("/auth/login", json=body).status_code == 200


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("post", "/patients/search", {"q": "a\x00b"}),
        ("post", "/patients", {"name": "Ana\x00", "birth_date": "1990-01-01"}),
        ("post", "/assessments", {"patient_id": "x\x00"}),
        ("post", "/admin/users", {"name": "Ana\x00 B", "email": "a@b.co"}),
        ("post", "/auth/login", {"email": "a\x00@b.co", "password": "x"}),
    ],
)
def test_null_character_is_refused(auth, method, path, body):
    assert auth.request(method, path, json=body).status_code == 422


postgres = pytest.mark.skipif(
    not os.environ.get("TEST_DATABASE_URL"), reason="exige PostgreSQL"
)


@postgres
@pytest.mark.parametrize("path", ["/patients/a%00b", "/assessments/a%00b"])
def test_null_character_in_the_address_is_refused(auth, path):
    assert auth.get(path).status_code == 422


@postgres
def test_locked_record_does_not_wait_forever(db, monkeypatch):
    monkeypatch.setattr(settings(), "db_lock_timeout_ms", 200)
    url = os.environ["TEST_DATABASE_URL"]
    impatient = create_engine(url, connect_args=database.connection_options(url))
    with db() as owner:
        schema = owner.scalar(text("select current_schema()"))
        owner.execute(
            select(m.Clinic).where(m.Clinic.id == "clinic-1").with_for_update()
        )
        with impatient.connect() as other, pytest.raises(OperationalError):
            other.execute(
                text(f'update "{schema}".clinics set name = name where id = :id'),
                {"id": "clinic-1"},
            )
    impatient.dispose()


def test_busy_database_answers_503(auth, db):
    engine = db.app_sessions.kw["bind"]

    @event.listens_for(engine, "before_cursor_execute")
    def fail(*_):
        raise OperationalError("select", {}, Exception("canceling statement"))

    try:
        response = auth.get("/dashboard")
    finally:
        event.remove(engine, "before_cursor_execute", fail)
    assert response.status_code == 503
    assert "canceling" not in response.text
