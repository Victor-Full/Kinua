from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .accounts import Actor
from .models import Assessment, AuditLog, Patient


def assessment_for(
    db: Session, identifier: str, user: Actor, lock: bool = False
) -> Assessment:
    query = select(Assessment).where(
        Assessment.id == identifier, Assessment.clinic_id == user.clinic_id
    )
    if lock:
        query = query.with_for_update()
    item = db.scalar(query.execution_options(populate_existing=True))
    if not item:
        raise HTTPException(404, "Avaliação não encontrada.")
    return item


def patient_for(
    db: Session, identifier: str, user: Actor, lock: bool = False
) -> Patient:
    query = select(Patient).where(
        Patient.id == identifier, Patient.clinic_id == user.clinic_id
    )
    if lock:
        query = query.with_for_update()
    item = db.scalar(query.execution_options(populate_existing=True))
    if not item:
        raise HTTPException(404, "Paciente não encontrado.")
    return item


def active_patient_for(
    db: Session, identifier: str, user: Actor, lock=False
) -> Patient:
    """Paciente que pode ser alterado ou avaliado."""
    patient = patient_for(db, identifier, user, lock)
    if patient.archived_at:
        raise HTTPException(409, "Paciente arquivado. Reative para continuar.")
    return patient


def audit(db: Session, user: Actor, action: str, resource_id: str):
    record(db, user.clinic_id, user.id, action, resource_id)


def record(db: Session, clinic_id: str, actor_id: str, action: str, resource_id: str):
    db.add(
        AuditLog(
            clinic_id=clinic_id,
            actor_id=actor_id,
            action=action,
            resource_id=resource_id,
        )
    )
