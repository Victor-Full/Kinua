"""Prazo da sessão, aviso e aparelhos conectados."""

from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, select

from app import jobs
from app import models as m
from app.core import security
from app.core.config import settings
from app.core.devices import device_name
from app.main import app
from tests.test_clinic_members import login

EMAIL = "user1@test.local"
CHROME = "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/140.0 Safari/537.36"


@pytest.fixture
def clock(monkeypatch):
    real, shift = m.now, [timedelta()]
    later = lambda: real() + shift[0]  # noqa: E731
    monkeypatch.setattr(m, "now", later)
    monkeypatch.setattr(security, "now", later)

    def advance(**time):
        shift[0] += timedelta(**time)

    return advance


@pytest.fixture
def other():
    with TestClient(
        app, headers={"X-Requested-With": "Biometria", "User-Agent": CHROME}
    ) as client:
        login(client, EMAIL)
        yield client


def keep(client):
    return client.post("/auth/session/keep")


def ending(client):
    return client.get("/auth/me").json()["ending"]


def test_two_hours_without_use_end_the_session(auth, clock):
    clock(minutes=114)
    # A leitura automática da tela não conta como uso.
    assert ending(auth) is None
    clock(minutes=2)
    warning = ending(auth)
    assert warning["renewable"] is True and 0 < warning["seconds_left"] <= 240
    assert keep(auth).status_code == 200
    assert ending(auth) is None
    clock(minutes=119)
    assert auth.get("/dashboard").status_code == 200
    clock(minutes=1, seconds=1)
    assert auth.get("/dashboard").status_code == 401
    assert keep(auth).status_code == 401


def test_twelve_hours_end_it_even_in_use(auth, clock):
    for _ in range(7):
        clock(minutes=102)
        assert keep(auth).status_code == 200
    assert ending(auth) is None
    clock(minutes=3)
    assert keep(auth).status_code == 200
    assert ending(auth)["renewable"] is False
    clock(minutes=4)
    assert keep(auth).status_code == 401


def test_leaving_during_a_click_is_not_a_server_failure(auth, db, monkeypatch):
    def leave_meanwhile(current):
        with db() as another:
            another.execute(delete(m.Session))
            another.commit()

    monkeypatch.setattr(security, "second_step", leave_meanwhile)
    assert keep(auth).status_code == 401


def test_devices_are_listed_and_closed(auth, other, client, db):
    devices = auth.get("/auth/sessions").json()
    assert [d["current"] for d in devices].count(True) == 1
    target = next(d for d in devices if not d["current"])
    assert target["device"] == "Chrome em Windows"
    own = next(d for d in devices if d["current"])
    assert auth.post(f"/auth/sessions/{own['id']}/close").status_code == 404
    with TestClient(app, headers={"X-Requested-With": "Biometria"}) as stranger:
        login(stranger, "user2@test.local")
        # Ninguém vê nem encerra o aparelho de outra pessoa.
        assert len(stranger.get("/auth/sessions").json()) == 1
        assert stranger.post(f"/auth/sessions/{target['id']}/close").status_code == 404
        assert stranger.post("/auth/sessions/close-others").status_code == 200
    assert other.get("/auth/me").status_code == 200
    assert auth.post(f"/auth/sessions/{target['id']}/close").status_code == 200
    assert other.get("/auth/me").status_code == 401
    login(other, EMAIL)
    assert auth.post("/auth/sessions/close-others").status_code == 200
    assert other.get("/auth/me").status_code == 401
    assert auth.get("/auth/me").status_code == 200
    with db() as session:
        actions = session.scalars(select(m.AuditLog.action)).all()
        assert "auth.device_closed" in actions


def test_idle_sessions_leave_the_list_and_the_database(
    auth, other, clock, db, monkeypatch
):
    clock(minutes=100)
    keep(auth)
    clock(minutes=30)
    assert len(auth.get("/auth/sessions").json()) == 1
    monkeypatch.setattr(jobs, "SessionLocal", db.app_sessions)
    jobs.clean_up()
    with db() as session:
        assert len(session.scalars(select(m.Session)).all()) == 1


def test_with_https_the_cookie_belongs_only_to_this_address(db, monkeypatch):
    monkeypatch.setattr(settings(), "secure_cookies", True)
    with TestClient(
        app,
        base_url="https://kinua.test",
        headers={"X-Requested-With": "Biometria"},
    ) as client:
        cookie = login(client, EMAIL).headers["set-cookie"]
        assert cookie.startswith("__Host-kinua=")
        assert "Secure" in cookie and "HttpOnly" in cookie and "Path=/" in cookie
        assert "Domain" not in cookie
        assert client.get("/auth/me").status_code == 200
        out = client.post("/auth/logout").headers["set-cookie"]
        # Sem Secure o navegador ignora a ordem de apagar este cookie.
        assert out.startswith("__Host-kinua=") and "Secure" in out
        assert "__Host-kinua" not in client.cookies


@pytest.mark.parametrize(
    "agent, name",
    [
        (CHROME + " Edg/140.0", "Edge em Windows"),
        ("Mozilla/5.0 (iPhone; CPU iPhone OS 26_0) Safari/604.1", "Safari em iPhone"),
        ("Mozilla/5.0 (Linux; Android 16) Chrome/140 Safari", "Chrome em Android"),
        ("<script>alert(1)</script>", "Navegador desconhecido"),
        ("", "Navegador desconhecido"),
    ],
)
def test_device_name(agent, name):
    assert device_name(agent) == name
