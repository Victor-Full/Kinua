"""Convite por link: criar a senha, reenviar, cancelar e tentar burlar."""

from datetime import timedelta

import httpx
import pytest
from sqlalchemy import select

from app import api_admin, jobs
from app import models as m
from app.accounts import new_account
from app.core import passwords
from app.core.config import settings
from app.core.security import hasher
from tests.invites import PASSWORD, accept, invite_token, read_email
from tests.test_clinic_members import invite, login

NEW = "nova@test.local"


def activate(client, token, password=PASSWORD, name="Nova Pessoa"):
    return client.post(
        "/auth/activate", json={"token": token, "name": name, "password": password}
    )


def check(client, token):
    return client.post("/auth/activate/check", json={"token": token})


@pytest.fixture
def later(monkeypatch):
    """Adianta o relógio do sistema."""
    real = m.now

    def advance(**time):
        monkeypatch.setattr(m, "now", lambda: real() + timedelta(**time))

    return advance


@pytest.fixture
def member(auth):
    assert invite(auth, NEW).status_code == 201
    return auth.get("/admin/users", params={"q": NEW}).json()[0]


def test_answer_is_the_same_with_or_without_an_account(auth):
    new, known = invite(auth, NEW).json(), invite(auth, "user2@test.local").json()
    changes = ("id", "name", "email", "created_at", "updated_at")
    for body in (new, known):
        assert body["name"] == body["email"]
        for field in changes:
            body.pop(field)
    assert new == known


def test_person_creates_the_password_and_works(member, auth, client, db):
    text = read_email(db, NEW)
    # Quem convidou escolheu o nome: ele não vira texto de e-mail para terceiros.
    assert "Clinic 1" in text and "Nome digitado" not in text
    token = text.split("/convite#")[1].split()[0]
    with db() as session:
        (link,) = session.scalars(select(m.AccountLink))
        assert token not in (link.token_hash, link.user_id, link.member_id)
    assert login(client, NEW).status_code == 401
    assert check(client, token).json() == {
        "clinic": "Clinic 1",
        "email": NEW,
        "name": "Nome digitado",
    }
    answer = activate(client, token)
    assert answer.status_code == 200 and answer.json() == {"ok": True}
    assert "set-cookie" not in answer.headers
    # Uma vez só.
    assert check(client, token).status_code == 410
    assert activate(client, token, "Outra-senha-12345").status_code == 410
    assert login(client, NEW).json()["name"] == "Nova Pessoa"
    assert client.get("/dashboard").status_code == 200
    with db() as session:
        logged = set(
            session.scalars(
                select(m.AuditLog.action).where(m.AuditLog.actor_id == member["id"])
            )
        )
        assert not session.scalar(select(m.AccountLink))
    assert {"auth.password_created", "clinic.invite_accepted"} <= logged


@pytest.mark.parametrize("bad", ["", "x", "x" * 129])
def test_invented_link_is_refused(client, bad):
    assert check(client, bad).status_code in (410, 422)
    assert activate(client, bad).status_code in (410, 422)


def test_link_expires_and_is_erased(member, client, db, monkeypatch, later):
    token = invite_token(db, NEW)
    later(hours=73)
    assert check(client, token).status_code == 410
    assert activate(client, token).status_code == 410
    monkeypatch.setattr(jobs, "SessionLocal", db.app_sessions)
    jobs.clean_up()
    with db() as session:
        assert not session.scalar(select(m.AccountLink))


def test_resend_replaces_the_link_and_has_a_pause(member, auth, db, later):
    path = f"/admin/users/{member['id']}/invite"
    old = invite_token(db, NEW)
    assert auth.post(path).status_code == 429
    later(minutes=3)
    assert auth.post(path).status_code == 200
    new = invite_token(db, NEW)
    assert check(auth, old).status_code == 410
    assert check(auth, new).status_code == 200


def test_resend_does_not_pile_up_messages(member, auth, db, later):
    later(minutes=3)
    assert auth.post(f"/admin/users/{member['id']}/invite").status_code == 200
    with db() as session:
        assert len(session.scalars(select(m.Email)).all()) == 1


def test_cancel_kills_the_link_and_allows_a_new_invite(member, auth, client, db):
    token = invite_token(db, NEW)
    assert auth.post(f"/admin/users/{member['id']}/invite/cancel").status_code == 200
    assert activate(client, token).status_code == 410
    assert not auth.get("/admin/users", params={"q": NEW}).json()
    assert invite(auth, NEW).status_code == 201
    accept(db, NEW)
    assert login(client, NEW).status_code == 200


def test_only_pending_invites_of_the_own_clinic(auth, db):
    for member, expected in (("user-1", 409), ("user-2", 404), ("nada", 404)):
        for action in ("invite", "invite/cancel"):
            path = f"/admin/users/{member}/{action}"
            assert auth.post(path).status_code == expected
    auth.post("/auth/logout")
    login(auth, "user2@test.local")
    assert auth.post("/admin/users/user-1/invite").status_code == 403


def test_daily_limit(auth, monkeypatch, later):
    monkeypatch.setattr(api_admin, "INVITES_PER_DAY", 1)
    assert invite(auth, NEW).status_code == 201
    assert invite(auth, "mais@test.local").status_code == 429
    later(days=1, minutes=1)
    assert invite(auth, "mais@test.local").status_code == 201


def test_demo_sends_no_invites(client, db):
    with db() as session:
        session.add(m.Clinic(id="demo", name="Demo", is_demo=True))
        session.flush()
        new_account(
            session,
            "demo",
            name="Demo",
            email="demo@test.local",
            password_hash=hasher.hash(PASSWORD),
            role="admin",
        )
        session.commit()
    login(client, "demo@test.local")
    assert invite(client, NEW).status_code == 403


def test_two_clinics_invite_the_same_new_person(member, auth, client, db):
    with db() as session:
        session.get(m.ClinicMember, "user-2").role = "admin"
        session.commit()
    first = invite_token(db, NEW)
    auth.post("/auth/logout")
    login(client, "user2@test.local")
    assert invite(client, NEW).status_code == 201
    second = invite_token(db, NEW)
    assert activate(client, second).status_code == 200
    # O outro link não troca a senha recém-criada, mas o convite continua de pé.
    assert activate(client, first, "Outra-senha-12345").status_code == 410
    login(client, NEW)
    assert [
        (c["id"], c["invite"]) for c in client.get("/auth/me").json()["clinics"]
    ] == [
        ("clinic-1", True),
        ("clinic-2", False),
    ]


def test_pending_platform_admin_does_not_count_as_the_last_one(db, client):
    with db() as session:
        session.get(m.ClinicMember, "user-1").role = "platform_admin"
        session.commit()
    login(client, "user1@test.local")
    body = {"name": "Global", "email": NEW, "role": "platform_admin"}
    assert client.post("/platform/users", json=body).status_code == 201
    path = "/platform/users/user-1"
    assert client.patch(path, json={"is_active": False}).status_code == 409


@pytest.mark.parametrize("weak", ["Minha-NOVA-senha-1", "kinua-2027-segura", "curta"])
def test_guessable_password_is_refused(member, client, db, weak):
    token = invite_token(db, NEW)
    assert activate(client, token, weak).status_code == 422
    assert activate(client, token).status_code == 200


class Leaked:
    """A lista pública: responde pelo começo do resumo e recebe só isso."""

    def __init__(self, count=None):
        self.count = count
        self.asked = ""

    def get(self, url, **_options):
        self.asked = url
        if self.count is None:
            raise httpx.ConnectTimeout("fora do ar")
        import hashlib

        end = hashlib.sha1(PASSWORD.encode()).hexdigest().upper()[5:]
        text = f"{'0' * 35}:7\r\n{end}:{self.count}"
        return httpx.Response(200, text=text, request=httpx.Request("GET", url))


@pytest.mark.parametrize("count,expected", [(12, 422), (0, 200), (None, 200)])
def test_leaked_password(member, client, db, monkeypatch, count, expected):
    public_list = Leaked(count)
    monkeypatch.setattr(settings(), "check_leaked_passwords", True)
    monkeypatch.setattr(passwords.httpx, "get", public_list.get)
    token = invite_token(db, NEW)
    assert activate(client, token).status_code == expected
    assert len(public_list.asked.rsplit("/", 1)[1]) == 5
