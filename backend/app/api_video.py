import logging
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from . import models as m
from . import responses as r
from .accounts import Actor
from .core.config import settings
from .core.database import get_db
from .core.log import event
from .core.security import current_user
from .repositories import assessment_for, audit
from .rom import allowed_views
from .schemas import VideoJobInput
from .services.serialization import row
from .storage import get_storage, media_prefix, storage_operation
from .vision.video import Refused, validate_upload

router = APIRouter()


@router.post(
    "/assessments/{assessment_id}/videos", response_model=r.Media, status_code=201
)
@storage_operation
def upload_video(
    assessment_id: str,
    file: UploadFile = File(...),
    view: str = Form(...),
    user: Actor = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    assessment = assessment_for(db, assessment_id, user)
    if assessment.status == "completed" or assessment.mode != "video":
        raise HTTPException(409, "Use uma avaliação de vídeo ainda não concluída.")
    if view not in ("anterior", "posterior", "lateral_left", "lateral_right"):
        raise HTTPException(422, "Vista inválida.")
    rom = db.get(m.ROMSession, assessment.id)
    if rom and view not in allowed_views(rom.definition, assessment.side):
        raise HTTPException(
            422, "A vista deve corresponder ao plano e lado definidos para este ROM."
        )
    if (
        assessment.protocol == "single_leg_squat"
        and view.startswith("lateral_")
        and view != "lateral_" + assessment.side
    ):
        raise HTTPException(
            422, "A vista lateral deve corresponder ao lado de apoio escolhido."
        )
    extension = Path(file.filename or "").suffix.lower()
    if extension not in (".mp4", ".mov", ".webm"):
        raise HTTPException(422, "Envie MP4, MOV ou WebM.")
    storage = get_storage()
    key = None
    try:
        with TemporaryDirectory(prefix="kinua-video-upload-") as temp_dir:
            staged = Path(temp_dir) / ("upload" + extension)
            size = 0
            with staged.open("wb") as target:
                while chunk := file.file.read(1024 * 1024):
                    size += len(chunk)
                    if size > settings().max_video_bytes:
                        raise HTTPException(413, "Limite de 100 MB.")
                    target.write(chunk)
            file.file.close()
            started = monotonic()
            try:
                metadata = validate_upload(staged)
            except Refused as exc:
                event(
                    "video_refused",
                    logging.WARNING,
                    assessment=assessment_id,
                    reason=exc.reason,
                    bytes=size,
                    check_seconds=round(monotonic() - started, 1),
                )
                raise
            checked = round(monotonic() - started, 1)
            key, sha = storage.put_file(
                staged,
                extension,
                prefix=media_prefix(db.get(m.Clinic, user.clinic_id)),
            )
        media = m.AssessmentMedia(
            assessment_id=assessment.id,
            owner_id=user.id,
            storage_key=key,
            sha256=sha,
            mime=metadata["mime"],
            size=size,
            width=metadata["width"],
            height=metadata["height"],
            view=view,
            metadata_json=metadata,
        )
        db.add(media)
        db.flush()
        audit(db, user, "video.uploaded", media.id)
        db.commit()
    except ValueError as exc:
        if key:
            storage.delete(key)
        raise HTTPException(422, str(exc))
    except Exception:
        db.rollback()
        if key:
            storage.delete(key)
        raise
    finally:
        try:
            file.file.close()
        except Exception:
            pass
    event(
        "video_accepted",
        assessment=assessment_id,
        media=media.id,
        bytes=size,
        seconds=round(metadata["duration_seconds"], 1),
        frames=metadata["frame_count"],
        check_seconds=checked,
    )
    result = row(media)
    result.pop("storage_key")
    return result


@router.post("/assessments/{assessment_id}/jobs", response_model=r.Job, status_code=202)
def enqueue(
    assessment_id: str,
    body: VideoJobInput,
    user: Actor = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    assessment = assessment_for(db, assessment_id, user, lock=True)
    if assessment.status == "completed":
        raise HTTPException(409, "Avaliação concluída.")
    media = db.scalar(
        select(m.AssessmentMedia).where(
            m.AssessmentMedia.id == body.media_id,
            m.AssessmentMedia.assessment_id == assessment.id,
        )
    )
    if not media or not media.mime.startswith("video/"):
        raise HTTPException(404, "Vídeo não encontrado.")
    rom = db.get(m.ROMSession, assessment.id)
    if rom and media.view not in allowed_views(rom.definition, assessment.side):
        raise HTTPException(422, "Plano incompatível com o ROM selecionado.")
    if db.scalar(select(m.Analysis).where(m.Analysis.media_id == media.id)):
        raise HTTPException(409, "Vídeo já analisado. Resultado imutável.")
    job = db.scalar(select(m.ProcessingJob).where(m.ProcessingJob.media_id == media.id))
    if job:
        if job.state in ("pending", "running", "succeeded"):
            raise HTTPException(
                409, "Este vídeo já tem processamento ativo ou concluído."
            )
        job.state = "pending"
        job.progress = 0
        job.error = ""
        job.options = body.model_dump()
        job.updated_at = m.now()
    else:
        job = m.ProcessingJob(
            assessment_id=assessment.id,
            media_id=media.id,
            owner_id=user.id,
            options=body.model_dump(),
        )
        db.add(job)
        db.flush()
    audit(db, user, "video.enqueued", job.id)
    db.commit()
    event("video_queued", assessment=assessment_id, media=body.media_id, job=job.id)
    return row(job)


@router.get("/assessments/{assessment_id}/jobs", response_model=list[r.Job])
def jobs(
    assessment_id: str,
    user: Actor = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    assessment_for(db, assessment_id, user)
    return [
        row(j)
        for j in db.scalars(
            select(m.ProcessingJob)
            .where(m.ProcessingJob.assessment_id == assessment_id)
            .order_by(m.ProcessingJob.created_at)
        )
    ]


@router.post("/jobs/{job_id}/cancel", response_model=r.JobState)
def cancel(
    job_id: str,
    user: Actor = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    job = db.get(m.ProcessingJob, job_id)
    if not job:
        raise HTTPException(404, "Processamento não encontrado.")
    assessment_for(db, job.assessment_id, user)
    result = db.execute(
        update(m.ProcessingJob)
        .where(
            m.ProcessingJob.id == job.id,
            m.ProcessingJob.state.in_(["pending", "running"]),
        )
        .values(state="cancelled", updated_at=m.now())
    )
    if not result.rowcount:
        raise HTTPException(409, "O processamento já terminou.")
    audit(db, user, "video.cancelled", job.id)
    db.commit()
    return {"state": "cancelled"}
