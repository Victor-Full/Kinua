"""Abre a sessão e entrega o cookie. O banco só conhece o hash do código."""

import secrets
from datetime import timedelta

from fastapi import Response
from sqlalchemy.orm import Session

from .. import models as m
from .config import settings
from .security import COOKIE, SignedIn, digest, second_step

# Tempo para digitar o código ou ligar a verificação depois da senha.
HALF_OPEN = timedelta(minutes=15)


def open_session(
    db: Session,
    response: Response,
    user_id: str,
    member_id: str | None,
    *,
    verified: bool = False,
) -> SignedIn:
    """`verified`: passou pela segunda etapa. Sem isso, o prazo é curto se ela faltar."""
    token = secrets.token_urlsafe(48)
    session = m.Session(
        token_hash=digest(token),
        user_id=user_id,
        member_id=member_id,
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
        COOKIE,
        token,
        httponly=True,
        secure=settings().secure_cookies,
        samesite="strict",
        max_age=int(lasts.total_seconds()),
        path="/",
    )
    return current
