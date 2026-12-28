"""Verificação em duas etapas de uma pessoa: ligar, conferir e liberar."""

import base64
import secrets

from fastapi import HTTPException
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from . import models as m
from .account_links import discard_links
from .core import totp
from .core.attempts import count_attempt, forget_attempts
from .core.secrets_box import keyed_digest, seal, unseal
from .core.security import digest, hasher
from .emails import queue_email

RECOVERY_CODES = 10
WRONG_CODES = 5


def start(user: m.User) -> dict:
    """Segredo novo, à espera da confirmação. O que estiver em uso continua valendo."""
    secret = totp.new_secret()
    user.totp_pending = seal(secret, user.id)
    uri = totp.setup_uri(secret, user.email)
    return {"secret": secret, "uri": uri, "qr": totp.qr_path(uri)}


def confirm(db: Session, user: m.User, code: str) -> list[str]:
    """O primeiro código certo liga a verificação e devolve os códigos de reserva."""
    if not user.totp_pending:
        raise HTTPException(409, "Comece de novo: leia o QR code outra vez.")
    count_wrong_code(db, user.id)
    db.refresh(user, with_for_update=True)
    step = user.totp_pending and totp.matching_step(
        unseal(user.totp_pending, user.id), _clean(code), None
    )
    if not step:
        raise HTTPException(422, "Código errado. Confira a hora do celular.")
    user.totp_secret, user.totp_pending = user.totp_pending, None
    user.totp_last_step = step
    queue_email(db, "two_factor_enabled", user.id)
    return new_recovery_codes(db, user.id)


def check(db: Session, user: m.User, code: str) -> None:
    """Aceita o código do aplicativo ou um de reserva. Cada um vale uma vez."""
    count_wrong_code(db, user.id)
    db.refresh(user, with_for_update=True)
    code = _clean(code)
    if user.totp_secret and (
        step := totp.matching_step(
            unseal(user.totp_secret, user.id), code, user.totp_last_step
        )
    ):
        user.totp_last_step = step
        return
    used = db.execute(
        delete(m.RecoveryCode).where(
            m.RecoveryCode.user_id == user.id,
            m.RecoveryCode.code_hash == keyed_digest(code),
        )
    ).rowcount
    if not used:
        raise HTTPException(
            422, "Código errado ou já usado. Espere o próximo e tente de novo."
        )
    queue_email(db, "recovery_code_used", user.id)


def count_wrong_code(db: Session, user_id: str) -> None:
    # Conta antes de conferir: pedidos simultâneos não passam do limite.
    if count_attempt(db, _attempts(user_id)) > WRONG_CODES:
        raise HTTPException(429, "Muitas tentativas. Aguarde 15 minutos.")


def forget_wrong_codes(db: Session, user_id: str) -> None:
    forget_attempts(db, _attempts(user_id))


def new_recovery_codes(db: Session, user_id: str) -> list[str]:
    """Troca todos. Só esta resposta mostra os códigos: o banco guarda o hash."""
    db.execute(delete(m.RecoveryCode).where(m.RecoveryCode.user_id == user_id))
    codes = [
        base64.b32encode(secrets.token_bytes(10)).decode().lower()[:12]
        for _ in range(RECOVERY_CODES)
    ]
    db.add_all(
        m.RecoveryCode(user_id=user_id, code_hash=keyed_digest(code)) for code in codes
    )
    return ["-".join((code[:4], code[4:8], code[8:])) for code in codes]


def recovery_codes_left(db: Session, user_id: str) -> int:
    return db.scalar(
        select(func.count())
        .select_from(m.RecoveryCode)
        .where(m.RecoveryCode.user_id == user_id)
    )


def release(db: Session, user: m.User) -> None:
    """Celular e códigos perdidos: a pessoa recomeça pelo próprio e-mail.

    A senha atual também deixa de valer. Senão, quem a tivesse roubado ligaria a
    verificação no celular dele antes da dona da conta.
    """
    user.totp_secret = user.totp_pending = user.totp_last_step = None
    user.password_hash = hasher.hash(secrets.token_urlsafe(32))
    for table in (m.RecoveryCode, m.Session):
        db.execute(delete(table).where(table.user_id == user.id))
    discard_links(db, user.id)
    queue_email(db, "two_factor_released", user.id)


def _clean(code: str) -> str:
    return code.replace(" ", "").replace("-", "").lower()


def _attempts(user_id: str) -> str:
    return digest("code:" + user_id)
