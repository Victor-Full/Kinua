import hashlib
import secrets
from dataclasses import dataclass
from datetime import datetime, timezone

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session as DBSession

from ..accounts import Actor
from ..models import Clinic, ClinicMember, Session, User
from .access import enforce_access
from .database import get_db
from .isolation import use_clinic, use_platform

hasher = PasswordHasher()

DUMMY_HASH = hasher.hash(secrets.token_urlsafe(32))


def digest(value: str) -> str:

    return hashlib.sha256(value.encode()).hexdigest()


def verify_password(encoded: str | None, password: str) -> bool:
    """Sem senha guardada, recusa no mesmo tempo que levaria para conferir."""
    try:
        return hasher.verify(encoded or DUMMY_HASH, password)

    except (VerificationError, InvalidHashError):
        return False


def utc(value: datetime) -> datetime:

    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


@dataclass(frozen=True)
class SignedIn:
    """Sessão válida. `member` fica vazio enquanto a clínica não foi escolhida."""

    session: Session
    user: User
    member: ClinicMember | None
    clinic: Clinic | None


def _load(db: DBSession, token: str) -> SignedIn | None:
    found = db.execute(
        select(Session, User, ClinicMember, Clinic)
        .join(User, User.id == Session.user_id)
        .outerjoin(
            ClinicMember,
            (ClinicMember.id == Session.member_id) & (ClinicMember.user_id == User.id),
        )
        .outerjoin(Clinic, Clinic.id == ClinicMember.clinic_id)
        .where(Session.token_hash == digest(token))
        .execution_options(populate_existing=True)
    ).first()
    return SignedIn(*found) if found else None


def signed_in(
    request: Request, db: DBSession = Depends(get_db, scope="function")
) -> SignedIn:
    token = request.cookies.get("biometria_session", "")
    current = _load(db, token) if token else None
    if not current or utc(current.session.expires_at) <= datetime.now(timezone.utc):
        raise HTTPException(401, "Sessão expirada. Entre novamente.")
    if current.clinic and current.clinic.is_demo:
        # Coordinate all demo requests with reset; recheck session after the lock.
        db.scalar(
            select(Clinic).where(Clinic.id == current.clinic.id).with_for_update()
        )
        current = _load(db, token)
        if not current:
            raise HTTPException(401, "Sessão da demonstração encerrada.")
    if current.member:
        enforce_access(current.member, current.clinic)
        platform = current.member.role == "platform_admin"
        (use_platform if platform else use_clinic)(db, current.clinic.id)
    return current


def current_user(request: Request, current: SignedIn = Depends(signed_in)) -> Actor:
    if not current.member:
        raise HTTPException(409, "Escolha a clínica antes de continuar.")
    actor = Actor(current.user, current.member, current.clinic)
    if actor.role == "platform_admin" and not (
        request.url.path.startswith("/platform/")
        or request.url.path.startswith("/auth/")
    ):
        raise HTTPException(403, "Administração global não concede acesso clínico.")
    return actor


def platform_admin(user: Actor = Depends(current_user)) -> Actor:

    if user.role != "platform_admin":
        raise HTTPException(403, "Acesso restrito à administração da plataforma.")

    return user


def admin(user: Actor = Depends(current_user)) -> Actor:

    if user.role != "admin":
        raise HTTPException(403, "Acesso restrito ao administrador.")

    return user
