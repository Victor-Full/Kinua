"""Segunda etapa do login e o que a pessoa controla dela."""

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import delete
from sqlalchemy.orm import Session

from . import models as m
from . import responses as r
from . import schemas as s
from . import two_factor
from .accounts import audit_person
from .core.database import get_db
from .core.security import SignedIn, password_accepted, second_step, signed_in
from .core.sessions import open_session

router = APIRouter()


def renew_session(db: Session, response: Response, current: SignedIn) -> None:
    """Código novo no cookie: o de antes da verificação não serve para nada."""
    user_id, old = current.user.id, current.session
    member_id, device = old.member_id, old.device
    db.delete(old)
    open_session(db, response, user_id, member_id, device, verified=True)


@router.post("/auth/two-factor", response_model=r.Ok)
def verify(
    body: s.TwoFactorCode,
    response: Response,
    current: SignedIn = Depends(password_accepted),
    db: Session = Depends(get_db, scope="function"),
):
    if second_step(current) != "two_factor_code":
        raise HTTPException(409, "Esta sessão não espera um código.")
    user_id = current.user.id
    two_factor.check(db, current.user, body.code)
    renew_session(db, response, current)
    current.user.last_login_at = m.now()
    audit_person(db, user_id, "auth.login", current.member)
    db.commit()
    two_factor.forget_wrong_codes(db, user_id)
    return {"ok": True}


@router.post("/auth/two-factor/setup", response_model=r.TwoFactorSetup)
def setup(
    body: s.TwoFactorSetup,
    current: SignedIn = Depends(password_accepted),
    db: Session = Depends(get_db, scope="function"),
):
    """Quem já usa a verificação confirma o código atual antes de trocar o celular."""
    if current.clinic and current.clinic.is_demo:
        raise HTTPException(403, "A demonstração não usa a verificação.")
    if current.user.totp_secret:
        if second_step(current):
            raise HTTPException(403, "Confirme o código antes de trocar o celular.")
        two_factor.check(db, current.user, body.code)
    answer = two_factor.start(current.user)
    user_id = current.user.id
    db.commit()
    two_factor.forget_wrong_codes(db, user_id)
    return answer


@router.post("/auth/two-factor/enable", response_model=r.RecoveryCodes)
def enable(
    body: s.TwoFactorCode,
    response: Response,
    current: SignedIn = Depends(password_accepted),
    db: Session = Depends(get_db, scope="function"),
):
    if current.user.totp_secret and second_step(current):
        raise HTTPException(403, "Confirme o código antes de trocar o celular.")
    user_id, entering = current.user.id, second_step(current) is not None
    codes = two_factor.confirm(db, current.user, body.code)
    # Os outros aparelhos entram de novo, já com a verificação.
    db.execute(
        delete(m.Session).where(
            m.Session.user_id == user_id,
            m.Session.token_hash != current.session.token_hash,
        )
    )
    renew_session(db, response, current)
    audit_person(db, user_id, "auth.two_factor_enabled")
    if entering:
        current.user.last_login_at = m.now()
        audit_person(db, user_id, "auth.login", current.member)
    db.commit()
    two_factor.forget_wrong_codes(db, user_id)
    return {"recovery_codes": codes}


@router.get("/auth/two-factor", response_model=r.TwoFactorStatus)
def status(
    current: SignedIn = Depends(signed_in),
    db: Session = Depends(get_db, scope="function"),
):
    return {
        "enabled": bool(current.user.totp_secret),
        "recovery_codes_left": two_factor.recovery_codes_left(db, current.user.id),
    }


@router.post("/auth/two-factor/codes", response_model=r.RecoveryCodes)
def new_codes(
    body: s.TwoFactorCode,
    current: SignedIn = Depends(signed_in),
    db: Session = Depends(get_db, scope="function"),
):
    if not current.user.totp_secret:
        raise HTTPException(409, "Ligue a verificação antes de gerar os códigos.")
    user_id = current.user.id
    two_factor.check(db, current.user, body.code)
    codes = two_factor.new_recovery_codes(db, user_id)
    audit_person(db, user_id, "auth.recovery_codes_created")
    db.commit()
    two_factor.forget_wrong_codes(db, user_id)
    return {"recovery_codes": codes}
