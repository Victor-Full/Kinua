"""Links de uso único que chegam por e-mail: convite e senha esquecida.

O código só existe na mensagem. O banco guarda o hash dele, que não serve para entrar.
"""

import secrets
from datetime import timedelta

from fastapi import HTTPException
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from . import models as m
from .core.config import settings
from .core.security import digest

# Tela que abre o link e por quanto tempo ele vale.
KINDS = {
    "invite": ("/convite", timedelta(hours=72)),
    "password_reset": ("/senha", timedelta(minutes=30)),
}


def new_link(db: Session, kind: str, user_id: str, member_id: str | None = None) -> str:
    """Endereço completo do link. O anterior do mesmo tipo deixa de valer."""
    page, lasts = KINDS[kind]
    db.execute(
        delete(m.AccountLink).where(
            m.AccountLink.kind == kind,
            m.AccountLink.user_id == user_id,
            m.AccountLink.member_id == member_id
            if member_id
            else m.AccountLink.member_id.is_(None),
        )
    )
    token = secrets.token_urlsafe(32)
    db.add(
        m.AccountLink(
            token_hash=digest(token),
            kind=kind,
            user_id=user_id,
            member_id=member_id,
            expires_at=m.now() + lasts,
        )
    )
    # Depois do `#`, o navegador não manda o código ao servidor nem aos registros.
    return f"{settings().public_url}{page}#{token}"


def open_link(
    db: Session, kind: str, token: str, expired: str
) -> tuple[m.User, m.AccountLink]:
    """Dono do link, travado até o fim da transação. `expired` diz o que fazer."""
    found = db.execute(
        select(m.User, m.AccountLink)
        .join(m.AccountLink, m.AccountLink.user_id == m.User.id)
        .where(
            m.AccountLink.token_hash == digest(token),
            m.AccountLink.kind == kind,
            m.AccountLink.expires_at > m.now(),
        )
        .with_for_update()
        .execution_options(populate_existing=True)
    ).first()
    if not found:
        raise HTTPException(410, expired)
    return found


def discard_links(db: Session, user_id: str) -> None:
    db.execute(delete(m.AccountLink).where(m.AccountLink.user_id == user_id))
