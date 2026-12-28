"""Primeiro acesso: a pessoa convidada cria a própria senha pelo link do e-mail."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from . import models as m
from . import schemas as s
from .core.database import get_db
from .core.isolation import use_clinic
from .core.passwords import check_password
from .core.security import digest, hasher
from .repositories import record

router = APIRouter()


def invited(db: Session, token: str) -> tuple[m.User, m.ClinicMember, m.Clinic]:
    found = db.execute(
        select(m.User, m.ClinicMember, m.Clinic)
        .select_from(m.AccountLink)
        .join(m.User, m.User.id == m.AccountLink.user_id)
        .join(m.ClinicMember, m.ClinicMember.id == m.AccountLink.member_id)
        .join(m.Clinic, m.Clinic.id == m.ClinicMember.clinic_id)
        .where(
            m.AccountLink.token_hash == digest(token),
            m.AccountLink.kind == "invite",
            m.AccountLink.expires_at > m.now(),
        )
        .with_for_update(of=(m.User, m.ClinicMember))
        .execution_options(populate_existing=True)
    ).first()
    if not found or found[0].password_hash:
        raise HTTPException(
            410,
            "Este link não vale mais. Se você já criou a senha, entre com ela. "
            "Se não, peça um novo convite à clínica.",
        )
    return found


@router.post("/auth/activate/check")
def check_link(body: s.LinkToken, db: Session = Depends(get_db, scope="function")):
    """Só mostra de quem é o convite. O link continua valendo."""
    user, _member, clinic = invited(db, body.token)
    return {"clinic": clinic.name, "email": user.email, "name": user.name}


@router.post("/auth/activate")
def activate(body: s.Activation, db: Session = Depends(get_db, scope="function")):
    email = invited(db, body.token)[0].email
    db.rollback()  # libera o banco: conferir e embaralhar a senha demora
    check_password(body.password, email)
    password_hash = hasher.hash(body.password)
    user, member, clinic = invited(db, body.token)
    user.password_hash = password_hash
    user.name = body.name
    member.invite_pending = False
    # Convites de outras clínicas continuam: a pessoa responde depois de entrar.
    db.execute(delete(m.AccountLink).where(m.AccountLink.user_id == user.id))
    use_clinic(db, clinic.id)
    record(db, clinic.id, user.id, "auth.password_created", user.id)
    record(db, clinic.id, user.id, "clinic.invite_accepted", member.id)
    db.commit()
    return {"ok": True}
