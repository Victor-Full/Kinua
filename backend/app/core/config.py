import base64
import binascii
import hashlib
from email.utils import parseaddr
from functools import lru_cache
from typing import Literal
from urllib.parse import urlsplit

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    app_mode: Literal["production", "demo", "development"] = "development"
    allow_demo_seed: bool = False
    environment: Literal["development", "production"] = "development"
    database_url: str = "sqlite:///./data/app.db"
    # Dono das tabelas: migração, carga inicial e backup. Vazio: o mesmo de DATABASE_URL.
    owner_database_url: str | None = None
    # Conexões por cópia do backend. A soma das cópias precisa caber no max_connections.
    db_connections: int = Field(default=15, ge=2, le=100)
    db_wait_seconds: float = Field(default=20, gt=0, le=120)
    db_lock_timeout_ms: int = Field(default=2000, ge=100)
    db_statement_timeout_ms: int = Field(default=30000, ge=1000)
    storage_backend: Literal["local", "s3"] = "local"
    s3_endpoint_url: str | None = None
    s3_region: str = "us-east-1"
    s3_bucket: str | None = None
    s3_access_key_id: str | None = None
    s3_secret_access_key: str | None = None
    storage_dir: str = "./data/media"
    allowed_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    secure_cookies: bool = False
    # Encerra depois deste tempo sem uso e, com uso ou não, no total de horas.
    session_idle_minutes: int = Field(default=120, ge=10, le=720)
    session_hours: int = Field(default=12, ge=1, le=24)
    max_upload_bytes: int = 20 * 1024 * 1024
    max_video_bytes: int = 100 * 1024 * 1024
    max_video_seconds: int = 60
    # Envio de e-mail. Sem `smtp_host`, as mensagens ficam na fila.
    smtp_host: str | None = None
    smtp_port: int = Field(default=587, ge=1, le=65535)
    smtp_user: str | None = None
    smtp_password: str | None = None
    smtp_security: Literal["starttls", "tls", "none"] = "starttls"
    mail_from: str = "KINUA <nao-responda@kinua.local>"
    # 32 bytes em base64: cifra o segredo da verificação em duas etapas.
    secrets_key: str | None = None
    require_two_factor: bool = True
    # Consulta uma lista pública de senhas vazadas. A senha nunca sai do servidor.
    check_leaked_passwords: bool = True
    pose_model_path: str = "./data/models/pose_landmarker_lite.task"

    @field_validator(
        "s3_endpoint_url",
        "s3_bucket",
        "s3_access_key_id",
        "s3_secret_access_key",
        "smtp_host",
        "smtp_user",
        "smtp_password",
        "secrets_key",
        mode="before",
    )
    @classmethod
    def empty_value(cls, value):
        return value or None

    @field_validator("database_url", "owner_database_url", mode="before")
    @classmethod
    def postgres_driver(cls, value):
        if isinstance(value, str):
            for prefix in ("postgresql://", "postgres://"):
                if value.startswith(prefix):
                    return "postgresql+psycopg://" + value[len(prefix) :]
        return value or None

    @model_validator(mode="after")
    def deployment_constraints(self):
        if self.storage_backend == "s3" and not all(
            [self.s3_bucket, self.s3_access_key_id, self.s3_secret_access_key]
        ):
            raise ValueError("Storage S3 exige bucket e credenciais do servidor.")
        if not self.origins or any("*" in origin for origin in self.origins):
            raise ValueError("Configure origens explícitas, sem wildcard.")
        for origin in self.origins:
            parts = urlsplit(origin)
            if (
                not parts.hostname
                or parts.username
                or parts.password
                or parts.query
                or parts.fragment
                or parts.path not in ("", "/")
            ):
                raise ValueError("Origem inválida: use somente esquema, host e porta.")
        if self.environment == "production":
            if not self.secure_cookies:
                raise ValueError("Produção exige SECURE_COOKIES=true.")
            if any(urlsplit(origin).scheme != "https" for origin in self.origins):
                raise ValueError("Produção exige todas as origens com HTTPS.")
            if not self.database_url.startswith("postgresql"):
                raise ValueError("Produção exige PostgreSQL.")
            if self.smtp_host and self.smtp_security == "none":
                raise ValueError("Produção exige e-mail com conexão criptografada.")
            if not self.secrets_key:
                raise ValueError("Produção exige SECRETS_KEY.")
            if not self.require_two_factor:
                raise ValueError("Produção exige a verificação em duas etapas.")
        if len(self.master_key) != 32:
            raise ValueError("SECRETS_KEY precisa ter 32 bytes em base64.")
        if not self.mail_domain:
            raise ValueError("MAIL_FROM precisa de um endereço, como a@exemplo.com.")
        return self

    @property
    def master_key(self) -> bytes:
        if not self.secrets_key:
            # Só para dados fictícios: a produção recusa a chave vazia.
            return hashlib.sha256(b"kinua-desenvolvimento").digest()
        try:
            return base64.b64decode(self.secrets_key, validate=True)
        except binascii.Error:
            return b""

    @property
    def mail_domain(self) -> str:
        return parseaddr(self.mail_from)[1].partition("@")[2]

    @property
    def public_url(self) -> str:
        """Endereço dos links nos e-mails. Nunca vem do pedido, que pode ser forjado."""
        return self.origins[0].rstrip("/")

    @property
    def owner_url(self) -> str:
        return self.owner_database_url or self.database_url

    @property
    def origins(self) -> list[str]:
        return [v.strip() for v in self.allowed_origins.split(",") if v.strip()]


@lru_cache
def settings() -> Settings:
    return Settings()
