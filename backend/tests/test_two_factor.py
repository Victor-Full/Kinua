"""Verificação em duas etapas: nenhuma rota abre só com a senha."""

import re
import time

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app import models as m
from app.accounts import new_account
from app.core import totp
from app.core.config import settings
from app.core.secrets_box import unseal
from app.core.security import hasher
from app.main import app
from tests.invites import read_email
from tests.test_clinic_members import login

EMAIL = "user1@test.local"


@pytest.fixture(autouse=True)
def required(monkeypatch):
    monkeypatch.setattr(settings(), "require_two_factor", True)


@pytest.fixture
def clock(monkeypatch):
    """Avança para o próximo código sem esperar 30 segundos."""
    real, shift = time.time, [0]
    monkeypatch.setattr(totp.time, "time", lambda: real() + shift[0])

    def advance(seconds=30):
        shift[0] += seconds

    return advance


def code(secret, steps=0):
    return totp.code_at(secret, int(totp.time.time()) // totp.PERIOD + steps)


def send(client, answer):
    return client.post("/auth/two-factor", json={"code": answer})


def start(client, current=""):
    return client.post("/auth/two-factor/setup", json={"code": current})


def enable(client, secret):
    return client.post("/auth/two-factor/enable", json={"code": code(secret)})


def enrol(client, email=EMAIL):
    assert login(client, email).status_code == 200
    secret = start(client).json()["secret"]
    answer = enable(client, secret)
    assert answer.status_code == 200, answer.text
    return secret, answer.json()["recovery_codes"]


def device():
    return TestClient(app, headers={"X-Requested-With": "Biometria"})


def test_code_follows_the_standard():
    # Exemplo da RFC 6238 para SHA-1, com 6 números.
    secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
    assert totp.code_at(secret, 59 // 30) == "287082"
    assert totp.code_at(secret, 1111111109 // 30) == "081804"


# Todas as rotas que não pedem sessão. Rota nova só entra aqui de propósito.
OPEN = {
    "/health",
    "/health/live",
    "/health/ready",
    "/version",
    "/auth/login",
    "/auth/activate/check",
    "/auth/activate",
    "/auth/password/forgot",
    "/auth/password/reset/check",
    "/auth/password/reset",
}
SECOND_STEP = {
    "/auth/logout",
    "/auth/two-factor",
    "/auth/two-factor/setup",
    "/auth/two-factor/enable",
}


@pytest.mark.parametrize("missing", ["two_factor_setup", "two_factor_code"])
def test_password_alone_opens_no_route(client, db, missing):
    if missing == "two_factor_code":
        enrol(client)
    login(client, EMAIL)
    checked = 0
    for path, methods in app.openapi()["paths"].items():
        for method in methods:
            if path in OPEN or (
                path in SECOND_STEP and (method, path) != ("get", "/auth/two-factor")
            ):
                continue
            answer = client.request(method, re.sub(r"\{\w+\}", "x", path), json={})
            assert answer.status_code == 403, (method, path, answer.text)
            assert answer.json()["detail"]["code"] == missing, (method, path)
            checked += 1
    assert checked > 40


def test_first_time_turns_it_on_and_opens_a_new_session(client, db):
    login(client, EMAIL)
    before = client.cookies["biometria_session"]
    setup = start(client).json()
    assert setup["uri"].startswith("otpauth://totp/KINUA:user1%40test.local?secret=")
    assert setup["qr"]["path"].startswith("M") and setup["qr"]["size"] > 20
    assert send(client, code(setup["secret"])).status_code == 409
    wrong = f"{(int(code(setup['secret'])) + 1) % 1_000_000:06d}"
    answer = client.post("/auth/two-factor/enable", json={"code": wrong})
    assert answer.status_code == 422
    assert client.get("/auth/me").status_code == 403

    answer = enable(client, setup["secret"])
    assert len(set(answer.json()["recovery_codes"])) == 10
    assert client.get("/auth/me").status_code == 200
    # O cookie de antes da verificação não abre nada.
    assert client.cookies["biometria_session"] != before
    with device() as old:
        old.cookies.set("biometria_session", before)
        assert old.get("/auth/me").status_code == 401
    assert "foi ligada" in read_email(db, EMAIL)
    with db() as session:
        user = session.scalar(select(m.User).where(m.User.email == EMAIL))
        assert setup["secret"] not in user.totp_secret
        assert unseal(user.totp_secret, user.id) == setup["secret"]
        with pytest.raises(Exception):  # noqa: B017
            unseal(user.totp_secret, "outra-pessoa")
        stored = session.scalars(select(m.RecoveryCode.code_hash)).all()
        assert not {c.replace("-", "") for c in answer.json()["recovery_codes"]} & set(
            stored
        )
        actions = session.scalars(select(m.AuditLog.action)).all()
        assert {"auth.two_factor_enabled", "auth.login"} <= set(actions)


def test_code_works_once_and_in_its_time(client, db, clock):
    secret, _ = enrol(client)
    first = code(secret)
    with device() as other:
        login(other, EMAIL)
        # O código que ligou a verificação já foi usado.
        assert send(other, first).status_code == 422
        clock()
        fresh = code(secret)
        assert send(other, fresh[:3] + " " + fresh[3:]).status_code == 200
        assert other.get("/dashboard").status_code == 200
        assert send(other, fresh).status_code == 409
        login(other, EMAIL)
        assert send(other, fresh).status_code == 422
        clock(90)
        assert send(other, code(secret, steps=-2)).status_code == 422
        assert send(other, code(secret, steps=1)).status_code == 200


@pytest.mark.parametrize("text", ["setup", "../etc/passwd", "12345", "1234567", "' OR"])
def test_text_that_is_not_a_code_is_refused_at_the_door(client, text):
    login(client, EMAIL)
    assert start(client, text).status_code == 422
    assert send(client, text).status_code == 422


def test_wrong_codes_are_limited_even_with_a_new_login(client, db, clock):
    secret, reserve = enrol(client)
    clock()
    good = code(secret)
    bad = f"{(int(good) + 1) % 1_000_000:06d}"
    for _ in range(5):
        login(client, EMAIL)
        assert send(client, bad).status_code == 422
    login(client, EMAIL)
    assert send(client, good).status_code == 429
    assert send(client, reserve[0]).status_code == 429


def test_recovery_code_works_once_and_warns(client, db):
    _, reserve = enrol(client)
    read_email(db, EMAIL)
    login(client, EMAIL)
    assert send(client, reserve[0].upper()).status_code == 200
    assert client.get("/auth/two-factor").json() == {
        "enabled": True,
        "recovery_codes_left": 9,
    }
    assert "códigos de reserva acabou" in read_email(db, EMAIL)
    login(client, EMAIL)
    assert send(client, reserve[0]).status_code == 422


def test_new_codes_and_new_phone_ask_for_the_current_code(client, db, clock):
    secret, reserve = enrol(client)
    with device() as other:
        login(other, EMAIL)
        # Quem só tem a senha não troca o celular da pessoa.
        assert start(other, code(secret)).status_code == 403
        assert enable(other, secret).status_code == 403
        assert send(other, reserve[9]).status_code == 200

        clock()
        assert (
            client.post("/auth/two-factor/codes", json={"code": "000000"}).status_code
            == 422
        )
        renewed = client.post("/auth/two-factor/codes", json={"code": code(secret)})
        renewed = renewed.json()["recovery_codes"]
        assert start(client).status_code == 422
        assert start(client, reserve[0]).status_code == 422
        moved = start(client, renewed[0]).json()["secret"]
        assert client.get("/auth/two-factor").json()["enabled"] is True
        assert enable(client, moved).status_code == 200
        # Os outros aparelhos entram de novo, com o celular novo.
        assert other.get("/auth/me").status_code == 401
        login(other, EMAIL)
        clock()
        assert send(other, code(secret)).status_code == 422
        assert send(other, code(moved)).status_code == 200


def test_only_the_platform_releases_a_lost_phone(client, db):
    with db() as session:
        new_account(
            session,
            "clinic-2",
            identifier="global",
            email="global@test.local",
            name="Global QA",
            role="platform_admin",
            password_hash=hasher.hash("Test-password-123"),
        )
        session.commit()
        member = session.scalar(
            select(m.ClinicMember.id).where(m.ClinicMember.user_id == "user-1")
        )
        own = session.scalar(
            select(m.ClinicMember.id).where(m.ClinicMember.user_id == "global")
        )
    release = f"/platform/users/{member}/two-factor/release"
    enrol(client)
    read_email(db, EMAIL)
    # O administrador da clínica não alcança o login de ninguém.
    assert client.post(release).status_code == 403
    with device() as platform:
        enrol(platform, "global@test.local")
        assert (
            platform.post(f"/platform/users/{own}/two-factor/release").status_code
            == 409
        )
        listed = platform.get("/platform/users?q=user1").json()
        assert listed[0]["two_factor"] is True
        assert not any(key.startswith("totp") for key in listed[0])
        assert platform.post(release).status_code == 200
        assert platform.post(release).status_code == 409

    assert client.get("/auth/me").status_code == 401
    # Quem roubou a senha não aproveita a liberação.
    assert login(client, EMAIL).status_code == 401
    token = read_email(db, EMAIL).split("/senha#")[1].split()[0]
    assert (
        client.post(
            "/auth/password/reset",
            json={"token": token, "password": "Uma-frase-nova-qualquer"},
        ).status_code
        == 200
    )
    login(client, EMAIL, "Uma-frase-nova-qualquer")
    assert client.get("/auth/me").json()["detail"]["code"] == "two_factor_setup"


def test_new_password_still_asks_for_the_code(client, db):
    _, reserve = enrol(client)
    read_email(db, EMAIL)
    client.post("/auth/password/forgot", json={"email": EMAIL})
    token = read_email(db, EMAIL).split("/senha#")[1].split()[0]
    client.post(
        "/auth/password/reset",
        json={"token": token, "password": "Uma-frase-nova-qualquer"},
    )
    login(client, EMAIL, "Uma-frase-nova-qualquer")
    assert client.get("/auth/me").json()["detail"]["code"] == "two_factor_code"
    assert send(client, reserve[0]).status_code == 200


def test_half_open_session_is_short_and_can_leave(client, db):
    login(client, EMAIL)
    with db() as session:
        left = session.scalar(select(m.Session)).expires_at
        left = left.replace(tzinfo=m.now().tzinfo) - m.now()
        assert left.total_seconds() <= 15 * 60
    assert client.post("/auth/logout").status_code == 200
    assert client.post("/auth/logout").status_code == 401


def test_demo_has_no_second_step(client, db):
    with db() as session:
        session.add(m.Clinic(id="demo", name="Demo", is_demo=True))
        session.flush()
        new_account(
            session,
            "demo",
            name="Demo",
            email="demo@test.local",
            password_hash=hasher.hash("Test-password-123"),
        )
        session.commit()
    login(client, "demo@test.local")
    assert client.get("/auth/me").status_code == 200
    assert start(client).status_code == 403
