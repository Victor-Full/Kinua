import uuid
from datetime import date, datetime, timezone

from sqlalchemy import (
    ARRAY,
    JSON,
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from .core import search  # noqa: F401 -- função de busca usada em um índice
from .core.database import Base
from .core.guards import one_of

REVIEW_STATES = (
    "detected",
    "needs_review",
    "professional_confirmed",
    "professional_rejected",
)

# Campo de texto opcional: vazio, nunca nulo.
EMPTY = {"default": "", "server_default": ""}

# Ficha do paciente: a API entrega estes campos juntos, em `details`.
PATIENT_DETAILS = (
    "biological_sex",
    "phone",
    "email",
    "occupation",
    "sport",
    "dominance",
    "height_cm",
    "weight_kg",
    "notes",
    "history",
    "complaint",
)


def uid() -> str:
    return str(uuid.uuid4())


def now() -> datetime:
    return datetime.now(timezone.utc)


class Clinic(Base):
    is_demo: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false"
    )
    __tablename__ = "clinics"
    __table_args__ = (
        one_of(
            "clinics",
            "plan_code",
            "trial",
            "monthly",
            "quarterly",
            "annual",
            "custom",
            "lifetime",
        ),
        one_of(
            "clinics",
            "subscription_status",
            "trial",
            "active",
            "suspended",
            "expired",
            "cancelled",
        ),
        CheckConstraint("max_users >= 1", name="ck_clinics_max_users"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    name: Mapped[str] = mapped_column(String(160))

    is_active: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default="true"
    )
    access_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    suspended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    suspension_reason: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=now,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=now,
        onupdate=now,
        server_default=func.now(),
    )
    plan_code: Mapped[str] = mapped_column(
        String(20), default="custom", server_default="custom"
    )
    subscription_status: Mapped[str] = mapped_column(
        String(20), default="active", server_default="active"
    )
    access_starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    max_users: Mapped[int | None] = mapped_column(Integer)


class User(Base):
    """A pessoa. O que ela pode fazer em cada clínica fica em `ClinicMember`."""

    __tablename__ = "users"
    __table_args__ = (CheckConstraint("email = lower(email)", name="ck_users_email"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    email: Mapped[str] = mapped_column(String(254), unique=True)
    name: Mapped[str] = mapped_column(String(160))
    # Vazio: convidada que ainda não criou a senha. Não entra no sistema.
    password_hash: Mapped[str | None] = mapped_column(Text)
    # Segredo do aplicativo de códigos, cifrado. Vazio: verificação desligada.
    totp_secret: Mapped[str | None] = mapped_column(Text)
    totp_pending: Mapped[str | None] = mapped_column(Text)
    # Período do último código aceito: o mesmo código não entra duas vezes.
    totp_last_step: Mapped[int | None] = mapped_column(BigInteger)
    # Número no conselho profissional (CREFITO).
    registration: Mapped[str] = mapped_column(String(80), default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=now,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=now,
        onupdate=now,
        server_default=func.now(),
    )
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ClinicMember(Base):
    """Vínculo de uma pessoa com uma clínica: perfil, prazos e suspensão."""

    __tablename__ = "clinic_members"
    __table_args__ = (
        UniqueConstraint("user_id", "clinic_id", name="uq_clinic_members_user_clinic"),
        one_of("clinic_members", "role", "admin", "physiotherapist", "platform_admin"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    clinic_id: Mapped[str] = mapped_column(ForeignKey("clinics.id"), index=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    role: Mapped[str] = mapped_column(String(20), default="physiotherapist")
    # Ninguém entra na clínica antes de aceitar o convite.
    invite_pending: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false"
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default="true"
    )
    access_starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    access_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    suspended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    suspension_reason: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=now,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=now,
        onupdate=now,
        server_default=func.now(),
    )


class Session(Base):
    __tablename__ = "sessions"
    __table_args__ = (Index("ix_sessions_expires_at", "expires_at"),)
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    # Clínica em uso. Vazio enquanto a pessoa ainda não escolheu.
    member_id: Mapped[str | None] = mapped_column(
        ForeignKey("clinic_members.id", ondelete="CASCADE"), index=True
    )
    # Nome público da sessão, para encerrar um aparelho sem conhecer o código.
    id: Mapped[str] = mapped_column(String(36), unique=True, default=uid)
    device: Mapped[str] = mapped_column(String(80), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    # Passou pela segunda etapa.
    verified: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false"
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class RecoveryCode(Base):
    """Código de reserva ainda não usado. Guarda só o hash."""

    __tablename__ = "recovery_codes"
    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    code_hash: Mapped[str] = mapped_column(String(64), primary_key=True)


class LoginAttempt(Base):
    __tablename__ = "login_attempts"
    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    count: Mapped[int] = mapped_column(Integer, default=0)
    window_start: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class AccountLink(Base):
    """Link de uso único enviado por e-mail. O banco só conhece o resumo dele."""

    __tablename__ = "account_links"
    __table_args__ = (one_of("account_links", "kind", "invite", "password_reset"),)
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    kind: Mapped[str] = mapped_column(String(20))
    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    member_id: Mapped[str | None] = mapped_column(
        ForeignKey("clinic_members.id", ondelete="CASCADE"), index=True
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class Email(Base):
    """Mensagem à espera de envio. Sai da tabela quando é entregue."""

    __tablename__ = "emails"
    __table_args__ = (
        one_of(
            "emails",
            "kind",
            "clinic_invite",
            "password_reset",
            "password_changed",
            "two_factor_enabled",
            "two_factor_released",
            "recovery_code_used",
        ),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    kind: Mapped[str] = mapped_column(String(30))
    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    # Só quando a mensagem é sobre uma clínica.
    member_id: Mapped[str | None] = mapped_column(
        ForeignKey("clinic_members.id", ondelete="CASCADE"), index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    # Vazio: o sistema desistiu de enviar.
    next_attempt_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), default=now, index=True
    )


class Patient(Base):
    __tablename__ = "patients"
    __table_args__ = (
        # Alvo da ligação com a avaliação, que exige a mesma clínica.
        UniqueConstraint("id", "clinic_id", name="uq_patients_id_clinic_id"),
        one_of("patients", "biological_sex", "", "female", "male", "intersex"),
        one_of("patients", "dominance", "", "right", "left", "both"),
        # Com `archived_at` no índice, contar a lista não abre nenhuma ficha.
        Index(
            "ix_patients_list",
            "clinic_id",
            text("created_at DESC"),
            "id",
            postgresql_include=["archived_at"],
        ),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    clinic_id: Mapped[str] = mapped_column(ForeignKey("clinics.id"))
    name: Mapped[str] = mapped_column(String(160))
    birth_date: Mapped[date] = mapped_column(Date)
    biological_sex: Mapped[str] = mapped_column(String(20), **EMPTY)
    dominance: Mapped[str] = mapped_column(String(20), **EMPTY)
    phone: Mapped[str] = mapped_column(String(40), **EMPTY)
    email: Mapped[str] = mapped_column(String(254), **EMPTY)
    occupation: Mapped[str] = mapped_column(String(160), **EMPTY)
    sport: Mapped[str] = mapped_column(String(160), **EMPTY)
    height_cm: Mapped[float | None] = mapped_column(Float)
    weight_kg: Mapped[float | None] = mapped_column(Float)
    notes: Mapped[str] = mapped_column(Text, **EMPTY)
    history: Mapped[str] = mapped_column(Text, **EMPTY)
    complaint: Mapped[str] = mapped_column(Text, **EMPTY)
    # Arquivado sai das listas e não recebe avaliação nova. Nada é apagado.
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Assessment(Base):
    __tablename__ = "assessments"
    __table_args__ = (
        # Paciente de uma clínica não entra em avaliação de outra.
        ForeignKeyConstraint(
            ["patient_id", "clinic_id"],
            ["patients.id", "patients.clinic_id"],
            name="fk_assessments_patient_same_clinic",
        ),
        one_of(
            "assessments",
            "kind",
            "postural",
            "functional",
            "movement",
            "sports",
            "followup",
        ),
        one_of("assessments", "mode", "photo", "camera", "video"),
        one_of("assessments", "side", "bilateral", "left", "right"),
        one_of("assessments", "status", "draft", "review", "completed"),
        Index(
            "ix_assessments_patient_clinic_created_at",
            "patient_id",
            "clinic_id",
            "created_at",
        ),
        Index("ix_assessments_clinic_created_at", "clinic_id", "created_at"),
        Index(
            "ix_assessments_pending",
            "clinic_id",
            postgresql_where=text("status <> 'completed'"),
            sqlite_where=text("status <> 'completed'"),
        ),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    clinic_id: Mapped[str] = mapped_column(ForeignKey("clinics.id"))
    patient_id: Mapped[str] = mapped_column(String(36))
    created_by: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    kind: Mapped[str] = mapped_column(String(40))
    mode: Mapped[str] = mapped_column(String(20))
    protocol: Mapped[str] = mapped_column(
        String(40), default="static", server_default="static"
    )
    side: Mapped[str] = mapped_column(
        String(20), default="bilateral", server_default="bilateral"
    )
    status: Mapped[str] = mapped_column(String(20), default="draft")
    notes: Mapped[str] = mapped_column(Text, default="")
    conclusion: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class AssessmentMedia(Base):
    __tablename__ = "assessment_media"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    assessment_id: Mapped[str] = mapped_column(ForeignKey("assessments.id"), index=True)
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    storage_key: Mapped[str] = mapped_column(String(100), unique=True)
    sha256: Mapped[str] = mapped_column(String(64))
    mime: Mapped[str] = mapped_column(String(80))
    size: Mapped[int] = mapped_column(Integer)
    width: Mapped[int] = mapped_column(Integer)
    height: Mapped[int] = mapped_column(Integer)
    view: Mapped[str] = mapped_column(String(20))
    metadata_json: Mapped[dict] = mapped_column(JSON, default=dict, server_default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Analysis(Base):
    __tablename__ = "analyses"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    assessment_id: Mapped[str] = mapped_column(ForeignKey("assessments.id"), index=True)
    media_id: Mapped[str] = mapped_column(
        ForeignKey("assessment_media.id"), unique=True
    )
    provider: Mapped[str] = mapped_column(String(100))
    provider_version: Mapped[str] = mapped_column(String(160))
    biomechanics_version: Mapped[str] = mapped_column(String(30))
    rules_version: Mapped[str] = mapped_column(String(30))
    quality: Mapped[dict] = mapped_column(JSON)
    motion: Mapped[dict] = mapped_column(JSON, default=dict, server_default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class PoseFrame(Base):
    __tablename__ = "pose_frames"
    __table_args__ = (
        UniqueConstraint("analysis_id", "frame_index"),
        CheckConstraint(
            "cardinality(points) IN (0, 132)", name="ck_pose_frames_points"
        ).ddl_if(dialect="postgresql"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    analysis_id: Mapped[str] = mapped_column(ForeignKey("analyses.id"))
    # Os 33 pontos do corpo do quadro. Ver app/pose_points.py.
    points: Mapped[list[float | None]] = mapped_column(
        ARRAY(Float).with_variant(JSON, "sqlite"), default=list, server_default="{}"
    )
    frame_index: Mapped[int] = mapped_column(Integer)
    timestamp_ms: Mapped[float] = mapped_column(Float)
    measurements: Mapped[dict] = mapped_column(JSON, default=dict, server_default="{}")
    phase: Mapped[str] = mapped_column(
        String(30), default="not_applicable", server_default="not_applicable"
    )
    quality: Mapped[dict] = mapped_column(JSON, default=dict, server_default="{}")


class ProcessingJob(Base):
    __tablename__ = "processing_jobs"
    __table_args__ = (
        one_of(
            "processing_jobs",
            "state",
            "pending",
            "running",
            "succeeded",
            "failed",
            "cancelled",
        ),
        Index("ix_processing_jobs_state_created_at", "state", "created_at"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    assessment_id: Mapped[str] = mapped_column(ForeignKey("assessments.id"), index=True)
    media_id: Mapped[str] = mapped_column(
        ForeignKey("assessment_media.id"), unique=True
    )
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    state: Mapped[str] = mapped_column(String(20), default="pending")
    run_token: Mapped[str | None] = mapped_column(String(36), nullable=True)
    progress: Mapped[float] = mapped_column(Float, default=0)
    options: Mapped[dict] = mapped_column(JSON)
    error: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class VideoTurn(Base):
    """Última vez que um vídeo de cada clínica foi processado: base do rodízio."""

    __tablename__ = "video_turns"
    clinic_id: Mapped[str] = mapped_column(ForeignKey("clinics.id"), primary_key=True)
    served_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Pulse(Base):
    """Último sinal de vida de cada parte do processador."""

    __tablename__ = "pulses"
    part: Mapped[str] = mapped_column(String(20), primary_key=True)
    seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class Failure(Base):
    """Falha recente do servidor: só o nome e a hora. Sai da tabela em um dia."""

    __tablename__ = "failures"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    event: Mapped[str] = mapped_column(String(40))
    at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now, index=True
    )


class BiomechanicalMeasurement(Base):
    __tablename__ = "biomechanical_measurements"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    analysis_id: Mapped[str] = mapped_column(ForeignKey("analyses.id"), index=True)
    key: Mapped[str] = mapped_column(String(60))
    label: Mapped[str] = mapped_column(String(160))
    value: Mapped[float | None] = mapped_column(Float, nullable=True)
    unit: Mapped[str] = mapped_column(String(20))
    confidence: Mapped[float] = mapped_column(Float)
    details: Mapped[dict] = mapped_column(JSON)


class ClinicalRule(Base):
    __tablename__ = "clinical_rules"
    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    version: Mapped[str] = mapped_column(String(30))
    definition: Mapped[dict] = mapped_column(JSON)


class AttentionFinding(Base):
    __tablename__ = "attention_findings"
    __table_args__ = (one_of("attention_findings", "state", *REVIEW_STATES),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    analysis_id: Mapped[str] = mapped_column(ForeignKey("analyses.id"), index=True)
    measurement_id: Mapped[str] = mapped_column(
        ForeignKey("biomechanical_measurements.id"), index=True
    )
    region: Mapped[str] = mapped_column(String(40))
    side: Mapped[str] = mapped_column(String(20))
    severity: Mapped[str] = mapped_column(String(20), default="informational")
    state: Mapped[str] = mapped_column(String(30), default="needs_review")
    description: Mapped[str] = mapped_column(Text)
    confidence: Mapped[float] = mapped_column(Float)
    explanation: Mapped[dict] = mapped_column(JSON)


class ProfessionalReview(Base):
    __tablename__ = "professional_reviews"
    __table_args__ = (one_of("professional_reviews", "state", *REVIEW_STATES),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    finding_id: Mapped[str] = mapped_column(
        ForeignKey("attention_findings.id"), index=True
    )
    reviewer_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    state: Mapped[str] = mapped_column(String(30))
    note: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Report(Base):
    __tablename__ = "reports"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    assessment_id: Mapped[str] = mapped_column(ForeignKey("assessments.id"), index=True)
    created_by: Mapped[str] = mapped_column(ForeignKey("users.id"))
    sha256: Mapped[str] = mapped_column(String(64))
    snapshot: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class AuditLog(Base):
    changes: Mapped[dict | None] = mapped_column(JSON)
    __tablename__ = "audit_logs"
    __table_args__ = (
        Index("ix_audit_logs_clinic_created_at", "clinic_id", "created_at"),
        Index(
            "ix_audit_logs_platform",
            text("created_at DESC"),
            postgresql_where=text("action LIKE 'platform.%'"),
            sqlite_where=text("action LIKE 'platform.%'"),
        ),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    clinic_id: Mapped[str] = mapped_column(ForeignKey("clinics.id"))
    actor_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    action: Mapped[str] = mapped_column(String(80))
    resource_id: Mapped[str] = mapped_column(String(80))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class ProtocolCategory(Base):
    __tablename__ = "protocol_categories"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    name: Mapped[str] = mapped_column(String(100))


class Protocol(Base):
    __tablename__ = "protocols"
    id: Mapped[str] = mapped_column(String(60), primary_key=True)
    category_id: Mapped[str] = mapped_column(ForeignKey("protocol_categories.id"))
    name: Mapped[str] = mapped_column(String(160))


class ProtocolVersion(Base):
    __tablename__ = "protocol_versions"
    __table_args__ = (UniqueConstraint("protocol_id", "version"),)
    id: Mapped[str] = mapped_column(String(100), primary_key=True)
    protocol_id: Mapped[str] = mapped_column(ForeignKey("protocols.id"))
    version: Mapped[str] = mapped_column(String(30))
    definition: Mapped[dict] = mapped_column(JSON)


class AssessmentProtocol(Base):
    __tablename__ = "assessment_protocols"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    assessment_id: Mapped[str] = mapped_column(
        ForeignKey("assessments.id"), unique=True
    )
    version_id: Mapped[str] = mapped_column(ForeignKey("protocol_versions.id"))
    snapshot: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class AssessmentStepResult(Base):
    __tablename__ = "assessment_step_results"
    __table_args__ = (
        UniqueConstraint("assessment_protocol_id", "step_key"),
        one_of(
            "assessment_step_results",
            "state",
            "not_started",
            "in_progress",
            "completed",
            "skipped",
        ),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    assessment_protocol_id: Mapped[str] = mapped_column(
        ForeignKey("assessment_protocols.id")
    )
    step_key: Mapped[str] = mapped_column(String(40))
    state: Mapped[str] = mapped_column(String(20), default="not_started")
    revision: Mapped[int] = mapped_column(Integer, default=0)
    result: Mapped[str] = mapped_column(Text, default="")
    note: Mapped[str] = mapped_column(Text, default="")
    child_assessment_id: Mapped[str | None] = mapped_column(
        ForeignKey("assessments.id"), unique=True, nullable=True
    )
    started_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    skipped_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    updated_by: Mapped[str | None] = mapped_column(
        ForeignKey("users.id"), nullable=True
    )
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class ROMSession(Base):
    __tablename__ = "rom_sessions"
    assessment_id: Mapped[str] = mapped_column(
        ForeignKey("assessments.id"), primary_key=True
    )
    movement: Mapped[str] = mapped_column(String(40))
    definition: Mapped[dict] = mapped_column(JSON)
    version: Mapped[str] = mapped_column(String(30))


class ROMMeasurement(Base):
    __tablename__ = "rom_measurements"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    analysis_id: Mapped[str] = mapped_column(ForeignKey("analyses.id"), index=True)
    measurement_id: Mapped[str] = mapped_column(
        ForeignKey("biomechanical_measurements.id"), unique=True
    )
    movement: Mapped[str] = mapped_column(String(40))
    side: Mapped[str] = mapped_column(String(20))
    minimum: Mapped[float] = mapped_column(Float)
    maximum: Mapped[float] = mapped_column(Float)
    excursion: Mapped[float] = mapped_column(Float)
    peak_value: Mapped[float] = mapped_column(Float)
    peak_frame_index: Mapped[int] = mapped_column(Integer)
    peak_timestamp_ms: Mapped[float] = mapped_column(Float)
    confidence: Mapped[float] = mapped_column(Float)
    details: Mapped[dict] = mapped_column(JSON)


class DemoMediaCleanup(Base):
    """Durable deletion outbox: object deletion occurs only after DB reset commits."""

    __tablename__ = "demo_media_cleanup"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    clinic_id: Mapped[str] = mapped_column(ForeignKey("clinics.id"), index=True)
    storage_key: Mapped[str] = mapped_column(String(100), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
