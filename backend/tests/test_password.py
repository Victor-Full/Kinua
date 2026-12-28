"""Senha esquecida e troca de senha."""

from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app import models as m
from app.accounts import new_account
from app.core.security import hasher
from app.main import app
from tests.invites import PASSWORD, read_email
from tests.test_clinic_members import invite, login

EMAIL = "user1@test.local"
NEW = "Uma-frase-nova-qualquer"


def forgot(client, email=EMAIL):
    return client.post("/auth/password/forgot", json={"email": email})


def reset(client, token, password=NEW):
    return client.post(
        "/auth/password/reset", json={"token": token, "password": password}
    )


def change(client, current=PASSWORD, password=NEW):
    return client.post(
        "/auth/password", json={"current_password": current, "password": password}
    )


def queued(db):
    with db() as session:
        return session.scalars(select(m.Email.kind)).all()


def reset_token(db, email=EMAIL):
    return read_email(db, email).split("/senha#")[1].split()[0]


@pytest.fixture
def other_device(db):
    with TestClient(app, headers={"X-Requested-With": "Biometria"}) as other:
        login(other, EMAIL)
        yield other


def test_same_answer_for_every_address(auth, client, db):
    invite(auth, "convidada@test.local")
    with db() as session:
        session.add(m.Clinic(id="demo", name="Demo", is_demo=True))
        session.flush()
        new_account(
            session, "demo", name="Demo", email="demo@test.local", password_hash="x"
        )
        for waiting in session.scalars(select(m.Email)):
            session.delete(waiting)
        session.commit()
    answers = [
        forgot(client, email)
        for email in (
            EMAIL.upper(),
            "ninguem@test.local",
            "convidada@test.local",
            "demo@test.local",
        )
    ]
    assert {(a.status_code, a.text) for a in answers} == {(200, '{"ok":true}')}
    # Só a conta real, com senha criada, recebe a mensagem.
    assert queued(db) == ["password_reset"]


def test_reset_closes_every_session_and_warns(other_device, client, db):
    for _ in range(6):
        login(client, EMAIL, "errada")
    assert login(client, EMAIL).status_code == 429
    forgot(client)
    token = reset_token(db)
    checked = client.post("/auth/password/reset/check", json={"token": token})
    assert checked.json() == {"email": EMAIL}
    answer = reset(client, token)
    assert answer.status_code == 200 and "set-cookie" not in answer.headers
    assert other_device.get("/auth/me").status_code == 401
    # O bloqueio por senhas erradas cai junto, e o link não serve de novo.
    assert login(client, EMAIL, NEW).status_code == 200
    assert login(client, EMAIL).status_code == 401
    assert reset(client, token, "Outra-frase-qualquer").status_code == 410
    warning = read_email(db, EMAIL)
    assert "foi trocada" in warning or "acabou de ser trocada" in warning
    assert "#" not in warning and NEW not in warning
    with db() as session:
        assert "auth.password_reset" in session.scalars(select(m.AuditLog.action)).all()


def test_only_the_last_link_works_and_for_thirty_minutes(client, db, monkeypatch):
    forgot(client)
    old = reset_token(db)
    forgot(client)
    new = reset_token(db)
    assert reset(client, old).status_code == 410
    real = m.now
    monkeypatch.setattr(m, "now", lambda: real() + timedelta(minutes=31))
    assert reset(client, new).status_code == 410
    monkeypatch.setattr(m, "now", real)
    assert reset(client, new, "user1-e-uma-frase").status_code == 422
    assert reset(client, new).status_code == 200


def test_links_are_not_interchangeable(auth, client, db):
    invite(auth, "nova@test.local")
    invited = read_email(db, "nova@test.local").split("/convite#")[1].split()[0]
    assert reset(client, invited).status_code == 410
    forgot(client)
    body = {"token": reset_token(db), "name": "Invasor", "password": NEW}
    assert client.post("/auth/activate", json=body).status_code == 410


def test_asking_in_series_sends_a_few_messages(client, db):
    for _ in range(3):
        forgot(client)
        read_email(db, EMAIL)
    assert forgot(client).status_code == 200
    assert not queued(db)


def test_change_keeps_this_device_and_closes_the_others(auth, other_device, db):
    assert change(auth, "errada").status_code == 422
    assert change(auth, password=PASSWORD).status_code == 422
    assert change(auth, password="curta").status_code == 422
    assert change(auth).status_code == 200
    assert auth.get("/auth/me").status_code == 200
    assert other_device.get("/auth/me").status_code == 401
    assert login(other_device, EMAIL, NEW).status_code == 200
    assert queued(db) == ["password_changed"]
    with db() as session:
        logged = session.scalars(select(m.AuditLog.action)).all()
    assert "auth.password_changed" in logged


def test_change_needs_a_session_and_limits_guesses(client, auth, db):
    for _ in range(5):
        assert change(auth, "errada").status_code == 422
    assert change(auth).status_code == 429
    auth.post("/auth/logout")
    assert change(client).status_code == 401


def test_every_clinic_of_the_person_records_the_change(auth, client, db):
    invite(auth)
    with db() as session:
        for member in session.scalars(select(m.ClinicMember)):
            member.invite_pending = False
        session.commit()
    login(client, "user2@test.local")
    # Vale antes mesmo de escolher a clínica: a senha é da pessoa.
    assert client.get("/auth/me").json()["clinic_id"] is None
    assert change(client).status_code == 200
    with db() as session:
        clinics = session.scalars(
            select(m.AuditLog.clinic_id).where(
                m.AuditLog.action == "auth.password_changed"
            )
        ).all()
    assert sorted(clinics) == ["clinic-1", "clinic-2"]


def test_demo_password_stays(client, db):
    with db() as session:
        session.add(m.Clinic(id="demo", name="Demo", is_demo=True))
        session.flush()
        new_account(
            session,
            "demo",
            name="Demo",
            email="demo@test.local",
            password_hash=hasher.hash(PASSWORD),
        )
        session.commit()
    login(client, "demo@test.local")
    assert change(client).status_code == 403
