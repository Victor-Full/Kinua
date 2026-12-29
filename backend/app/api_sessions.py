"""Sessão em uso e os outros aparelhos conectados da pessoa."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from . import models as m
from . import responses as r
from .accounts import audit_person
from .core.database import get_db
from .core.security import SignedIn, signed_in
from .core.sessions import still_open

router = APIRouter()


@router.post("/auth/session/keep", response_model=r.Ok)
def keep_session(
    current: SignedIn = Depends(signed_in),
    db: Session = Depends(get_db, scope="function"),
):
    """A pessoa mexeu na tela. As leituras automáticas não contam como uso."""
    kept = db.execute(
        update(m.Session)
        .where(m.Session.id == current.session.id)
        .values(last_seen_at=m.now())
    ).rowcount
    if not kept:
        # A pessoa saiu, ou outro aparelho encerrou este, durante o pedido.
        raise HTTPException(401, "Sessão expirada. Entre novamente.")
    db.commit()
    return {"ok": True}


@router.get("/auth/sessions", response_model=list[r.Device])
def devices(
    current: SignedIn = Depends(signed_in),
    db: Session = Depends(get_db, scope="function"),
):
    return [
        {
            "id": session.id,
            "device": session.device,
            "created_at": session.created_at,
            "last_seen_at": session.last_seen_at,
            "current": session.id == current.session.id,
        }
        for session in db.scalars(
            select(m.Session)
            .where(m.Session.user_id == current.user.id, still_open())
            .order_by(m.Session.last_seen_at.desc())
        )
    ]


@router.post("/auth/sessions/{identifier}/close", response_model=r.Ok)
def close_device(
    identifier: str,
    current: SignedIn = Depends(signed_in),
    db: Session = Depends(get_db, scope="function"),
):
    user_id = current.user.id
    closed = db.execute(
        delete(m.Session).where(
            m.Session.id == identifier,
            m.Session.user_id == user_id,
            # Para sair deste aparelho existe o botão Sair.
            m.Session.id != current.session.id,
        )
    ).rowcount
    if not closed:
        raise HTTPException(404, "Este aparelho já não está conectado.")
    audit_person(db, user_id, "auth.device_closed")
    db.commit()
    return {"ok": True}


@router.post("/auth/sessions/close-others", response_model=r.Ok)
def close_other_devices(
    current: SignedIn = Depends(signed_in),
    db: Session = Depends(get_db, scope="function"),
):
    user_id = current.user.id
    db.execute(
        delete(m.Session).where(
            m.Session.user_id == user_id, m.Session.id != current.session.id
        )
    )
    audit_person(db, user_id, "auth.device_closed")
    db.commit()
    return {"ok": True}
