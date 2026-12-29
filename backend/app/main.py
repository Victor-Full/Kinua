import hashlib
import os
from contextlib import asynccontextmanager
from datetime import timedelta
from typing import Literal

from fastapi import (
    Depends,
    FastAPI,
    File,
    Form,
    HTTPException,
    Request,
    Response,
    UploadFile,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy import func, literal, select
from sqlalchemy.orm import Session as DBSession
from starlette.background import BackgroundTask

from . import models as m
from . import responses as r
from . import schemas as s
from .accounts import Actor, audit_person, clinic_choices, memberships
from .api_account import router as account_router
from .api_admin import router as admin_router
from .api_protocols import router as protocol_router
from .api_sessions import router as sessions_router
from .api_two_factor import router as two_factor_router
from .api_video import router as video_router
from .clinical.engine import RULESET
from .core.access import access_state
from .core.attempts import (
    LOGIN_ATTEMPTS,
    count_attempt,
    forget_attempts,
)
from .core.body_limit import BodyLimitMiddleware
from .core.config import settings
from .core.database import get_db, insert_into, one_moment
from .core.devices import device_name
from .core.failure_count import counting
from .core.failures import install as install_failures
from .core.isolation import use_clinic
from .core.log import setup as setup_log
from .core.search import contains
from .core.security import (
    SignedIn,
    admin,
    current_user,
    digest,
    password_accepted,
    second_step,
    signed_in,
    verify_password,
)
from .core.sessions import close_session, ending_soon, open_session
from .report_brand import report_filename
from .reports import make_pdf
from .repositories import (
    active_patient_for,
    assessment_for,
    audit,
    patient_for,
    record,
)
from .services.analysis import analyze
from .services.comparison import compare
from .services.serialization import analysis_series, assessment_result, row
from .storage import get_storage, media_prefix, normalize_image

setup_log()


def documentation(environment: str) -> dict:
    """Em produção a API não publica a lista das próprias rotas."""
    if environment == "production":
        return {"openapi_url": None}
    return {}


@asynccontextmanager
async def running(_app):
    with counting():
        yield


app = FastAPI(
    title="KINUA API",
    version="2.3.0",
    lifespan=running,
    **documentation(settings().environment),
)
install_failures(app)
app.include_router(account_router)
app.include_router(two_factor_router)
app.include_router(sessions_router)
app.include_router(admin_router)
app.include_router(video_router)
app.include_router(protocol_router)


@app.get("/comparisons", response_model=r.Comparison)
def comparison(
    a: str,
    b: str,
    user: Actor = Depends(current_user),
    db: DBSession = Depends(get_db, scope="function"),
):
    return compare(db, user, a, b)


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings().origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Content-Type", "X-Requested-With"],
)
app.add_middleware(
    BodyLimitMiddleware,
    max_bytes=settings().max_upload_bytes + 1024 * 1024,
    video_bytes=settings().max_video_bytes + 1024 * 1024,
)


@app.middleware("http")
async def protect(request: Request, call_next):
    if request.method in ("POST", "PATCH", "PUT", "DELETE"):
        origin = request.headers.get("origin")
        if origin and origin not in settings().origins:
            return JSONResponse({"detail": "Origem não permitida."}, status_code=403)
        if request.headers.get("x-requested-with") != "Biometria":
            return JSONResponse(
                {"detail": "Cabeçalho de proteção ausente."}, status_code=403
            )
        content_length = request.headers.get("content-length")
        if content_length and (
            not content_length.isdigit()
            or int(content_length)
            > (
                settings().max_video_bytes
                if request.url.path.endswith("/videos")
                else settings().max_upload_bytes
            )
            + 1024 * 1024
        ):
            return JSONResponse(
                {"detail": "Arquivo ou requisição excede o limite."}, status_code=413
            )
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Cross-Origin-Resource-Policy"] = "same-origin"
    # Dados, fotos e PDFs nunca viram página nem rodam código. A documentação
    # interativa é a única página HTML da API.
    if request.url.path not in ("/docs", "/redoc"):
        response.headers["Content-Security-Policy"] = (
            "default-src 'none'; frame-ancestors 'none'"
        )
    return response


@app.get("/health/live", response_model=r.Health)
def health_live():
    return {"status": "ok", "service": "biometria", "version": app.version}


@app.get("/health/ready", response_model=r.Health)
def health_ready(db: DBSession = Depends(get_db, scope="function")):
    db.execute(select(1))
    return {"status": "ok", "service": "biometria", "version": app.version}


@app.get("/health", response_model=r.Health)
def health(db: DBSession = Depends(get_db, scope="function")):
    return health_ready(db)


@app.get("/version", response_model=r.Version)
def version():
    return {
        "app_version": app.version,
        "release": os.getenv("RAILWAY_GIT_COMMIT_SHA")
        or os.getenv("KINUA_RELEASE")
        or "development",
    }


@app.post("/auth/login", response_model=r.LoggedIn)
def login(
    body: s.Login,
    request: Request,
    response: Response,
    db: DBSession = Depends(get_db, scope="function"),
):
    email = body.email.lower()
    key = digest(email)
    # Conta antes de conferir a senha: tentativas simultâneas não passam do limite.
    if count_attempt(db, key) > LOGIN_ATTEMPTS:
        raise HTTPException(429, "Muitas tentativas. Aguarde 15 minutos.")
    found = db.execute(
        select(m.User.id, m.User.password_hash).where(m.User.email == email)
    ).first()
    db.rollback()  # libera a conexão durante a conferência da senha, que é lenta
    valid = verify_password(found.password_hash if found else None, body.password)
    user = db.get(m.User, found.id) if valid and found else None
    if not user:
        raise HTTPException(401, "E-mail ou senha inválidos.")
    forget_attempts(db, key)
    member = opening_membership(db, user.id)
    device = device_name(request.headers.get("user-agent", ""))
    entered = open_session(db, response, user.id, member.id if member else None, device)
    if not second_step(entered):
        user.last_login_at = m.now()
        if member:
            audit_person(db, user.id, "auth.login", member)
    db.commit()
    return {
        "id": user.id,
        "name": user.name,
        "role": member.role if member else None,
    }


def opening_membership(db, user_id):
    """Clínica aberta logo após a senha. Vazio quando a pessoa precisa escolher."""
    linked = memberships(db, user_id)
    states = [(member, access_state(member, clinic)) for member, clinic in linked]
    allowed = [member for member, state in states if state["allowed"]]
    invited = any(member.invite_pending for member, _ in linked)
    if not allowed and not invited:
        raise HTTPException(
            403,
            states[0][1] if states else {"allowed": False, "code": "no_clinic"},
        )
    return allowed[0] if len(allowed) == 1 and not invited else None


@app.get("/auth/me", response_model=r.Me)
def me(
    current: SignedIn = Depends(signed_in),
    db: DBSession = Depends(get_db, scope="function"),
):
    user, member, clinic = current.user, current.member, current.clinic
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "role": member.role if member else None,
        "clinic_id": clinic.id if clinic else None,
        "clinic_name": clinic.name if clinic else None,
        "is_demo": bool(clinic and clinic.is_demo),
        "clinics": clinic_choices(db, user.id),
        "ending": ending_soon(current.session),
    }


@app.post("/auth/clinic", response_model=r.Ok)
def choose_clinic(
    body: s.ClinicChoice,
    current: SignedIn = Depends(signed_in),
    db: DBSession = Depends(get_db, scope="function"),
):
    found = next(
        (
            member
            for member, clinic in memberships(db, current.user.id)
            if clinic.id == body.clinic_id and access_state(member, clinic)["allowed"]
        ),
        None,
    )
    if not found:
        raise HTTPException(404, "Clínica não encontrada.")
    current.session.member_id = found.id
    use_clinic(db, found.clinic_id)
    record(db, found.clinic_id, current.user.id, "auth.login", current.user.id)
    db.commit()
    return {"ok": True}


@app.post("/auth/invite", response_model=r.Ok)
def answer_invite(
    body: s.InviteAnswer,
    current: SignedIn = Depends(signed_in),
    db: DBSession = Depends(get_db, scope="function"),
):
    member = db.scalar(
        select(m.ClinicMember)
        .where(
            m.ClinicMember.user_id == current.user.id,
            m.ClinicMember.clinic_id == body.clinic_id,
            m.ClinicMember.invite_pending.is_(True),
        )
        .with_for_update()
    )
    if not member:
        raise HTTPException(404, "Convite não encontrado.")
    action = "clinic.invite_accepted" if body.accept else "clinic.invite_refused"
    use_clinic(db, member.clinic_id)
    record(db, member.clinic_id, current.user.id, action, member.id)
    if body.accept:
        member.invite_pending = False
    else:
        db.delete(member)
    db.commit()
    return {"ok": True}


@app.post("/auth/logout", response_model=r.Ok)
def logout(
    response: Response,
    # Sai também quem parou na segunda etapa ou teve o acesso bloqueado.
    current: SignedIn = Depends(password_accepted),
    db: DBSession = Depends(get_db, scope="function"),
):
    db.delete(current.session)
    if current.member:
        audit_person(db, current.user.id, "auth.logout", current.member)
    db.commit()
    close_session(response)
    return {"ok": True}


@app.get("/dashboard", response_model=r.Dashboard)
def dashboard(
    user: Actor = Depends(current_user),
    db: DBSession = Depends(get_db, scope="function"),
):
    scope = m.Assessment.clinic_id == user.clinic_id
    recent = db.execute(
        select(m.Assessment, m.Patient.name)
        .join(m.Patient, m.Patient.id == m.Assessment.patient_id)
        .where(scope)
        .order_by(m.Assessment.created_at.desc())
        .limit(8)
    )
    return {
        "patients": db.scalar(
            select(func.count())
            .select_from(m.Patient)
            .where(
                m.Patient.clinic_id == user.clinic_id, m.Patient.archived_at.is_(None)
            )
        ),
        "assessments": db.scalar(
            select(func.count()).select_from(m.Assessment).where(scope)
        ),
        "pending": db.scalar(
            select(func.count())
            .select_from(m.Assessment)
            .where(
                scope, m.Assessment.status != literal("completed", literal_execute=True)
            )
        ),
        "last_30_days": db.scalar(
            select(func.count())
            .select_from(m.Assessment)
            .where(scope, m.Assessment.created_at >= m.now() - timedelta(days=30))
        ),
        "recent": [{**row(a), "patient_name": name} for a, name in recent],
    }


# POST: o nome digitado na busca não pode ir para a URL nem para os logs.
@app.post("/patients/search", response_model=r.PatientPage)
def search_patients(
    body: s.PatientSearch,
    user: Actor = Depends(current_user),
    db: DBSession = Depends(get_db, scope="function"),
):
    archived = m.Patient.archived_at
    where = [
        m.Patient.clinic_id == user.clinic_id,
        archived.is_not(None) if body.archived else archived.is_(None),
    ]
    if body.q:
        where.append(contains(m.Patient.name, body.q))
    order = (m.Patient.created_at.desc(), m.Patient.id)
    # Primeiro só os ids, pelo índice: pular 20 mil fichas sem abrir nenhuma.
    page = (
        select(m.Patient.id)
        .where(*where)
        .order_by(*order)
        .offset(body.offset)
        .limit(body.limit)
        .subquery()
    )
    found = db.scalars(
        select(m.Patient).join(page, page.c.id == m.Patient.id).order_by(*order)
    )
    return {
        "items": [row(p) for p in found],
        "total": db.scalar(select(func.count()).select_from(m.Patient).where(*where)),
    }


@app.get("/patients/{patient_id}", response_model=r.Patient)
def get_patient(
    patient_id: str,
    user: Actor = Depends(current_user),
    db: DBSession = Depends(get_db, scope="function"),
):
    return row(patient_for(db, patient_id, user))


def patient_fields(body: s.PatientInput) -> dict:
    data = body.model_dump(mode="json", include=set(s.PatientInput.model_fields))
    return {**data, "birth_date": body.birth_date}


def holds(record, data: dict) -> bool:
    return all(getattr(record, field) == value for field, value in data.items())


@app.post("/patients", response_model=r.Patient, status_code=201)
def create_patient(
    body: s.PatientCreate,
    user: Actor = Depends(current_user),
    db: DBSession = Depends(get_db, scope="function"),
):
    data = patient_fields(body)
    identifier = str(body.id)
    created = db.scalar(
        insert_into(db, m.Patient)
        .values(id=identifier, clinic_id=user.clinic_id, **data)
        .on_conflict_do_nothing()
        .returning(m.Patient.id)
    )
    patient = db.get(m.Patient, identifier)
    if not created:
        if patient and patient.clinic_id == user.clinic_id and holds(patient, data):
            return row(patient)
        raise HTTPException(
            409,
            "Este cadastro já foi salvo. Procure o paciente na lista para alterá-lo.",
        )
    audit(db, user, "patient.created", patient.id)
    db.commit()
    return row(patient)


@app.patch("/patients/{patient_id}", response_model=r.Patient)
def update_patient(
    patient_id: str,
    body: s.PatientUpdate,
    user: Actor = Depends(current_user),
    db: DBSession = Depends(get_db, scope="function"),
):
    patient = active_patient_for(db, patient_id, user, lock=True)
    data = patient_fields(body)
    if (
        body.expected_revision is not None
        and body.expected_revision != row(patient)["revision"]
    ):
        # A resposta se perdeu e a tela repetiu o que já está salvo.
        if holds(patient, data):
            return row(patient)
        raise HTTPException(
            409, "Paciente alterado em outra janela. Reabra o cadastro antes de salvar."
        )
    for field, value in data.items():
        setattr(patient, field, value)
    audit(db, user, "patient.updated", patient.id)
    db.commit()
    return row(patient)


@app.post("/patients/{patient_id}/archive", response_model=r.Patient)
def archive_patient(
    patient_id: str,
    body: s.PatientArchive,
    user: Actor = Depends(admin),
    db: DBSession = Depends(get_db, scope="function"),
):
    patient = patient_for(db, patient_id, user, lock=True)
    if bool(patient.archived_at) != body.archived:
        patient.archived_at = m.now() if body.archived else None
        action = "patient.archived" if body.archived else "patient.restored"
        audit(db, user, action, patient.id)
        db.commit()
    return row(patient)


@app.get("/patients/{patient_id}/assessments", response_model=list[r.AssessmentSummary])
def history(
    patient_id: str,
    user: Actor = Depends(current_user),
    db: DBSession = Depends(get_db, scope="function"),
):
    patient_for(db, patient_id, user)
    return [
        row(a)
        for a in db.scalars(
            select(m.Assessment)
            .where(
                m.Assessment.patient_id == patient_id,
                m.Assessment.clinic_id == user.clinic_id,
            )
            .order_by(m.Assessment.created_at.desc())
        )
    ]


@app.post("/assessments", response_model=r.AssessmentSummary, status_code=201)
def create_assessment(
    body: s.AssessmentInput,
    user: Actor = Depends(current_user),
    db: DBSession = Depends(get_db, scope="function"),
):
    active_patient_for(db, body.patient_id, user)
    assessment = m.Assessment(
        clinic_id=user.clinic_id, created_by=user.id, **body.model_dump()
    )
    db.add(assessment)
    db.flush()
    audit(db, user, "assessment.created", assessment.id)
    db.commit()
    return row(assessment)


@app.get("/assessments/{assessment_id}", response_model=r.Assessment)
def get_assessment(
    assessment_id: str,
    user: Actor = Depends(current_user),
    db: DBSession = Depends(get_db, scope="function"),
):
    return assessment_result(db, assessment_for(db, assessment_id, user))


@app.get("/analyses/{analysis_id}/series", response_model=list[r.Frame])
def get_analysis_series(
    analysis_id: str,
    user: Actor = Depends(current_user),
    db: DBSession = Depends(get_db, scope="function"),
):
    analysis = db.get(m.Analysis, analysis_id)
    if not analysis:
        raise HTTPException(404, "Análise não encontrada.")
    assessment_for(db, analysis.assessment_id, user)
    return analysis_series(db, analysis.id)


@app.patch("/assessments/{assessment_id}", response_model=r.Assessment)
def update_assessment(
    assessment_id: str,
    body: s.AssessmentUpdate,
    user: Actor = Depends(current_user),
    db: DBSession = Depends(get_db, scope="function"),
):
    assessment = assessment_for(db, assessment_id, user, lock=True)
    if assessment.status == "completed":
        raise HTTPException(
            409, "Avaliação concluída é imutável. Crie um acompanhamento."
        )
    for field in ("notes", "conclusion"):
        expected = getattr(body, "expected_" + field)
        current = getattr(assessment, field)
        # Igual ao que já está salvo: a resposta se perdeu e a tela repetiu.
        repeated = field in body.model_fields_set and current == getattr(body, field)
        if expected is not None and expected != current and not repeated:
            raise HTTPException(
                409,
                "Observações alteradas em outra janela. Reabra a avaliação antes de salvar.",
            )
    if body.status == "completed":
        if db.scalar(
            select(m.AssessmentProtocol.id).where(
                m.AssessmentProtocol.assessment_id == assessment.id
            )
        ):
            raise HTTPException(
                409, "Conclua pelo roteiro do protocolo, após revisar todas as etapas."
            )
        if db.scalar(
            select(m.ProcessingJob).where(
                m.ProcessingJob.assessment_id == assessment.id,
                m.ProcessingJob.state.in_(["pending", "running"]),
            )
        ):
            raise HTTPException(
                409, "Aguarde ou cancele o processamento de vídeo antes de concluir."
            )
        findings = db.scalars(
            select(m.AttentionFinding)
            .join(m.Analysis)
            .where(m.Analysis.assessment_id == assessment.id)
        ).all()
        if not findings or any(
            finding.state in ("needs_review", "detected") for finding in findings
        ):
            raise HTTPException(
                409, "Revise todos os registros de medida antes de concluir."
            )
        conclusion = (
            body.conclusion
            if "conclusion" in body.model_fields_set
            else assessment.conclusion
        )
        if not conclusion:
            raise HTTPException(
                422, "Escreva a conclusão profissional antes de concluir."
            )
    for key, value in body.model_dump(
        exclude_unset=True, exclude={"expected_notes", "expected_conclusion"}
    ).items():
        setattr(assessment, key, value)
    audit(db, user, "assessment.updated", assessment.id)
    db.commit()
    return assessment_result(db, assessment)


@app.post("/assessments/{assessment_id}/media", response_model=r.Media, status_code=201)
async def upload(
    assessment_id: str,
    file: UploadFile = File(...),
    view: Literal["anterior", "posterior", "lateral_right", "lateral_left"] = Form(...),
    user: Actor = Depends(current_user),
    db: DBSession = Depends(get_db, scope="function"),
):
    assessment = assessment_for(db, assessment_id, user)
    if assessment.status == "completed":
        raise HTTPException(409, "Avaliação concluída.")
    if db.scalar(
        select(m.AssessmentProtocol.id).where(
            m.AssessmentProtocol.assessment_id == assessment.id
        )
    ):
        raise HTTPException(
            409, "Abra a etapa de captura do protocolo para enviar mídia."
        )
    if assessment.mode == "video":
        raise HTTPException(422, "Use upload de vídeo para este protocolo.")
    data = await file.read(settings().max_upload_bytes + 1)
    await file.close()
    if len(data) > settings().max_upload_bytes:
        raise HTTPException(413, "Arquivo excede 20 MB.")
    normalized, width, height = normalize_image(data)
    storage = get_storage()
    key, sha = storage.put(
        normalized, prefix=media_prefix(db.get(m.Clinic, user.clinic_id))
    )
    try:
        media = m.AssessmentMedia(
            assessment_id=assessment.id,
            owner_id=user.id,
            storage_key=key,
            sha256=sha,
            mime="image/jpeg",
            size=len(normalized),
            width=width,
            height=height,
            view=view,
        )
        db.add(media)
        db.flush()
        audit(db, user, "media.uploaded", media.id)
        db.commit()
    except Exception:
        db.rollback()
        storage.delete(key)
        raise
    result = row(media)
    result.pop("storage_key")
    return result


@app.get("/media/{media_id}")
def media_file(
    media_id: str,
    user: Actor = Depends(current_user),
    db: DBSession = Depends(get_db, scope="function"),
):
    media = db.get(m.AssessmentMedia, media_id)
    if not media:
        raise HTTPException(404, "Mídia não encontrada.")
    assessment_for(db, media.assessment_id, user)
    storage = get_storage()
    try:
        path = storage.verified_path(media.storage_key, media.sha256, media.size)
    except Exception:
        storage.close()
        raise
    if not path.is_file():
        raise HTTPException(404, "Arquivo indisponível no armazenamento.")
    return FileResponse(
        path,
        media_type=media.mime,
        headers={"Content-Disposition": "inline"},
        background=BackgroundTask(storage.close),
    )


@app.post(
    "/assessments/{assessment_id}/analyze", response_model=r.Assessment, status_code=201
)
def process(
    assessment_id: str,
    body: s.AnalyzeInput,
    user: Actor = Depends(current_user),
    db: DBSession = Depends(get_db, scope="function"),
):
    analyze(db, assessment_id, body, user)
    return assessment_result(db, assessment_for(db, assessment_id, user))


@app.post("/findings/{finding_id}/review", response_model=r.ReviewedFinding)
def review(
    finding_id: str,
    body: s.ReviewInput,
    user: Actor = Depends(current_user),
    db: DBSession = Depends(get_db, scope="function"),
):
    finding = db.get(m.AttentionFinding, finding_id)
    if not finding:
        raise HTTPException(404, "Registro não encontrado.")
    analysis = db.get(m.Analysis, finding.analysis_id)
    assessment = assessment_for(db, analysis.assessment_id, user, lock=True)
    if assessment.status == "completed":
        raise HTTPException(409, "Avaliação concluída.")
    finding.state = body.state
    db.add(
        m.ProfessionalReview(
            finding_id=finding.id, reviewer_id=user.id, **body.model_dump()
        )
    )
    audit(db, user, "finding.reviewed", finding.id)
    db.commit()
    return row(finding)


def compact_report_snapshot(snapshot):
    compacted = set()

    def compact_analysis(analysis):
        identifier = analysis.get("id")
        if identifier in compacted:
            return
        if identifier:
            compacted.add(identifier)
        frames = analysis.get("frames", [])
        analysis["frame_count"] = len(frames)
        analysis["frames"] = []
        if frames:
            analysis["series_deferred"] = True

    for analysis in snapshot["assessment"].get("analyses", []):
        compact_analysis(analysis)
    for child in snapshot.get("protocol_children", []):
        for analysis in child.get("analyses", []):
            compact_analysis(analysis)
    return snapshot


@app.get("/assessments/{assessment_id}/report")
def report(
    assessment_id: str,
    compare_to: str | None = None,
    analysis_id: str | None = None,
    user: Actor = Depends(current_user),
    db: DBSession = Depends(get_db, scope="function"),
):
    # Um colega pode revisar enquanto o PDF é montado: o laudo não mistura versões.
    one_moment(db)
    assessment = assessment_for(db, assessment_id, user)
    patient = patient_for(db, assessment.patient_id, user)
    snapshot = {
        "is_demo": db.get(m.Clinic, user.clinic_id).is_demo,
        "assessment": assessment_result(db, assessment, include_video_series=True),
        "patient": row(patient),
        "professional": db.get(m.User, assessment.created_by).name,
    }
    if snapshot["assessment"].get("assessment_protocol"):
        children = []
        for step in snapshot["assessment"]["assessment_protocol"]["steps"]:
            if step["child_assessment_id"]:
                child = assessment_for(db, step["child_assessment_id"], user)
                child_result = assessment_result(db, child, include_video_series=True)
                children.append(child_result)
                snapshot["assessment"]["analyses"].extend(child_result["analyses"])
        snapshot["protocol_children"] = children
    if compare_to:
        target = db.get(m.Analysis, analysis_id) if analysis_id else None
        if not target or target.assessment_id != assessment.id:
            raise HTTPException(
                422, "Selecione uma análise desta avaliação para comparar."
            )
        comparison = compare(db, user, compare_to, analysis_id)
        if not comparison["comparable"]:
            raise HTTPException(
                422, "Capturas incompatíveis: " + ", ".join(comparison["reasons"])
            )
        prior = db.get(m.Analysis, compare_to)
        snapshot["comparison"] = {
            **comparison,
            "analysis_a": compare_to,
            "analysis_b": analysis_id,
            "date_a": db.get(m.Assessment, prior.assessment_id).created_at.isoformat(),
            "date_b": assessment.created_at.isoformat(),
        }
    pdf = make_pdf(snapshot, db)
    db.commit()  # Fim da leitura: gravar com ela aberta falharia se algo mudou.
    record = m.Report(
        assessment_id=assessment.id,
        created_by=user.id,
        sha256=hashlib.sha256(pdf).hexdigest(),
        snapshot=compact_report_snapshot(snapshot),
    )
    db.add(record)
    db.flush()
    audit(db, user, "report.generated", record.id)
    db.commit()
    filename = report_filename(patient.name, assessment.created_at.isoformat())
    return Response(
        pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.get("/settings/rules", response_model=r.Content)
def rules(user: Actor = Depends(current_user)):
    return RULESET


@app.get("/admin/audit", response_model=list[r.AuditEntry])
def audit_log(
    user: Actor = Depends(admin), db: DBSession = Depends(get_db, scope="function")
):
    return [
        row(item)
        for item in db.scalars(
            select(m.AuditLog)
            .where(
                m.AuditLog.clinic_id == user.clinic_id,
                ~m.AuditLog.action.like("platform.%"),
            )
            .order_by(m.AuditLog.created_at.desc())
            .limit(200)
        )
    ]
