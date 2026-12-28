"""A pessoa e a própria senha: criar pelo convite, recuperar e trocar."""

from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from . import models as m
from . import schemas as s
from .account_links import discard_links, open_link
from .accounts import memberships
from .core.attempts import count_attempt, forget_attempts
from .core.database import get_db
from .core.isolation import use_clinic
from .core.passwords import check_password
from .core.security import SignedIn, digest, hasher, signed_in, verify_password
from .emails import queue_email
from .repositories import record

router = APIRouter()

INVITE_EXPIRED = (
    "Este link não vale mais. Se você já criou a senha, entre com ela. "
    "Se não, peça um novo convite à clínica."
)
RESET_EXPIRED = "Este link não vale mais. Peça outro para criar a senha."
RESETS_PER_HOUR = 3
WRONG_PASSWORDS = 5


def audit_person(db: Session, user_id: str, action: str) -> None:
    """A senha vale em todas as clínicas da pessoa: cada uma vê a troca."""
    for member, clinic in memberships(db, user_id):
        if not member.invite_pending:
            use_clinic(db, clinic.id)
            record(db, clinic.id, user_id, action, user_id)
            db.flush()


def replace_password(
    db: Session, user: m.User, password_hash: str, action: str, keep: str | None = None
) -> None:
    """Grava a senha nova, fecha as sessões (menos `keep`) e avisa a pessoa."""
    user.password_hash = password_hash
    discard_links(db, user.id)
    db.execute(
        delete(m.Session).where(
            m.Session.user_id == user.id, m.Session.token_hash != (keep or "")
        )
    )
    queue_email(db, "password_changed", user.id)
    audit_person(db, user.id, action)


def invited(db: Session, token: str) -> tuple[m.User, m.ClinicMember, m.Clinic]:
    user, link = open_link(db, "invite", token, INVITE_EXPIRED)
    member, clinic = db.execute(
        select(m.ClinicMember, m.Clinic)
        .join(m.Clinic, m.Clinic.id == m.ClinicMember.clinic_id)
        .where(m.ClinicMember.id == link.member_id)
        .execution_options(populate_existing=True)
    ).one()
    return user, member, clinic


@router.post("/auth/activate/check")
def check_invite(body: s.LinkToken, db: Session = Depends(get_db, scope="function")):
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
    discard_links(db, user.id)
    use_clinic(db, clinic.id)
    record(db, clinic.id, user.id, "auth.password_created", user.id)
    record(db, clinic.id, user.id, "clinic.invite_accepted", member.id)
    db.commit()
    return {"ok": True}


@router.post("/auth/password/forgot")
def forgot_password(
    body: s.EmailAddress, db: Session = Depends(get_db, scope="function")
):
    """Responde sempre igual: não revela quem tem conta no KINUA."""
    email = body.email.lower()
    asked = count_attempt(db, digest("forgot:" + email), timedelta(hours=1))
    if asked <= RESETS_PER_HOUR:
        user_id = db.scalar(
            select(m.User.id).where(
                m.User.email == email,
                m.User.password_hash.is_not(None),
                # A senha da demonstração é de todos: ninguém a troca.
                m.User.id.not_in(
                    select(m.ClinicMember.user_id)
                    .join(m.Clinic, m.Clinic.id == m.ClinicMember.clinic_id)
                    .where(m.Clinic.is_demo)
                ),
            )
        )
        if user_id:
            queue_email(db, "password_reset", user_id)
            db.commit()
    return {"ok": True}


@router.post("/auth/password/reset/check")
def check_reset(body: s.LinkToken, db: Session = Depends(get_db, scope="function")):
    user, _link = open_link(db, "password_reset", body.token, RESET_EXPIRED)
    return {"email": user.email}


@router.post("/auth/password/reset")
def reset_password(
    body: s.PasswordReset, db: Session = Depends(get_db, scope="function")
):
    email = open_link(db, "password_reset", body.token, RESET_EXPIRED)[0].email
    db.rollback()
    check_password(body.password, email)
    password_hash = hasher.hash(body.password)
    user, _link = open_link(db, "password_reset", body.token, RESET_EXPIRED)
    replace_password(db, user, password_hash, "auth.password_reset")
    db.commit()
    # Quem estava bloqueado por senhas erradas entra já com a nova.
    forget_attempts(db, digest(email))
    return {"ok": True}


@router.post("/auth/password")
def change_password(
    body: s.PasswordChange,
    current: SignedIn = Depends(signed_in),
    db: Session = Depends(get_db, scope="function"),
):
    """Exige a senha atual: um computador esquecido aberto não basta."""
    if current.clinic and current.clinic.is_demo:
        raise HTTPException(403, "A senha da demonstração não pode ser trocada.")
    user, session = current.user, current.session.token_hash
    user_id, email, encoded = user.id, user.email, user.password_hash
    attempts = digest("change:" + user_id)
    if count_attempt(db, attempts) > WRONG_PASSWORDS:
        raise HTTPException(429, "Muitas tentativas. Aguarde 15 minutos.")
    if not verify_password(encoded, body.current_password):
        raise HTTPException(422, "A senha atual não confere.")
    forget_attempts(db, attempts)
    if body.password == body.current_password:
        raise HTTPException(422, "A senha nova precisa ser diferente da atual.")
    check_password(body.password, email)
    password_hash = hasher.hash(body.password)
    user = db.get(m.User, user_id, with_for_update=True, populate_existing=True)
    if not db.get(m.Session, session, populate_existing=True):
        raise HTTPException(401, "Sessão expirada. Entre novamente.")
    replace_password(db, user, password_hash, "auth.password_changed", keep=session)
    db.commit()
    return {"ok": True}
