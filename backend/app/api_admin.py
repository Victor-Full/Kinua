"""Commercial administration. Global responses use explicit non-clinical fields."""

from collections import Counter
from datetime import datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import AwareDatetime, ConfigDict, Field, model_validator
from sqlalchemy import delete, func, literal, select
from sqlalchemy.orm import Session

from . import models as m
from . import responses as r
from .accounts import Actor, new_account
from .core.access import access_state, utc
from .core.database import get_db
from .core.search import contains
from .core.security import current_user, platform_admin
from .emails import queue_email
from .schemas import NoNullCharacter
from .services.serialization import row
from .two_factor import release

router = APIRouter()

INVITES_PER_DAY = 50

RESEND_AFTER = timedelta(minutes=2)

Role = Literal["admin", "physiotherapist", "platform_admin"]

Plan = Literal["trial", "monthly", "quarterly", "annual", "custom", "lifetime"]

Status = Literal["trial", "active", "suspended", "expired", "cancelled"]


class Input(NoNullCharacter):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    @model_validator(mode="after")
    def required_values(self):
        for name in ("name", "role", "is_active", "plan_code", "subscription_status"):
            if name in self.model_fields_set and getattr(self, name, None) is None:
                raise ValueError(name + " não aceita null")
        return self


class ClinicPatch(Input):
    name: str | None = Field(None, min_length=2, max_length=160)
    is_active: bool | None = None
    plan_code: Plan | None = None
    subscription_status: Status | None = None
    access_starts_at: AwareDatetime | None = None
    access_expires_at: AwareDatetime | None = None
    suspension_reason: str | None = Field(None, max_length=2000)
    max_users: int | None = Field(None, ge=1, le=100000)


class ClinicCreate(ClinicPatch):
    name: str = Field(min_length=2, max_length=160)


class Extension(Input):
    days: Literal[7, 30, 90, 365] = 30
    trial: bool = False


class UserPatch(Input):
    is_active: bool | None = None
    access_starts_at: AwareDatetime | None = None
    access_expires_at: AwareDatetime | None = None
    suspension_reason: str | None = Field(None, max_length=2000)
    role: Role | None = None


class UserCreate(Input):
    name: str = Field(min_length=2, max_length=160)
    email: str = Field(
        min_length=3, max_length=254, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$"
    )
    role: Role = "physiotherapist"
    clinic_id: str | None = None
    is_active: bool = True
    access_starts_at: AwareDatetime | None = None
    access_expires_at: AwareDatetime | None = None


def event(db, actor, action, target, changes=None):
    if actor.role != "platform_admin":
        action = action.replace("platform.", "clinic.", 1)
    db.add(
        m.AuditLog(
            clinic_id=actor.clinic_id,
            actor_id=actor.id,
            action=action,
            resource_id=target,
            changes=changes or {},
        )
    )


def user_view(member, user, clinic):

    fields = [
        "id",
        "clinic_id",
        "role",
        "is_active",
        "access_starts_at",
        "access_expires_at",
        "suspended_at",
        "suspension_reason",
        "created_at",
        "updated_at",
    ]
    result = {
        f: utc(getattr(member, f))
        if isinstance(getattr(member, f), datetime)
        else getattr(member, f)
        for f in fields
    }
    pending = member.invite_pending
    # Antes do aceite, a clínica não vê o nome nem o uso de quem já tem conta.
    result["name"] = user.email if pending else user.name
    result["email"] = user.email
    result["last_login_at"] = (
        None if pending or not user.last_login_at else utc(user.last_login_at)
    )
    result["two_factor"] = bool(user.totp_secret) and not pending
    result["access"] = access_state(member, clinic)
    return result


def clinic_view(c):

    fields = [
        "is_demo",
        "id",
        "name",
        "is_active",
        "plan_code",
        "subscription_status",
        "access_starts_at",
        "access_expires_at",
        "suspended_at",
        "suspension_reason",
        "max_users",
        "created_at",
        "updated_at",
    ]
    result = {
        f: utc(getattr(c, f)) if isinstance(getattr(c, f), datetime) else getattr(c, f)
        for f in fields
    }
    proxy = m.ClinicMember(role="physiotherapist", is_active=True)
    result["access"] = access_state(proxy, c)
    return result


def managed_actor(request: Request, user: Actor = Depends(current_user)):

    if request.url.path.startswith("/platform/") and user.role != "platform_admin":
        raise HTTPException(403, "Acesso restrito à plataforma.")
    if user.role not in ("admin", "platform_admin"):
        raise HTTPException(403, "Acesso restrito à administração.")
    return user


def lock_clinic(db, identifier):

    clinic = db.scalar(
        select(m.Clinic)
        .where(m.Clinic.id == identifier)
        # Sem `key_share`, o cadastro de um usuário pararia toda gravação que cita a
        # clínica, e travaria com quem responde ao convite no mesmo instante.
        .with_for_update(key_share=True)
        .execution_options(populate_existing=True)
    )
    if not clinic:
        raise HTTPException(404, "Clínica não encontrada.")
    return clinic


def check_capacity(db, clinic, exclude=None):

    query = (
        select(func.count())
        .select_from(m.ClinicMember)
        .where(
            m.ClinicMember.clinic_id == clinic.id, m.ClinicMember.is_active.is_(True)
        )
    )
    if exclude:
        query = query.where(m.ClinicMember.id != exclude)
    if clinic.max_users is not None and db.scalar(query) >= clinic.max_users:
        raise HTTPException(409, "Limite de usuários ativos da clínica atingido.")


@router.get("/platform/clinics", response_model=list[r.Clinic])
def clinics(
    q: str = "",
    mode: Literal["all", "production", "demo"] = "all",
    actor: Actor = Depends(platform_admin),
    db: Session = Depends(get_db, scope="function"),
):

    query = select(m.Clinic).order_by(m.Clinic.name)
    if q:
        query = query.where(contains(m.Clinic.name, q[:160]))
    if mode != "all":
        query = query.where(m.Clinic.is_demo.is_(mode == "demo"))
    return [clinic_view(c) for c in db.scalars(query)]


@router.post("/platform/clinics", response_model=r.Clinic, status_code=201)
def create_clinic(
    body: ClinicCreate,
    actor: Actor = Depends(platform_admin),
    db: Session = Depends(get_db, scope="function"),
):

    data = body.model_dump(exclude_unset=True)
    if data.get("plan_code") == "lifetime":
        data["access_expires_at"] = None
    start = data.get("access_starts_at")
    end = data.get("access_expires_at")
    if start and end and utc(start) >= utc(end):
        raise HTTPException(422, "Início deve anteceder vencimento.")
    c = m.Clinic(**data)
    db.add(c)
    db.flush()
    if not c.is_active or c.subscription_status == "suspended":
        c.suspended_at = m.now()
    event(
        db,
        actor,
        "platform.clinic_created",
        c.id,
        body.model_dump(mode="json", exclude_unset=True),
    )
    db.commit()
    return clinic_view(c)


@router.patch("/platform/clinics/{identifier}", response_model=r.Clinic)
def update_clinic(
    identifier: str,
    body: ClinicPatch,
    actor: Actor = Depends(platform_admin),
    db: Session = Depends(get_db, scope="function"),
):

    c = lock_clinic(db, identifier)
    before = c.is_active and c.subscription_status not in ("suspended", "cancelled")
    data = body.model_dump(exclude_unset=True)
    if data.get("plan_code", c.plan_code) == "lifetime":
        data["access_expires_at"] = None
    start = data.get("access_starts_at", c.access_starts_at)
    end = data.get("access_expires_at", c.access_expires_at)
    if start and end and utc(start) >= utc(end):
        raise HTTPException(422, "Início deve anteceder vencimento.")
    for key, value in data.items():
        setattr(c, key, value)
    blocked = not c.is_active or c.subscription_status in (
        "suspended",
        "cancelled",
        "expired",
    )
    c.suspended_at = (
        m.now() if not c.is_active or c.subscription_status == "suspended" else None
    )
    if not blocked:
        c.suspension_reason = None
    if blocked:
        db.execute(
            delete(m.Session).where(
                m.Session.member_id.in_(
                    select(m.ClinicMember.id).where(
                        m.ClinicMember.clinic_id == c.id,
                        m.ClinicMember.role != "platform_admin",
                    )
                )
            )
        )
    action = (
        "platform.clinic_suspended"
        if blocked
        else (
            "platform.clinic_reactivated" if not before else "platform.clinic_updated"
        )
    )
    event(db, actor, action, c.id, body.model_dump(mode="json", exclude_unset=True))
    if c.subscription_status == "expired" or (
        c.access_expires_at and utc(c.access_expires_at) <= m.now()
    ):
        event(db, actor, "platform.subscription_expired", c.id)
    db.commit()
    return clinic_view(c)


@router.post("/platform/clinics/{identifier}/extend", response_model=r.Clinic)
def extend(
    identifier: str,
    body: Extension,
    actor: Actor = Depends(platform_admin),
    db: Session = Depends(get_db, scope="function"),
):

    c = lock_clinic(db, identifier)
    if body.trial:
        c.access_expires_at = m.now() + timedelta(days=7)
        c.access_starts_at = m.now()
        c.plan_code = "trial"
    elif c.plan_code == "lifetime":
        c.access_expires_at = None
    else:
        base = max(m.now(), utc(c.access_expires_at) or m.now())
        c.access_expires_at = base + timedelta(days=body.days)
    c.is_active = True
    c.subscription_status = "trial" if body.trial else "active"
    c.suspended_at = None
    c.suspension_reason = None
    event(
        db,
        actor,
        "platform.subscription_extended",
        c.id,
        {
            "days": 7 if body.trial else body.days,
            "expires_at": c.access_expires_at.isoformat()
            if c.access_expires_at
            else None,
        },
    )
    db.commit()
    return clinic_view(c)


@router.get("/platform/users", response_model=list[r.Member])
@router.get("/admin/users", response_model=list[r.Member])
def users(
    q: str = "",
    clinic_id: str | None = None,
    status: str | None = None,
    actor: Actor = Depends(managed_actor),
    db: Session = Depends(get_db, scope="function"),
):

    query = (
        select(m.ClinicMember, m.User, m.Clinic)
        .join(m.User, m.User.id == m.ClinicMember.user_id)
        .join(m.Clinic, m.Clinic.id == m.ClinicMember.clinic_id)
        .order_by(m.User.name)
    )
    if actor.role == "admin":
        query = query.where(
            m.ClinicMember.clinic_id == actor.clinic_id,
            m.ClinicMember.role != "platform_admin",
        )
    if clinic_id:
        query = query.where(m.ClinicMember.clinic_id == clinic_id)
    if q:
        query = query.where(
            (contains(m.User.name, q[:160]) & m.ClinicMember.invite_pending.is_(False))
            | contains(m.User.email, q[:160])
        )
    values = [user_view(*found) for found in db.execute(query)]
    return [
        v
        for v in values
        if not status
        or (status == "active" and v["access"]["allowed"])
        or v["access"]["code"] == status
    ]


def managed_member(db, actor, identifier, **options):
    """O vínculo, se for de quem administra: da própria clínica ou da plataforma."""
    member = db.get(m.ClinicMember, identifier, populate_existing=True, **options)
    if not member or (
        actor.role == "admin"
        and (member.clinic_id != actor.clinic_id or member.role == "platform_admin")
    ):
        raise HTTPException(404, "Usuário não encontrado.")
    return member


def pending_member(db, actor, identifier):
    member = managed_member(db, actor, identifier, with_for_update=True)
    if not member.invite_pending:
        raise HTTPException(409, "Este convite já foi respondido.")
    return member


def check_invites(db, actor, member=None):
    """O convite sai para qualquer endereço: sem limite, viraria envio em massa."""
    recent = (
        select(func.count())
        .select_from(m.AuditLog)
        .where(
            m.AuditLog.clinic_id == actor.clinic_id,
            m.AuditLog.action.like("%.user_invited")
            | m.AuditLog.action.like("%.invite_resent"),
        )
    )
    if member and db.scalar(
        recent.where(
            m.AuditLog.resource_id == member.id,
            m.AuditLog.created_at > m.now() - RESEND_AFTER,
        )
    ):
        raise HTTPException(429, "O convite acabou de sair. Aguarde 2 minutos.")
    if (
        actor.role != "platform_admin"
        and db.scalar(recent.where(m.AuditLog.created_at > m.now() - timedelta(days=1)))
        >= INVITES_PER_DAY
    ):
        raise HTTPException(429, "Limite de convites por dia atingido. Tente amanhã.")


def invite(db, body, clinic, access):
    """A resposta é a mesma para quem já tem conta: não revela quem usa o KINUA."""
    person = db.scalar(select(m.User).where(m.User.email == body.email.lower()))
    if not person:
        return new_account(
            db,
            clinic.id,
            name=body.name,
            email=body.email,
            invite_pending=True,
            **access,
        )
    linked = db.execute(
        select(m.ClinicMember.clinic_id, m.Clinic.is_demo)
        .join(m.Clinic, m.Clinic.id == m.ClinicMember.clinic_id)
        .where(m.ClinicMember.user_id == person.id)
    ).all()
    unused = not linked and not person.password_hash  # convite cancelado antes
    if (access["role"] == "platform_admin" and not unused) or any(
        demo or identifier == clinic.id for identifier, demo in linked
    ):
        raise HTTPException(409, "Não foi possível cadastrar este e-mail.")
    if unused:
        person.name = body.name
    member = m.ClinicMember(
        user_id=person.id, clinic_id=clinic.id, invite_pending=True, **access
    )
    db.add(member)
    db.flush()
    return member


@router.post("/platform/users", response_model=r.Member, status_code=201)
@router.post("/admin/users", response_model=r.Member, status_code=201)
def create_user(
    body: UserCreate,
    actor: Actor = Depends(managed_actor),
    db: Session = Depends(get_db, scope="function"),
):

    if actor.role != "platform_admin" and (
        body.role == "platform_admin"
        or (body.clinic_id and body.clinic_id != actor.clinic_id)
    ):
        raise HTTPException(403, "Permissão ou clínica não autorizada.")
    clinic = lock_clinic(db, body.clinic_id or actor.clinic_id)
    if clinic.is_demo and body.role == "platform_admin":
        raise HTTPException(403, "Administrador global não pertence à demonstração.")
    if clinic.is_demo:
        raise HTTPException(403, "A demonstração não envia convites.")
    if body.is_active:
        check_capacity(db, clinic)
    check_invites(db, actor)
    if (
        body.access_starts_at
        and body.access_expires_at
        and utc(body.access_starts_at) >= utc(body.access_expires_at)
    ):
        raise HTTPException(422, "Início deve anteceder vencimento.")
    access = {
        "role": body.role,
        "is_active": body.is_active,
        "access_starts_at": body.access_starts_at,
        "access_expires_at": body.access_expires_at,
    }
    u = invite(db, body, clinic, access)
    queue_email(db, "clinic_invite", u.user_id, u.id)
    event(
        db,
        actor,
        "platform.user_invited",
        u.id,
        {"clinic_id": clinic.id, "role": u.role},
    )
    db.commit()
    return user_view(u, db.get(m.User, u.user_id), clinic)


@router.post("/platform/users/{identifier}/invite", response_model=r.Ok)
@router.post("/admin/users/{identifier}/invite", response_model=r.Ok)
def resend_invite(
    identifier: str,
    actor: Actor = Depends(managed_actor),
    db: Session = Depends(get_db, scope="function"),
):
    """Manda o convite de novo. O link anterior deixa de valer no envio."""
    lock_clinic(db, actor.clinic_id)
    member = pending_member(db, actor, identifier)
    check_invites(db, actor, member)
    queue_email(db, "clinic_invite", member.user_id, member.id)
    event(db, actor, "platform.invite_resent", member.id)
    db.commit()
    return {"ok": True}


@router.post("/platform/users/{identifier}/invite/cancel", response_model=r.Ok)
@router.post("/admin/users/{identifier}/invite/cancel", response_model=r.Ok)
def cancel_invite(
    identifier: str,
    actor: Actor = Depends(managed_actor),
    db: Session = Depends(get_db, scope="function"),
):
    """O vínculo some, e com ele o link e o e-mail que ainda não saiu."""
    lock_clinic(db, actor.clinic_id)
    member = pending_member(db, actor, identifier)
    event(db, actor, "platform.invite_cancelled", member.id)
    db.delete(member)
    db.commit()
    return {"ok": True}


@router.post("/platform/users/{identifier}/two-factor/release", response_model=r.Ok)
def release_two_factor(
    identifier: str,
    actor: Actor = Depends(platform_admin),
    db: Session = Depends(get_db, scope="function"),
):
    """Só a plataforma: o mesmo login pode abrir várias clínicas."""
    member = managed_member(db, actor, identifier)
    if member.user_id == actor.id:
        raise HTTPException(409, "Troque o próprio celular em Minha conta.")
    user = db.get(m.User, member.user_id, with_for_update=True)
    if not user.totp_secret:
        raise HTTPException(409, "Esta pessoa não usa a verificação.")
    release(db, user)
    event(db, actor, "platform.two_factor_released", member.id)
    db.commit()
    return {"ok": True}


@router.patch("/platform/users/{identifier}", response_model=r.Member)
@router.patch("/admin/users/{identifier}", response_model=r.Member)
def update_user(
    identifier: str,
    body: UserPatch,
    actor: Actor = Depends(managed_actor),
    db: Session = Depends(get_db, scope="function"),
):

    # Serialize platform account changes by locking all global admins in stable order.
    globals = list(
        db.scalars(
            select(m.ClinicMember)
            .where(m.ClinicMember.role == "platform_admin")
            .order_by(m.ClinicMember.id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
    )
    u = managed_member(db, actor, identifier)
    if actor.role != "platform_admin" and body.role == "platform_admin":
        raise HTTPException(403, "Permissão não autorizada.")
    if u.role == "platform_admin" and (
        body.is_active is False or (body.role and body.role != "platform_admin")
    ):
        if not any(
            v.id != u.id and v.is_active and not v.invite_pending for v in globals
        ):
            raise HTTPException(
                409, "Não é permitido remover o último platform_admin ativo."
            )
    clinic = lock_clinic(db, u.clinic_id)
    if clinic.is_demo and body.role == "platform_admin":
        raise HTTPException(403, "Administrador global não pertence à demonstração.")
    if body.is_active is True and not u.is_active:
        check_capacity(db, clinic, u.id)
    data = body.model_dump(exclude_unset=True)
    start = data.get("access_starts_at", u.access_starts_at)
    end = data.get("access_expires_at", u.access_expires_at)
    if start and end and utc(start) >= utc(end):
        raise HTTPException(422, "Início deve anteceder vencimento.")
    old_active = u.is_active
    old_role = u.role
    for key, value in data.items():
        setattr(u, key, value)
    u.suspended_at = None if u.is_active else m.now()
    if u.is_active:
        u.suspension_reason = None
    if not u.is_active or old_role != u.role:
        db.execute(delete(m.Session).where(m.Session.member_id == u.id))
    if old_role != u.role:
        event(
            db,
            actor,
            "platform.user_role_changed",
            u.id,
            {"before": old_role, "after": u.role},
        )
    action = (
        "platform.user_suspended"
        if not u.is_active
        else (
            "platform.user_reactivated"
            if not old_active
            else "platform.user_access_updated"
        )
    )
    event(db, actor, action, u.id, body.model_dump(mode="json", exclude_unset=True))
    db.commit()
    return user_view(u, db.get(m.User, u.user_id), clinic)


@router.get("/platform/dashboard", response_model=r.PlatformStats)
def dashboard(
    actor: Actor = Depends(platform_admin),
    db: Session = Depends(get_db, scope="function"),
):

    clinics = {c.id: c for c in db.scalars(select(m.Clinic))}
    all_clinics = [clinic_view(c) for c in clinics.values()]
    cs = [c for c in all_clinics if not c["is_demo"]]
    # O banco agrupa as contas na mesma situação; a regra de acesso continua uma só.
    situation = (
        m.ClinicMember.clinic_id,
        m.ClinicMember.role,
        m.ClinicMember.is_active,
        m.ClinicMember.invite_pending,
        m.ClinicMember.access_starts_at,
        m.ClinicMember.access_expires_at,
    )
    users_by_code = Counter()
    for *group, amount in db.execute(
        select(*situation, func.count()).group_by(*situation)
    ):
        clinic_id, role, is_active, pending, starts_at, expires_at = group
        clinic = clinics[clinic_id]
        if clinic.is_demo:
            continue
        account = m.ClinicMember(
            role=role,
            is_active=is_active,
            invite_pending=pending,
            access_starts_at=starts_at,
            access_expires_at=expires_at,
        )
        users_by_code[access_state(account, clinic)["code"]] += amount
    return {
        "clinics": len(all_clinics),
        "total_clinics": len(all_clinics),
        "production_clinics": len(cs),
        "demo_clinics": len(all_clinics) - len(cs),
        "active_clinics": sum(c["access"]["allowed"] for c in cs),
        "expired_subscriptions": sum(
            c["access"]["code"] == "subscription_expired" for c in cs
        ),
        "expiring_7": sum(
            c["access"]["allowed"]
            and c["access"]["days_remaining"] is not None
            and c["access"]["days_remaining"] <= 7
            for c in cs
        ),
        "expiring_30": sum(
            c["access"]["allowed"]
            and c["access"]["days_remaining"] is not None
            and c["access"]["days_remaining"] <= 30
            for c in cs
        ),
        "active_users": users_by_code[None],
        "suspended_users": users_by_code["account_disabled"]
        + users_by_code["clinic_suspended"],
        "expired_users": users_by_code["user_access_expired"]
        + users_by_code["subscription_expired"],
    }


@router.get("/platform/audit", response_model=list[r.AuditEntry])
def logs(
    actor: Actor = Depends(platform_admin),
    db: Session = Depends(get_db, scope="function"),
    limit: int = Query(200, ge=1, le=1000),
):

    return [
        {**row(a), "created_at": utc(a.created_at)}
        for a in db.scalars(
            select(m.AuditLog)
            .where(m.AuditLog.action.like(literal("platform.%", literal_execute=True)))
            .order_by(m.AuditLog.created_at.desc())
            .limit(limit)
        )
    ]


@router.get("/platform/clinics/{identifier}", response_model=r.Clinic)
def clinic_detail(
    identifier: str,
    actor: Actor = Depends(platform_admin),
    db: Session = Depends(get_db, scope="function"),
):
    clinic = db.get(m.Clinic, identifier)
    if not clinic:
        raise HTTPException(404, "Clínica não encontrada.")
    return clinic_view(clinic)
