import base64
import smtplib
from datetime import timedelta

import pytest
from pydantic import ValidationError
from sqlalchemy import select

from app import emails, jobs
from app import models as m
from app.core.config import Settings, settings
from app.core.security import digest
from tests.test_clinic_members import invite


@pytest.fixture
def outbox(monkeypatch):
    sent = []
    monkeypatch.setattr(emails, "deliver", sent.append)
    return sent


def waiting(db):
    with db() as session:
        return session.scalars(select(m.Email)).all()


def send(db):
    # Com a conta do sistema em uso, que não é dona das tabelas.
    with db.app_sessions() as session:
        return emails.send_next(session)


def test_invite_is_sent_once_to_who_already_has_an_account(auth, db, outbox):
    assert invite(auth).status_code == 201
    assert send(db) and not send(db)
    (message,) = outbox
    text = message.get_content()
    assert message["To"] == "user2@test.local"
    assert "Clinic 1" in text and "Professional 2" in text
    # O endereço vem da configuração, nunca do pedido.
    assert "http://localhost:3000\n" in text
    assert "Nome digitado" not in text and "/convite" not in text
    assert not waiting(db)


def test_refused_request_queues_nothing(auth, db):
    assert invite(auth, role="platform_admin").status_code == 403
    assert not waiting(db)


def test_answered_invite_is_not_announced(auth, db, outbox):
    invite(auth)
    with db() as session:
        session.scalar(
            select(m.ClinicMember).where(m.ClinicMember.invite_pending)
        ).invite_pending = False
        session.commit()
    assert send(db)
    assert not outbox and not waiting(db)


@pytest.mark.parametrize(
    "error", [smtplib.SMTPServerDisconnected("caiu"), TimeoutError(), KeyError()]
)
def test_failure_waits_and_tries_again(auth, db, monkeypatch, logged, error):
    def broken(_message):
        raise error

    monkeypatch.setattr(emails, "deliver", broken)
    invite(auth)
    assert send(db) and not send(db)
    (email,) = waiting(db)
    assert email.attempts == 1 and email.next_attempt_at
    # O registro do servidor não mostra de quem é a mensagem.
    (line,) = logged()
    assert line["event"] == "email_not_sent" and line["error"] == type(error).__name__
    assert "user2" not in str(line)

    sent = []
    monkeypatch.setattr(emails, "deliver", sent.append)
    with db() as session:
        session.get(m.Email, email.id).next_attempt_at = m.now()
        session.commit()
    assert send(db)
    # O mesmo identificador, para o programa de e-mail reconhecer a repetição.
    assert email.id in sent[0]["Message-ID"]


@pytest.mark.parametrize("code,attempts", [(550, 0), (451, emails.MAX_ATTEMPTS - 1)])
def test_gives_up_and_the_leftover_is_erased(auth, db, monkeypatch, code, attempts):
    def refused(message):
        raise smtplib.SMTPRecipientsRefused({message["To"]: (code, b"nao")})

    monkeypatch.setattr(emails, "deliver", refused)
    invite(auth)
    with db() as session:
        session.scalar(select(m.Email)).attempts = attempts
        session.commit()
    assert send(db)
    (email,) = waiting(db)
    assert email.next_attempt_at is None

    monkeypatch.setattr(jobs, "SessionLocal", db.app_sessions)
    jobs.clean_up()
    assert waiting(db)
    with db() as session:
        found = session.get(m.Email, email.id)
        found.created_at -= emails.KEEP_FAILED + timedelta(days=1)
        session.commit()
    jobs.clean_up()
    assert not waiting(db)


class Server:
    """Anota a conversa com o servidor de e-mail."""

    def __init__(self, *_args, **_options):
        Server.calls = []

    def __enter__(self):
        return self

    def __exit__(self, *_):
        pass

    def __getattr__(self, name):
        return lambda *_a, **_k: Server.calls.append(name)


@pytest.mark.parametrize(
    "security,user,expected",
    [
        ("starttls", "conta", ["starttls", "login", "send_message"]),
        ("tls", "conta", ["login", "send_message"]),
        ("none", None, ["send_message"]),
    ],
)
def test_connection_is_encrypted_before_the_password(
    monkeypatch, security, user, expected
):
    monkeypatch.setattr(smtplib, "SMTP", Server)
    monkeypatch.setattr(smtplib, "SMTP_SSL", Server)
    monkeypatch.setattr(settings(), "smtp_host", "correio")
    monkeypatch.setattr(settings(), "smtp_user", user)
    monkeypatch.setattr(settings(), "smtp_security", security)
    emails.deliver(None)
    assert Server.calls == expected


def test_without_a_server_nothing_is_sent(monkeypatch, logged):
    monkeypatch.setattr(settings(), "smtp_host", None)
    emails.send_forever()
    assert [line["event"] for line in logged()] == ["email_disabled"]


SECRETS_KEY = base64.b64encode(bytes(range(32))).decode()


@pytest.mark.parametrize(
    "wrong",
    [
        {"smtp_security": "none"},
        {"mail_from": "sem endereço"},
        {"secrets_key": ""},
        {"secrets_key": "Y3VydGE="},
        {"secrets_key": "não é base64"},
        {"require_two_factor": False},
    ],
)
def test_production_refuses_unsafe_settings(wrong):
    production = {
        "environment": "production",
        "secure_cookies": True,
        "allowed_origins": "https://kinua.example",
        "database_url": "postgresql://banco/kinua",
        "smtp_host": "smtp.example",
        "secrets_key": SECRETS_KEY,
        "require_two_factor": True,
    }
    assert Settings(**production).public_url == "https://kinua.example"
    with pytest.raises(ValidationError):
        Settings(**production | wrong)


def test_link_works_as_soon_as_the_message_leaves(db, monkeypatch):
    with db() as session:
        emails.queue_email(session, "password_reset", "user-2")
        session.commit()
    seen = []

    def deliver(message):
        with db() as other:  # Outra conexão, como a de quem abre o e-mail na hora.
            token = message.get_content().split("#")[1].split()[0]
            link = other.scalar(select(m.AccountLink))
            seen.append(link and link.token_hash == digest(token))
            # Pediu de novo no mesmo instante: a mensagem nova continua na fila.
            emails.queue_email(other, "password_reset", "user-2")
            other.commit()

    monkeypatch.setattr(emails, "deliver", deliver)
    assert send(db)
    assert seen == [True] and len(waiting(db)) == 1
