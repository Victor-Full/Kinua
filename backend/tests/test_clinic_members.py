"""Uma pessoa, um login, várias clínicas."""

import pytest
from sqlalchemy import select

from app import models as m
from app.accounts import new_account

PASSWORD = "Test-password-123"


def login(client, email, password=PASSWORD):
    return client.post("/auth/login", json={"email": email, "password": password})


def invite(client, email="user2@test.local", **extra):
    return client.post(
        "/admin/users",
        json={
            "name": "Nome digitado",
            "email": email,
            "password": "Outra-senha-12345",
            **extra,
        },
    )


@pytest.fixture
def invited(auth, client):
    """user-2, da clínica 2, convidado para a clínica 1."""
    response = invite(auth)
    assert response.status_code == 201
    auth.post("/auth/logout")
    return response.json()


def choose(client, clinic):
    return client.post("/auth/clinic", json={"clinic_id": clinic})


def answer(client, accept, clinic="clinic-1"):
    return client.post("/auth/invite", json={"clinic_id": clinic, "accept": accept})


def test_invite_reveals_nothing_and_keeps_the_password(invited, client):
    assert invited["name"] == "user2@test.local"
    assert invited["last_login_at"] is None
    assert invited["access"]["code"] == "invite_pending"
    assert login(client, "user2@test.local", "Outra-senha-12345").status_code == 401
    assert login(client, "user2@test.local").status_code == 200


def test_nothing_opens_before_choosing(invited, client):
    login(client, "user2@test.local")
    me = client.get("/auth/me").json()
    assert me["clinic_id"] is None and me["role"] is None
    assert [(c["id"], c["invite"]) for c in me["clinics"]] == [
        ("clinic-1", True),
        ("clinic-2", False),
    ]
    assert client.get("/dashboard").status_code == 409
    assert client.post("/patients/search", json={}).status_code == 409
    assert choose(client, "clinic-1").status_code == 404


def test_accept_and_work_in_each_clinic_separately(invited, client, db):
    login(client, "user2@test.local")
    assert answer(client, True).status_code == 200
    assert answer(client, True).status_code == 404
    patient = {"name": "Da clínica 1", "birth_date": "1990-01-01"}
    assert choose(client, "clinic-1").status_code == 200
    identifier = client.post("/patients", json=patient).json()["id"]
    assert choose(client, "clinic-2").status_code == 200
    assert client.get(f"/patients/{identifier}").status_code == 404
    assert client.post("/patients/search", json={}).json()["total"] == 0
    with db() as session:
        assert session.get(m.Patient, identifier).clinic_id == "clinic-1"
        entries = session.execute(
            select(m.AuditLog.clinic_id, m.AuditLog.action).where(
                m.AuditLog.actor_id == "user-2"
            )
        ).all()
    assert ("clinic-1", "clinic.invite_accepted") in entries
    assert ("clinic-2", "auth.login") in entries


def test_refuse_leaves_no_link(invited, client):
    login(client, "user2@test.local")
    assert answer(client, False).status_code == 200
    client.post("/auth/logout")
    login(client, "user2@test.local")
    assert client.get("/auth/me").json()["clinic_id"] == "clinic-2"


def test_suspension_only_closes_that_clinic(invited, client, db):
    login(client, "user2@test.local")
    answer(client, True)
    choose(client, "clinic-1")
    from fastapi.testclient import TestClient

    from app.main import app

    headers = {"X-Requested-With": "Biometria"}
    with TestClient(app, headers=headers) as manager:
        login(manager, "user1@test.local")
        found = manager.get("/admin/users", params={"q": "user2"}).json()
        assert [u["name"] for u in found] == ["Professional 2"]
        path = "/admin/users/" + found[0]["id"]
        assert manager.patch(path, json={"is_active": False}).status_code == 200
        # O vínculo com a outra clínica não é visível nem alterável daqui.
        assert manager.patch("/admin/users/user-2", json={}).status_code == 404
    assert client.get("/dashboard").status_code == 401
    login(client, "user2@test.local")
    assert client.get("/auth/me").json()["clinic_id"] == "clinic-2"
    assert client.get("/dashboard").status_code == 200


def test_invite_cannot_be_repeated_or_cross_the_demo(auth, db):
    with db() as session:
        session.add(m.Clinic(id="demo", name="Demo", is_demo=True))
        session.flush()
        new_account(
            session, "demo", name="Demo", email="demo@test.local", password_hash="x"
        )
        session.commit()
    assert invite(auth).status_code == 201
    assert invite(auth).status_code == 409
    assert invite(auth, "user1@test.local").status_code == 409
    assert invite(auth, "demo@test.local").status_code == 409


def test_invite_counts_in_the_plan_limit(auth, db):
    with db() as session:
        session.get(m.Clinic, "clinic-1").max_users = 1
        session.commit()
    assert invite(auth).status_code == 409


def test_choice_is_checked_against_the_person(auth):
    assert choose(auth, "clinic-2").status_code == 404
    assert answer(auth, True, "clinic-2").status_code == 404
    assert auth.get("/auth/me").json()["clinic_id"] == "clinic-1"
