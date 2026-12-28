"""O que cada rota devolve. Campo que não está aqui não sai do servidor.

Nome da tabela não é contrato: as rotas montam a resposta a partir das linhas do
banco, e estes modelos escolhem o que vai para o navegador.
"""

from datetime import datetime
from typing import Annotated, Any

from pydantic import BaseModel, BeforeValidator

# Conteúdo escrito pela análise ou pelo catálogo de protocolos. Passa como foi
# gravado: aqui não se muda nem se completa resultado de análise.
Content = dict[str, Any]
# Data e hora em texto, com o fuso.
Moment = Annotated[
    str, BeforeValidator(lambda at: at.isoformat() if isinstance(at, datetime) else at)
]


class Ok(BaseModel):
    ok: bool


class Health(BaseModel):
    status: str
    service: str
    version: str


class Version(BaseModel):
    app_version: str
    release: str


# Conta e acesso


class LoggedIn(BaseModel):
    id: str
    name: str
    role: str | None


class ClinicChoice(BaseModel):
    id: str
    name: str
    role: str
    invite: bool


class Ending(BaseModel):
    seconds_left: int
    renewable: bool


class Device(BaseModel):
    id: str
    device: str
    created_at: Moment
    last_seen_at: Moment
    current: bool


class Me(BaseModel):
    id: str
    name: str
    email: str
    role: str | None
    clinic_id: str | None
    clinic_name: str | None
    is_demo: bool
    clinics: list[ClinicChoice]
    # Preenchido só nos últimos minutos da sessão.
    ending: Ending | None


class Invite(BaseModel):
    clinic: str
    email: str
    name: str


class ResetOwner(BaseModel):
    email: str


class TwoFactorStatus(BaseModel):
    enabled: bool
    recovery_codes_left: int


class QrCode(BaseModel):
    size: int
    path: str


class TwoFactorSetup(BaseModel):
    secret: str
    uri: str
    qr: QrCode


class RecoveryCodes(BaseModel):
    recovery_codes: list[str]


class Access(BaseModel):
    allowed: bool
    code: str | None
    plan: str | None
    is_demo: bool
    expires_at: Moment | None
    days_remaining: int | None


class Member(BaseModel):
    id: str
    name: str
    email: str
    role: str
    clinic_id: str
    is_active: bool
    access_starts_at: Moment | None
    access_expires_at: Moment | None
    suspension_reason: str | None
    last_login_at: Moment | None
    two_factor: bool
    access: Access


class Clinic(BaseModel):
    id: str
    name: str
    is_demo: bool
    is_active: bool
    plan_code: str
    subscription_status: str
    access_starts_at: Moment | None
    access_expires_at: Moment | None
    max_users: int | None
    access: Access


class PlatformStats(BaseModel):
    clinics: int
    total_clinics: int
    production_clinics: int
    demo_clinics: int
    active_clinics: int
    expired_subscriptions: int
    expiring_7: int
    expiring_30: int
    active_users: int
    suspended_users: int
    expired_users: int


class AuditEntry(BaseModel):
    id: str
    action: str
    actor_id: str
    resource_id: str
    created_at: Moment
    changes: Content | None


# Pacientes e avaliações


class Patient(BaseModel):
    id: str
    name: str
    birth_date: str
    archived_at: Moment | None
    revision: str
    details: dict[str, str | int | float | None]


class PatientPage(BaseModel):
    items: list[Patient]
    total: int


class AssessmentSummary(BaseModel):
    id: str
    patient_id: str
    kind: str
    mode: str
    protocol: str
    side: str
    status: str
    notes: str
    conclusion: str
    created_at: Moment


class RecentAssessment(AssessmentSummary):
    patient_name: str


class Dashboard(BaseModel):
    patients: int
    assessments: int
    pending: int
    last_30_days: int
    recent: list[RecentAssessment]


class Landmark(BaseModel):
    name: str
    x: float
    y: float
    z: float | None
    visibility: float


class Frame(BaseModel):
    frame_index: int
    timestamp_ms: float
    phase: str
    measurements: Content
    landmarks: list[Landmark]


class Measurement(BaseModel):
    key: str
    label: str
    value: float | None
    unit: str
    confidence: float
    details: Content


class SavedMeasurement(Measurement):
    id: str


class ROMPreviewResult(BaseModel):
    measurements: list[Measurement]
    quality: Content


class ROMRecord(BaseModel):
    id: str
    analysis_id: str
    movement: str
    side: str
    minimum: float
    maximum: float
    excursion: float
    peak_value: float
    peak_frame_index: int
    peak_timestamp_ms: float
    confidence: float
    details: Content


class ROMHistoryRecord(ROMRecord):
    assessment_id: str
    created_at: Moment
    view: str
    provider_version: str
    engine_version: str
    fps: float | None
    review_state: str


class ROMSession(BaseModel):
    movement: str
    version: str
    definition: Content


class Review(BaseModel):
    note: str
    state: str
    created_at: Moment


class ReviewedFinding(BaseModel):
    id: str
    region: str
    side: str
    severity: str
    state: str
    description: str
    confidence: float
    explanation: Content


class Finding(ReviewedFinding):
    reviews: list[Review]


class Media(BaseModel):
    id: str
    view: str
    mime: str
    width: int
    height: int


class Job(BaseModel):
    id: str
    media_id: str
    state: str
    progress: float
    error: str
    updated_at: Moment
    options: Content


class JobState(BaseModel):
    state: str


class Analysis(BaseModel):
    id: str
    media_id: str
    provider: str
    provider_version: str
    biomechanics_version: str
    rules_version: str
    created_at: Moment
    quality: Content
    motion: Content
    media: Media
    measurements: list[SavedMeasurement]
    rom_measurements: list[ROMRecord]
    findings: list[Finding]
    frames: list[Frame]
    series_deferred: bool


# Protocolos


class StepChild(BaseModel):
    id: str
    status: str


class ProtocolStep(BaseModel):
    id: str
    step_key: str
    state: str
    revision: int
    result: str
    note: str
    started_at: Moment | None
    completed_at: Moment | None
    child_assessment_id: str | None
    child: StepChild | None
    definition: Content


class ProtocolRun(BaseModel):
    id: str
    assessment_id: str
    snapshot: Content
    steps: list[ProtocolStep]


class ProtocolCategory(BaseModel):
    id: str
    name: str


class Protocol(BaseModel):
    name: str
    category_id: str


class ProtocolVersion(BaseModel):
    id: str
    version: str
    definition: Content
    protocol: Protocol


class ProtocolCatalog(BaseModel):
    categories: list[ProtocolCategory]
    versions: list[ProtocolVersion]


class PendingAssessment(BaseModel):
    id: str
    patient_id: str


class PendingProtocol(BaseModel):
    assessment: PendingAssessment
    patient_name: str
    name: str
    version: str
    completed_steps: int
    total_steps: int


class Started(BaseModel):
    assessment_id: str


class Completed(Started):
    status: str


class Assessment(AssessmentSummary):
    """Avaliação aberta, com análises, processamentos e protocolo."""

    assessment_protocol: ProtocolRun | None
    protocol_parent_id: str | None
    rom_session: ROMSession | None
    jobs: list[Job]
    analyses: list[Analysis]


class ComparedMeasurement(BaseModel):
    key: str
    label: str
    unit: str
    a: float | None
    b: float | None
    difference: float | None
    reason: str | None
    statistic: str


class Comparison(BaseModel):
    comparable: bool
    reasons: list[str]
    notice: str = ""
    measurements: list[ComparedMeasurement]
