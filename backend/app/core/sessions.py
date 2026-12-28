"""Abre a sessão, entrega o cookie e avisa quando ela vai acabar. O banco só conhece o hash do código."""

import secrets
from datetime import timedelta

from fastapi import Response
from sqlalchemy import and_
from sqlalchemy.orm import Session

from .. import models as m
from .config import settings
from .security import SignedIn, cookie_name, digest, second_step, session_end, utc

# Tempo para digitar o código ou ligar a verificação depois da senha.
HALF_OPEN = timedelta(minutes=15)


# Tempo para a pessoa ver o aviso e continuar.
WARNING = timedelta(minutes=5)


def cookie_rules() -> dict:
    return {
        "httponly": True,
        "secure": settings().secure_cookies,
        "samesite": "strict",
        "path": "/",
    }


def still_open():
    """Filtro das sessões que ainda valem. A mesma conta de `session_end`."""
    idle = timedelta(minutes=settings().session_idle_minutes)
    return and_(m.Session.expires_at > m.now(), m.Session.last_seen_at > m.now() - idle)


def close_session(response: Response) -> None:
    response.delete_cookie(cookie_name(), **cookie_rules())


def ending_soon(session: m.Session) -> dict | None:
    """O aviso antes de encerrar. Vazio enquanto falta mais de cinco minutos."""
    left = session_end(session) - m.now()
    if left > WARNING:
        return None
    return {
        "seconds_left": max(0, int(left.total_seconds())),
        # O limite total não se renova: a pessoa entra de novo.
        "renewable": utc(session.expires_at) - m.now() > WARNING,
    }


def open_session(
    db: Session,
    response: Response,
    user_id: str,
    member_id: str | None,
    device: str,
    *,
    verified: bool = False,
) -> SignedIn:
    """`verified`: passou pela segunda etapa. Sem isso, o prazo é curto se ela faltar."""
    token = secrets.token_urlsafe(48)
    session = m.Session(
        token_hash=digest(token),
        user_id=user_id,
        member_id=member_id,
        device=device,
        verified=verified,
    )
    current = SignedIn(
        session,
        db.get_one(m.User, user_id),
        member := db.get(m.ClinicMember, member_id) if member_id else None,
        db.get(m.Clinic, member.clinic_id) if member else None,
    )
    lasts = (
        HALF_OPEN if second_step(current) else timedelta(hours=settings().session_hours)
    )
    session.expires_at = m.now() + lasts
    db.add(session)
    response.set_cookie(
        cookie_name(),
        token,
        max_age=int(lasts.total_seconds()),
        **cookie_rules(),
    )
    return current
