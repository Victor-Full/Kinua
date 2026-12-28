"""O que a pessoa convidada faz: abrir o e-mail e criar a senha."""

import re

from fastapi.testclient import TestClient
from sqlalchemy import select

from app import emails
from app import models as m
from app.main import app

PASSWORD = "Test-password-123"


def read_email(db, email: str) -> str:
    """Tira da fila a mensagem desta pessoa e devolve o texto."""
    with db.app_sessions() as session:
        queued = session.scalar(
            select(m.Email)
            .join(m.ClinicMember, m.ClinicMember.id == m.Email.member_id)
            .join(m.User, m.User.id == m.ClinicMember.user_id)
            .where(m.User.email == email)
        )
        text = emails.compose(session, queued).get_content()
        session.delete(queued)
        session.commit()
    return text


def invite_token(db, email: str) -> str:
    return re.search(r"/convite#(\S+)", read_email(db, email))[1]


def accept(db, email: str, password=PASSWORD, name="Pessoa Convidada") -> None:
    token = invite_token(db, email)
    with TestClient(app, headers={"X-Requested-With": "Biometria"}) as guest:
        answer = guest.post(
            "/auth/activate",
            json={"token": token, "name": name, "password": password},
        )
    assert answer.status_code == 200, answer.text
