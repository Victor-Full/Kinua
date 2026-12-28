"""Fila de e-mails: o pedido entra na mesma transação da ação que o causou.

O texto é escrito só na hora do envio e nunca leva dado de paciente. Se o sistema
cair entre o envio e o registro, a mensagem sai de novo com o mesmo Message-ID.
"""

import secrets
import smtplib
import ssl
import time
from datetime import timedelta
from email.message import EmailMessage
from email.utils import formatdate

from sqlalchemy import delete, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from . import models as m
from .core.config import settings
from .core.database import SessionLocal
from .core.security import digest

# Com espera dobrando a cada falha, até 6 horas: a última tentativa sai cerca de um dia depois.
MAX_ATTEMPTS = 12
KEEP_FAILED = timedelta(days=30)
INVITE_LASTS = timedelta(hours=72)


def queue_email(db: Session, kind: str, member: m.ClinicMember) -> None:
    db.add(m.Email(kind=kind, member_id=member.id))


def _invite_link(db: Session, user: m.User, member: m.ClinicMember) -> str:
    """O link nasce no envio: não fica guardado, e o prazo conta da chegada."""
    db.execute(delete(m.AccountLink).where(m.AccountLink.member_id == member.id))
    token = secrets.token_urlsafe(32)
    db.add(
        m.AccountLink(
            token_hash=digest(token),
            kind="invite",
            user_id=user.id,
            member_id=member.id,
            expires_at=m.now() + INVITE_LASTS,
        )
    )
    # Depois do `#`, o navegador não manda o código ao servidor nem aos registros.
    return f"{settings().public_url}/convite#{token}"


def _clinic_invite(db: Session, user: m.User, member: m.ClinicMember, clinic: m.Clinic):
    if not member.invite_pending:
        return None  # já respondeu
    if not user.password_hash:
        # Sem o nome da pessoa: quem o digitou foi outra, e o texto seria dela.
        return (
            "Convite para uma clínica no KINUA",
            "Olá.\n\n"
            f"A clínica {clinic.name} convidou você para a equipe dela no KINUA.\n\n"
            "Crie a sua senha para entrar:\n"
            f"{_invite_link(db, user, member)}\n\n"
            "O link vale por 3 dias e só funciona uma vez. Se ele vencer, peça outro"
            " à clínica.\n\n"
            "Se você não conhece essa clínica, ignore esta mensagem.\n",
        )
    return (
        "Convite para uma clínica no KINUA",
        f"Olá, {user.name}.\n\n"
        f"A clínica {clinic.name} convidou você para a equipe dela no KINUA.\n\n"
        "Entre com o e-mail e a senha que você já usa para aceitar ou recusar:\n"
        f"{settings().public_url}\n\n"
        "Se você não conhece essa clínica, recuse o convite.\n",
    )


# Cada tipo devolve assunto e texto, ou nada quando a mensagem perdeu o sentido.
MESSAGES = {"clinic_invite": _clinic_invite}


def compose(db: Session, email: m.Email) -> EmailMessage | None:
    user, member, clinic = db.execute(
        select(m.User, m.ClinicMember, m.Clinic)
        .join(m.ClinicMember, m.ClinicMember.user_id == m.User.id)
        .join(m.Clinic, m.Clinic.id == m.ClinicMember.clinic_id)
        .where(m.ClinicMember.id == email.member_id)
    ).one()
    written = MESSAGES[email.kind](db, user, member, clinic)
    if not written:
        return None
    message = EmailMessage()
    message["Subject"], text = written
    message["From"] = settings().mail_from
    message["To"] = user.email
    message["Date"] = formatdate()
    message["Message-ID"] = f"<{email.id}@{settings().mail_domain}>"
    # Resposta automática de férias não volta para o KINUA.
    message["Auto-Submitted"] = "auto-generated"
    message.set_content(text)
    return message


def deliver(message: EmailMessage) -> None:
    config = settings()
    context = ssl.create_default_context()
    if config.smtp_security == "tls":
        server = smtplib.SMTP_SSL(
            config.smtp_host, config.smtp_port, timeout=15, context=context
        )
    else:
        server = smtplib.SMTP(config.smtp_host, config.smtp_port, timeout=15)
    with server:
        if config.smtp_security == "starttls":
            server.starttls(context=context)
        if config.smtp_user:
            server.login(config.smtp_user, config.smtp_password or "")
        server.send_message(message)


def send_next(db: Session) -> bool:
    """Envia a próxima mensagem da fila. Devolve falso quando não há nenhuma."""
    email = db.scalar(
        select(m.Email)
        .where(m.Email.next_attempt_at <= m.now())
        .order_by(m.Email.next_attempt_at)
        .limit(1)
        # Duas cópias do processador não pegam a mesma mensagem.
        .with_for_update(skip_locked=True)
    )
    if not email:
        return False
    try:
        if message := compose(db, email):
            deliver(message)
        db.delete(email)
    except (OSError, smtplib.SMTPException, ValueError) as error:
        email.attempts += 1
        refused = isinstance(error, smtplib.SMTPRecipientsRefused) and all(
            code >= 500 for code, _ in error.recipients.values()
        )
        given_up = refused or email.attempts >= MAX_ATTEMPTS
        wait = timedelta(minutes=min(2**email.attempts, 360))
        email.next_attempt_at = None if given_up else m.now() + wait
        # Sem o endereço da pessoa: o registro só diz qual mensagem e por quê.
        print(
            f"E-mail {email.id} ({email.kind}) não saiu: {type(error).__name__}."
            + (" Desistiu." if given_up else ""),
            flush=True,
        )
    db.commit()
    return True


def send_forever() -> None:
    """Roda à parte da fila de vídeos: um vídeo longo não atrasa o e-mail."""
    if not settings().smtp_host:
        print("SMTP_HOST vazio: os e-mails ficam na fila, sem envio.", flush=True)
        return
    while True:
        try:
            with SessionLocal() as db:
                sent = send_next(db)
        except SQLAlchemyError:
            print("Banco indisponível para a fila de e-mails.", flush=True)
            sent = False
        if not sent:
            time.sleep(5)
