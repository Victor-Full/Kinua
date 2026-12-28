"""Durable database queue. One subprocess per job, bounded by a watchdog."""

import argparse
import logging
import signal
import subprocess
import sys
import threading
import time
from datetime import timedelta

import cv2
from fastapi import HTTPException
from sqlalchemy import delete, not_, select, update
from sqlalchemy.exc import OperationalError, SQLAlchemyError

from . import models as m
from .biomechanics.motion import MotionEngine, summarize
from .clinical.engine import AttentionEngine, ClinicalRulesEngine
from .core.database import SessionLocal, insert_into
from .core.failure_count import counting
from .core.isolation import use_clinic, use_worker
from .core.log import event, failure, setup
from .core.pulse import pulse
from .core.sessions import still_open
from .emails import KEEP_FAILED, send_forever
from .pose_points import pack
from .repositories import record as record_audit
from .rom import ROMEngine
from .storage import get_storage, storage_operation
from .vision.provider import MediaPipePoseProvider
from .vision.video import frames


class Cancelled(Exception):
    pass


def audit_job(db, job, action, resource):
    clinic_id = db.get(m.Assessment, job.assessment_id).clinic_id
    record_audit(db, clinic_id, job.owner_id, action, resource)


def heartbeat(job_id, progress, run_token=None):
    with SessionLocal() as db:
        use_worker(db)
        changed = db.execute(
            update(m.ProcessingJob)
            .where(
                m.ProcessingJob.id == job_id,
                m.ProcessingJob.state == "running",
                m.ProcessingJob.run_token == run_token,
            )
            .values(progress=min(progress, 0.95), updated_at=m.now())
        ).rowcount
        db.commit()
        if not changed:
            raise Cancelled()


@storage_operation
def process_job(job_id, provider_factory=MediaPipePoseProvider, expected_token=None):
    with SessionLocal() as db:
        use_worker(db)
        job = db.get(m.ProcessingJob, job_id)
        if not job or job.state != "running":
            return
        run_token = job.run_token
        if expected_token is not None and run_token != expected_token:
            raise Cancelled()
        assessment = db.get(m.Assessment, job.assessment_id)
        # Daqui em diante, só a clínica dona do vídeo.
        use_clinic(db, assessment.clinic_id)
        media = db.get(m.AssessmentMedia, job.media_id)
        options = job.options
        protocol = assessment.protocol
        side = assessment.side
        rom_session = db.get(m.ROMSession, assessment.id)
    provider = provider_factory()
    engine = ROMEngine(rom_session.definition) if rom_session else MotionEngine()
    records = []
    last_heartbeat_at = 0.0
    last_heartbeat_progress = -1.0
    try:
        for index, timestamp, rgb in frames(
            get_storage().verified_path(media.storage_key, media.sha256, media.size),
            options["fps"],
            media.metadata_json,
        ):
            progress = timestamp / (
                max(media.metadata_json["duration_seconds"], 1) * 1000
            )
            now_monotonic = time.monotonic()
            if (
                last_heartbeat_progress < 0
                or now_monotonic - last_heartbeat_at >= 2
                or progress - last_heartbeat_progress >= 0.05
            ):
                heartbeat(job_id, progress, run_token)
                last_heartbeat_at = now_monotonic
                last_heartbeat_progress = progress
            error = ""
            try:
                landmarks = provider.detect(rgb, round(timestamp))
            except ValueError as exc:
                landmarks = []
                error = str(exc)
            h, w = rgb.shape[:2]
            brightness = float(cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY).mean() / 255)
            measures, quality = engine.measure(
                landmarks, w, h, media.view, protocol, side, brightness
            )
            if error:
                quality["messages"].append(error)
            records.append(
                {
                    "frame_index": index,
                    "timestamp_ms": timestamp,
                    "landmarks": landmarks,
                    "measurements": {v["key"]: v for v in measures},
                    "quality": quality,
                }
            )
            if len(records) > 601:
                raise ValueError("Limite de amostras excedido.")
    finally:
        provider.close()
    if not records or not any(r["quality"]["valid_frames"] for r in records):
        raise ValueError(
            "Nenhum frame com medidas utilizáveis. Confira plano, iluminação e corpo inteiro."
        )
    summarize_frames = engine.summarize if rom_session else summarize
    summaries, motion = summarize_frames(
        records, media.view, protocol, side, options["fps"]
    )
    quality = {
        **records[0]["quality"],
        "total_frames": len(records),
        "valid_frames": sum(r["quality"]["valid_frames"] for r in records),
        "landmark_visibility_mean": sum(
            r["quality"]["landmark_visibility_mean"] for r in records
        )
        / len(records),
        "coverage": sum(r["quality"]["coverage"] for r in records) / len(records),
        "messages": list(
            dict.fromkeys(msg for r in records for msg in r["quality"]["messages"])
        ),
        "temporal_stability": "sampled_series_preserves_gaps",
    }
    quality["limitations"] += [
        "Vídeo amostrado: máximos entre amostras podem não ser detectados.",
        motion["phase_limitations"],
    ]
    with SessionLocal() as db:
        use_clinic(db, assessment.clinic_id)
        # This write locks the job and serializes cancellation with publication.
        locked = db.execute(
            update(m.ProcessingJob)
            .where(
                m.ProcessingJob.id == job_id,
                m.ProcessingJob.state == "running",
                m.ProcessingJob.run_token == run_token,
            )
            .values(updated_at=m.now())
        ).rowcount
        if not locked:
            raise Cancelled()
        current = db.scalar(
            select(m.Assessment)
            .where(m.Assessment.id == assessment.id)
            .with_for_update()
        )
        if current.status == "completed":
            raise ValueError("Avaliação concluída durante o processamento.")
        analysis = m.Analysis(
            assessment_id=assessment.id,
            media_id=media.id,
            provider="MediaPipePoseProvider",
            provider_version=provider.version,
            biomechanics_version=engine.version,
            rules_version=ClinicalRulesEngine.version,
            quality=quality,
            motion=motion,
        )
        db.add(analysis)
        db.flush()
        for i, record in enumerate(records):
            frame = m.PoseFrame(
                analysis_id=analysis.id,
                frame_index=record["frame_index"],
                timestamp_ms=record["timestamp_ms"],
                measurements={
                    "values": {
                        k: v["value"] for k, v in record["measurements"].items()
                    },
                    "velocity": record["velocity"],
                },
                phase=motion["phase_detection"]["phases"][i],
                quality=record["quality"],
                points=pack(record["landmarks"]),
            )
            db.add(frame)
        for summary in summaries:
            measurement = m.BiomechanicalMeasurement(analysis_id=analysis.id, **summary)
            db.add(measurement)
            db.flush()
            if summary["value"] is not None:
                if rom_session:
                    d = summary["details"]
                    db.add(
                        m.ROMMeasurement(
                            analysis_id=analysis.id,
                            measurement_id=measurement.id,
                            movement=rom_session.movement,
                            side=d["side"],
                            minimum=d["min"],
                            maximum=d["max"],
                            excursion=d["amplitude"],
                            peak_value=d["peak_value"],
                            peak_frame_index=d["peak_frame_index"],
                            peak_timestamp_ms=d["peak_timestamp_ms"],
                            confidence=d["peak_visibility"],
                            details=d,
                        )
                    )
                explanation = AttentionEngine().explain(summary)
                explanation["description"] = (
                    f"{summary['label']}: média {summary['value']:.1f} {summary['unit']}; mínimo {summary['details']['min']:.1f}; máximo {summary['details']['max']:.1f}. Sem classificação clínica."
                )
                explanation["explanation"].update(
                    timestamp_ms=summary["details"]["peak_timestamp_ms"],
                    sample_index=summary["details"].get(
                        "peak_index", summary["details"]["max_index"]
                    ),
                    frame_index=records[
                        summary["details"].get(
                            "peak_index", summary["details"]["max_index"]
                        )
                    ]["frame_index"],
                    reason="Resumo das amostras válidas. Frame indicado corresponde ao extremo observado (mínimo de flexão residual na extensão ROM), sem limiar clínico.",
                )
                db.add(
                    m.AttentionFinding(
                        analysis_id=analysis.id,
                        measurement_id=measurement.id,
                        **explanation,
                    )
                )
        current.status = "review"
        job = db.get(m.ProcessingJob, job_id)
        job.state = "succeeded"
        job.progress = 1
        job.updated_at = m.now()
        audit_job(db, job, "video.processed", analysis.id)
        db.commit()


def fail(job_id, message, run_token=None):
    with SessionLocal() as db:
        use_worker(db)
        job = db.get(m.ProcessingJob, job_id)
        if (
            job
            and job.state == "running"
            and (run_token is None or job.run_token == run_token)
        ):
            job.state = "failed"
            job.error = message
            job.updated_at = m.now()
            audit_job(db, job, "video.failed", job.id)
            db.commit()


def claim():
    with SessionLocal() as db:
        use_worker(db)
        stale = db.scalars(
            select(m.ProcessingJob)
            .where(
                m.ProcessingJob.state == "running",
                m.ProcessingJob.updated_at < m.now() - timedelta(minutes=5),
            )
            .with_for_update(skip_locked=True)
        ).all()
        for job in stale:
            job.state = "failed"
            job.error = "Processamento interrompido. É possível tentar novamente."
            job.updated_at = m.now()
            audit_job(db, job, "video.interrupted", job.id)
            event("video_interrupted", logging.WARNING, job=job.id)
        db.commit()

        # Rodízio: a próxima é a clínica atendida há mais tempo. Uma clínica com
        # muitos vídeos usa a fila toda, mas não faz as outras esperarem.
        found = db.execute(
            select(m.ProcessingJob, m.Assessment.clinic_id)
            .join(m.Assessment, m.Assessment.id == m.ProcessingJob.assessment_id)
            .outerjoin(m.VideoTurn, m.VideoTurn.clinic_id == m.Assessment.clinic_id)
            .where(m.ProcessingJob.state == "pending")
            .order_by(
                m.VideoTurn.served_at.asc().nulls_first(), m.ProcessingJob.created_at
            )
            .limit(1)
            .with_for_update(of=m.ProcessingJob, skip_locked=True)
        ).first()
        if not found:
            return None
        candidate, clinic_id = found
        turn = {"served_at": m.now()}
        db.execute(
            insert_into(db, m.VideoTurn)
            .values(clinic_id=clinic_id, **turn)
            .on_conflict_do_update(index_elements=[m.VideoTurn.clinic_id], set_=turn)
        )
        candidate.state = "running"
        candidate.updated_at = m.now()
        candidate.run_token = m.uid()
        identifier = candidate.id
        db.commit()
        return identifier


def clean_up():
    """Apaga sessões e links vencidos, senhas erradas antigas e e-mails parados."""
    with SessionLocal() as db:
        db.execute(delete(m.Session).where(not_(still_open())))
        db.execute(delete(m.Failure).where(m.Failure.at < m.now() - timedelta(days=1)))
        db.execute(delete(m.AccountLink).where(m.AccountLink.expires_at < m.now()))
        db.execute(
            delete(m.LoginAttempt).where(
                m.LoginAttempt.window_start < m.now() - timedelta(days=1)
            )
        )
        db.execute(
            delete(m.Email).where(
                m.Email.next_attempt_at.is_(None),
                m.Email.created_at < m.now() - KEEP_FAILED,
            )
        )
        db.commit()


def clean_up_hourly(last=None):
    """A limpeza nunca segura a fila: se falhar, fica para a próxima hora."""
    if last is not None and time.monotonic() - last < 3600:
        return last
    try:
        clean_up()
    except SQLAlchemyError as error:
        failure("clean_up_postponed", error, logging.WARNING)
    return time.monotonic()


def run_job(job_id, token):
    """Um vídeo, em processo próprio: se ele travar ou cair, a fila continua."""
    try:
        process_job(job_id, expected_token=token)
    except Cancelled:
        pass
    except ValueError as exc:
        # O próprio vídeo tem o problema: a mensagem explica à pessoa.
        failure("video_refused", exc, logging.WARNING, job=job_id)
        fail(job_id, str(exc), token)
    except HTTPException as exc:
        failure("video_refused", exc, logging.WARNING, job=job_id)
        fail(job_id, str(exc.detail), token)
    except Exception as exc:
        code = failure("video_failed", exc, job=job_id)
        fail(
            job_id,
            "Falha no processamento. Tente novamente. "
            f"Se continuar, informe o código {code} ao suporte.",
            token,
        )


stopping = threading.Event()


def stop_after_this(*_):
    """Pediram para parar: termina o vídeo em andamento e não pega outro."""
    stopping.set()


def work(once=False):
    """A fila: um vídeo por vez. Os e-mails andam à parte."""
    threading.Thread(target=send_forever, name="emails", daemon=True).start()
    cleaned_at = None
    while not stopping.is_set():
        try:
            pulse("videos")
            job_id = claim()
            cleaned_at = clean_up_hourly(cleaned_at)
        except OperationalError as error:
            # Banco reiniciando ou ocupado: o processador espera, em vez de cair.
            failure("database_unavailable", error, logging.WARNING)
            stopping.wait(5)
            continue
        if job_id:
            with SessionLocal() as db:
                use_worker(db)
                run_token = db.get(m.ProcessingJob, job_id).run_token
            try:
                result = subprocess.run(
                    [
                        sys.executable,
                        "-m",
                        "app.jobs",
                        "--job",
                        job_id,
                        "--token",
                        run_token,
                    ],
                    timeout=240,
                    # Os nossos registros saem na saída comum. Na de erros só há
                    # os avisos do MediaPipe.
                    stderr=subprocess.DEVNULL,
                )
                if result.returncode:
                    # Negativo: o sistema encerrou o processo (-9 é falta de memória).
                    event(
                        "video_process_died",
                        logging.ERROR,
                        job=job_id,
                        exit_code=result.returncode,
                    )
                    fail(
                        job_id,
                        "O processo de análise terminou inesperadamente.",
                        run_token,
                    )
            except subprocess.TimeoutExpired:
                event("video_too_slow", logging.WARNING, job=job_id)
                fail(
                    job_id,
                    "Tempo limite de quatro minutos excedido. Use um vídeo menor.",
                    run_token,
                )
        if once:
            return
        stopping.wait(1)


def main():
    setup()
    parser = argparse.ArgumentParser()
    parser.add_argument("--job")
    parser.add_argument("--token")
    parser.add_argument("--once", action="store_true")
    args = parser.parse_args()
    if args.job:
        with counting(background=False):
            run_job(args.job, args.token)
        return
    signal.signal(signal.SIGTERM, stop_after_this)
    with counting():
        work(once=args.once)


if __name__ == "__main__":
    main()
