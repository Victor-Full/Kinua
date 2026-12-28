"""Fila de e-mails: o pedido entra na mesma transação da ação que o causou.

O texto é escrito só na hora do envio e nunca leva dado de paciente. Se o sistema
cair entre o envio e o registro, a mensagem sai de novo com o mesmo Message-ID.
"""

import logging
import smtplib
import ssl
import time
from datetime import timedelta
from email.message import EmailMessage
from email.utils import formatdate

from sqlalchemy import delete, select, update
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from . import models as m
from .account_links import new_link
from .core.config import settings
from .core.database import SessionLocal
from .core.log import event, failure
from .core.pulse import pulse

# Com espera dobrando a cada falha, até 6 horas: a última tentativa sai cerca de um dia depois.
MAX_ATTEMPTS = 12
KEEP_FAILED = timedelta(days=30)
# Quanto uma mensagem fica com quem a está enviando.
RESERVED = timedelta(minutes=5)


def queue_email(
    db: Session, kind: str, user_id: str, member_id: str | None = None
) -> None:
    """Uma mensagem de cada tipo por vez: pedir de novo não acumula."""
    same_member = (
        m.Email.member_id == member_id if member_id else m.Email.member_id.is_(None)
    )
    db.execute(
        delete(m.Email).where(
            m.Email.kind == kind, m.Email.user_id == user_id, same_member
        )
    )
    db.add(m.Email(kind=kind, user_id=user_id, member_id=member_id))


def _clinic_invite(db: Session, user: m.User, email: m.Email):
    member, clinic = db.execute(
        select(m.ClinicMember, m.Clinic)
        .join(m.Clinic, m.Clinic.id == m.ClinicMember.clinic_id)
        .where(m.ClinicMember.id == email.member_id)
    ).one()
    if not member.invite_pending:
        return None  # já respondeu
    subject = "Convite para uma clínica no KINUA"
    if not user.password_hash:
        # Sem o nome da pessoa: quem o digitou foi outra, e o texto seria dela.
        return subject, (
            "Olá.\n\n"
            f"A clínica {clinic.name} convidou você para a equipe dela no KINUA.\n\n"
            "Crie a sua senha para entrar:\n"
            f"{new_link(db, 'invite', user.id, member.id)}\n\n"
            "O link vale por 3 dias e só funciona uma vez. Se ele vencer, peça outro"
            " à clínica.\n\n"
            "Se você não conhece essa clínica, ignore esta mensagem.\n"
        )
    return subject, (
        f"Olá, {user.name}.\n\n"
        f"A clínica {clinic.name} convidou você para a equipe dela no KINUA.\n\n"
        "Entre com o e-mail e a senha que você já usa para aceitar ou recusar:\n"
        f"{settings().public_url}\n\n"
        "Se você não conhece essa clínica, recuse o convite.\n"
    )


def _password_reset(db: Session, user: m.User, _email: m.Email):
    return "Crie uma senha nova no KINUA", (
        f"Olá, {user.name}.\n\n"
        "Recebemos um pedido para trocar a sua senha do KINUA. Crie a nova aqui:\n"
        f"{new_link(db, 'password_reset', user.id)}\n\n"
        "O link vale por 30 minutos e só funciona uma vez.\n\n"
        "Se não foi você, ignore esta mensagem: a sua senha continua a mesma.\n"
    )


def _password_changed(_db: Session, user: m.User, _email: m.Email):
    return "A sua senha do KINUA foi trocada", (
        f"Olá, {user.name}.\n\n"
        "A sua senha do KINUA acabou de ser trocada, e as sessões abertas em outros"
        " aparelhos foram encerradas.\n\n"
        "Se não foi você, crie uma senha nova agora e avise o administrador da"
        " clínica:\n"
        f"{settings().public_url}/senha\n"
    )


def _two_factor_enabled(_db: Session, user: m.User, _email: m.Email):
    return "Verificação em duas etapas ligada no KINUA", (
        f"Olá, {user.name}.\n\n"
        "A verificação em duas etapas da sua conta foi ligada em um celular.\n\n"
        "Se não foi você, crie uma senha nova agora e peça ajuda ao suporte do"
        " KINUA:\n"
        f"{settings().public_url}/senha\n"
    )


def _two_factor_released(db: Session, user: m.User, _email: m.Email):
    return "Recomece o acesso à sua conta do KINUA", (
        f"Olá, {user.name}.\n\n"
        "O suporte desligou a verificação em duas etapas da sua conta. A senha antiga"
        " deixou de valer. Crie a nova aqui:\n"
        f"{new_link(db, 'password_reset', user.id)}\n\n"
        "O link vale por 30 minutos. Se ele vencer, use Esqueci minha senha na tela"
        " de entrada. Ao entrar, você liga a verificação no celular novo.\n\n"
        "Se você não pediu isso, avise o suporte do KINUA.\n"
    )


def _recovery_code_used(_db: Session, user: m.User, _email: m.Email):
    return "Um código de reserva do KINUA foi usado", (
        f"Olá, {user.name}.\n\n"
        "Um dos seus códigos de reserva acabou de ser usado no KINUA.\n\n"
        "Se não foi você, crie uma senha nova agora e peça ajuda ao suporte do"
        " KINUA:\n"
        f"{settings().public_url}/senha\n"
    )


# Cada tipo devolve assunto e texto, ou nada quando a mensagem perdeu o sentido.
MESSAGES = {
    "clinic_invite": _clinic_invite,
    "password_reset": _password_reset,
    "password_changed": _password_changed,
    "two_factor_enabled": _two_factor_enabled,
    "two_factor_released": _two_factor_released,
    "recovery_code_used": _recovery_code_used,
}


def compose(db: Session, email: m.Email) -> EmailMessage | None:
    user = db.get_one(m.User, email.user_id)
    written = MESSAGES[email.kind](db, user, email)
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
    # Pedir de novo troca a linha da fila: o que vem depois só mexe nesta.
    this_one = m.Email.id == email.id
    attempts = email.attempts + 1
    try:
        message = compose(db, email)
        # O link precisa valer antes de a mensagem sair. Enquanto ela sai, a
        # reserva impede outra cópia do processador de mandar a mesma.
        email.next_attempt_at = m.now() + RESERVED
        db.commit()
        if message:
            deliver(message)
        db.execute(delete(m.Email).where(this_one))
    except SQLAlchemyError:
        raise
    except Exception as error:
        refused = isinstance(error, smtplib.SMTPRecipientsRefused) and all(
            code >= 500 for code, _ in error.recipients.values()
        )
        given_up = refused or attempts >= MAX_ATTEMPTS
        wait = timedelta(minutes=min(2**attempts, 360))
        db.execute(
            update(m.Email)
            .where(this_one)
            .values(
                attempts=attempts,
                next_attempt_at=None if given_up else m.now() + wait,
            )
        )
        failure(
            "email_not_sent",
            error,
            logging.ERROR if given_up else logging.WARNING,
            email=email.id,
            kind=email.kind,
            attempts=attempts,
            smtp_code=getattr(error, "smtp_code", None),
            given_up=given_up,
        )
    db.commit()
    return True


def send_forever() -> None:
    """Roda à parte da fila de vídeos: um vídeo longo não atrasa o e-mail."""
    if not settings().smtp_host:
        event("email_disabled", logging.WARNING, reason="SMTP_HOST vazio")
        return
    while True:
        try:
            pulse("emails")
            with SessionLocal() as db:
                sent = send_next(db)
        except Exception as error:
            # Uma mensagem com defeito não pode parar o envio das outras.
            failure("email_queue_unavailable", error, logging.WARNING)
            sent = False
        if not sent:
            time.sleep(5)
