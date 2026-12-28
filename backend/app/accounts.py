"""Contas: a pessoa tem um login só e um vínculo com cada clínica em que trabalha."""

from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from . import models as m
from .core.access import access_state
from .core.isolation import use_clinic


@dataclass(frozen=True)
class Actor:
    """Quem faz o pedido: a pessoa, na clínica escolhida ao entrar."""

    user: m.User
    member: m.ClinicMember
    clinic: m.Clinic

    @property
    def id(self) -> str:
        return self.user.id

    @property
    def name(self) -> str:
        return self.user.name

    @property
    def clinic_id(self) -> str:
        return self.member.clinic_id

    @property
    def role(self) -> str:
        return self.member.role


def new_account(
    db: Session,
    clinic_id: str,
    *,
    name: str,
    email: str,
    password_hash: str | None = None,
    role: str = "physiotherapist",
    identifier: str | None = None,
    **access,
) -> m.ClinicMember:
    """Cria a pessoa e o primeiro vínculo dela. Sem senha, ela ainda não entra."""
    identifier = identifier or m.uid()
    db.add(
        m.User(
            id=identifier, name=name, email=email.lower(), password_hash=password_hash
        )
    )
    db.flush()
    member = m.ClinicMember(
        id=identifier, user_id=identifier, clinic_id=clinic_id, role=role, **access
    )
    db.add(member)
    db.flush()
    return member


def memberships(db: Session, user_id: str) -> list[tuple[m.ClinicMember, m.Clinic]]:
    return [
        (member, clinic)
        for member, clinic in db.execute(
            select(m.ClinicMember, m.Clinic)
            .join(m.Clinic, m.Clinic.id == m.ClinicMember.clinic_id)
            .where(m.ClinicMember.user_id == user_id)
            .order_by(m.Clinic.name, m.Clinic.id)
        )
    ]


def audit_person(
    db: Session, user_id: str, action: str, only: m.ClinicMember | None = None
) -> None:
    """O login é um só: cada clínica da pessoa registra o que mudou nele."""
    linked = [only] if only else [member for member, _ in memberships(db, user_id)]
    for member in linked:
        if not member.invite_pending:
            use_clinic(db, member.clinic_id)
            db.add(
                m.AuditLog(
                    clinic_id=member.clinic_id,
                    actor_id=user_id,
                    action=action,
                    resource_id=user_id,
                )
            )
            db.flush()


def clinic_choices(db: Session, user_id: str) -> list[dict]:
    """Clínicas que a pessoa pode abrir agora e convites à espera dela."""
    return [
        {
            "id": clinic.id,
            "name": clinic.name,
            "role": member.role,
            "invite": member.invite_pending,
        }
        for member, clinic in memberships(db, user_id)
        if member.invite_pending or access_state(member, clinic)["allowed"]
    ]
