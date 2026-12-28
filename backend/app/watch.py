"""Vigia: confere o sistema a cada minuto e avisa por e-mail o que pede ação.

    python -m app.watch            vigia sem parar
    python -m app.watch --test     manda um aviso de teste e sai

Os limites ficam todos aqui. Nenhum aviso leva dado de paciente ou de usuário.
"""

import argparse
import logging
import shutil
import socket
import ssl
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
from functools import lru_cache
from pathlib import Path

import httpx
from cryptography import x509
from pydantic_settings import BaseSettings
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError

from . import models as m
from .core.access import utc
from .core.config import settings
from .core.database import SessionLocal
from .core.isolation import use_worker
from .core.log import event, failure, setup
from .emails import deliver

GUIDE = "https://github.com/Victor-Full/Kinua/blob/main/docs/avisos.md"
TURN = 60
REMIND = timedelta(days=1)
PING = timedelta(minutes=5)

WORKER_SILENCE = timedelta(minutes=5)
VIDEO_WAIT = timedelta(minutes=30)
EMAIL_WAIT = timedelta(hours=1)
FAILURES, FAILURES_IN = 10, timedelta(minutes=10)
DISK_FULL = 0.80
BACKUP_SLACK = timedelta(hours=2)
DRILL_AGE = timedelta(days=35)
CERTIFICATE_LEFT = timedelta(days=14)


class WatchSettings(BaseSettings):
    """O que vigiar neste servidor. Vazio: a conferência não se aplica."""

    # Quem recebe, separado por vírgula.
    alert_emails: str = ""
    # Serviço externo que avisa se o servidor inteiro cair: recebe só um sinal vazio.
    alert_ping_url: str = ""
    # Passa pela tela, pela API e pelo banco de uma vez.
    watch_url: str = ""
    # Porta de entrada (servidor:porta) e o nome do site no certificado.
    watch_entry: str = ""
    kinua_host: str = ""
    # Pasta onde o backup anota a última cópia e a última restauração de teste.
    watch_backup_dir: str = ""
    backup_every_hours: int = 24

    @property
    def recipients(self) -> list[str]:
        return [v.strip() for v in self.alert_emails.split(",") if v.strip()]


@lru_cache
def config() -> WatchSettings:
    return WatchSettings()


def ago(moment: datetime) -> str:
    minutes = int((m.now() - utc(moment)).total_seconds() // 60)
    if minutes < 120:
        return f"{minutes} min"
    hours = minutes // 60
    return f"{hours} h" if hours < 72 else f"{hours // 24} dias"


# Cada conferência devolve o problema em uma frase, ou nada quando está tudo certo.


def system():
    if not config().watch_url:
        return None
    try:
        status = httpx.get(config().watch_url, timeout=10).status_code
    except httpx.HTTPError:
        return "O sistema não respondeu."
    return None if status == 200 else f"O sistema respondeu com erro {status}."


def entry():
    if not (config().watch_entry and config().kinua_host):
        return None
    host, _, port = config().watch_entry.partition(":")
    # Só lê a validade: quem confere se o certificado é confiável é o navegador.
    context = ssl.create_default_context()
    context.check_hostname, context.verify_mode = False, ssl.CERT_NONE
    try:
        with (
            socket.create_connection((host, int(port)), timeout=10) as plain,
            context.wrap_socket(plain, server_hostname=config().kinua_host) as secure,
        ):
            raw = secure.getpeercert(binary_form=True)
    except OSError:
        return "A porta de entrada (HTTPS) não respondeu."
    left = x509.load_der_x509_certificate(raw).not_valid_after_utc - datetime.now(UTC)
    if left > CERTIFICATE_LEFT:
        return None
    if left < timedelta(0):
        return "O certificado venceu, e o navegador recusa o site."
    return f"O certificado vence em {left.days} dias."


def worker():
    with SessionLocal() as db:
        seen = dict(db.execute(select(m.Pulse.part, m.Pulse.seen_at)).all())
    if "videos" not in seen:
        return "O processador ainda não deu nenhum sinal."
    names = {"videos": "vídeos", "emails": "e-mails"}
    late = [
        f"Fila de {names[part]} sem sinal há {ago(at)}."
        for part, at in seen.items()
        if m.now() - utc(at) > WORKER_SILENCE
    ]
    return " ".join(late) or None


def videos():
    with SessionLocal() as db:
        use_worker(db)
        count, oldest = db.execute(
            select(func.count(), func.min(m.ProcessingJob.created_at)).where(
                m.ProcessingJob.state == "pending"
            )
        ).one()
    if oldest and m.now() - utc(oldest) > VIDEO_WAIT:
        return f"{count} vídeo(s) na fila, o mais antigo há {ago(oldest)}."


def emails():
    with SessionLocal() as db:
        late = db.scalar(
            select(func.count()).where(
                m.Email.next_attempt_at.is_not(None),
                m.Email.created_at < m.now() - EMAIL_WAIT,
            )
        )
    return f"{late} e-mail(s) sem sair há mais de 1 hora." if late else None


def failures():
    with SessionLocal() as db:
        found = db.execute(
            select(m.Failure.event, func.count())
            .where(m.Failure.at > m.now() - FAILURES_IN)
            .group_by(m.Failure.event)
            .order_by(func.count().desc())
        ).all()
    if sum(count for _, count in found) < FAILURES:
        return None
    return "Nos últimos 10 minutos: " + ", ".join(f"{n} × {name}" for name, n in found)


def disk():
    usage = shutil.disk_usage(settings().storage_dir)
    used = 1 - usage.free / usage.total
    if used >= DISK_FULL:
        return f"{used:.0%} do disco em uso, {usage.free / 1e9:.0f} GB livres."


def noted(name: str) -> datetime | None:
    try:
        text = (Path(config().watch_backup_dir) / name).read_text()
        return datetime.fromtimestamp(int(text), UTC)
    except (OSError, ValueError):
        return None


def backup():
    if not config().watch_backup_dir:
        return None
    last = noted("last-success")
    if not last:
        return "Nenhuma cópia foi concluída neste servidor."
    allowed = timedelta(hours=config().backup_every_hours) + BACKUP_SLACK
    return f"Última cópia há {ago(last)}." if m.now() - last > allowed else None


def drill():
    if not (config().watch_backup_dir and noted("last-success")):
        return None  # Sem cópia, o aviso é o de cima.
    last = noted("last-drill")
    if not last:
        return "Nenhuma restauração de teste deu certo neste servidor."
    if m.now() - last > DRILL_AGE:
        return f"A última restauração de teste que deu certo foi há {ago(last)}."


@dataclass(frozen=True)
class Check:
    title: str
    probe: Callable[[], str | None]
    first_step: str
    # Quanto o problema precisa durar antes do aviso.
    wait: timedelta = timedelta(0)


CHECKS = (
    Check(
        "Sistema fora do ar",
        system,
        "docker compose ps, e veja qual serviço não está healthy",
        wait=timedelta(minutes=3),
    ),
    Check(
        "Endereço do site com problema",
        entry,
        "docker compose logs --tail 50 entrada, e a validade do certificado",
        wait=timedelta(minutes=3),
    ),
    Check("Processador parado", worker, "docker compose restart worker"),
    Check("Vídeos acumulados", videos, "docker compose logs --tail 50 worker"),
    Check("E-mails sem sair", emails, "docker compose logs worker | grep email_"),
    Check(
        "Muitos erros",
        failures,
        """docker compose logs --since 30m backend worker | grep '"level": "ERROR"'""",
    ),
    Check("Disco enchendo", disk, "docker system df"),
    Check(
        "Backup atrasado",
        backup,
        "docker compose logs --tail 50 backup",
        # Em um servidor novo, a primeira cópia leva um tempo.
        wait=timedelta(hours=1),
    ),
    Check(
        "Restauração de teste falhando",
        drill,
        "docker compose exec backup kinua-restore-drill --monthly",
        wait=timedelta(hours=3),
    ),
)


@dataclass
class Problem:
    detail: str
    since: datetime
    told_at: datetime | None = None


class Watch:
    """O que está com problema agora e o que já foi avisado."""

    def __init__(self, checks=CHECKS):
        self.checks = checks
        self.open: dict[str, Problem] = {}
        self.pinged_at: datetime | None = None

    def turn(self) -> None:
        now = m.now()
        news: list[tuple[Check, Problem]] = []
        solved: list[tuple[Check, Problem]] = []
        for check in self.checks:
            try:
                detail = check.probe()
            except SQLAlchemyError:
                continue  # Sem banco não dá para saber. "Sistema fora do ar" avisa.
            except Exception as error:
                failure("watch_check_failed", error, check=check.probe.__name__)
                continue
            problem = self.open.get(check.title)
            if not detail:
                if problem and problem.told_at:
                    solved.append((check, problem))
                else:
                    self.open.pop(check.title, None)
                continue
            if not problem:
                problem = self.open[check.title] = Problem(detail, now)
            problem.detail = detail
            due = problem.told_at + REMIND if problem.told_at else None
            if now >= (due or problem.since + check.wait):
                news.append((check, problem))
        if (news or solved) and not tell(news, solved):
            return  # Tenta de novo na próxima volta, e o serviço externo percebe.
        for _, problem in news:
            problem.told_at = now
        for check, _ in solved:
            del self.open[check.title]
        self.ping(now)

    def ping(self, now: datetime) -> None:
        url = config().alert_ping_url
        if not url or (self.pinged_at and now - self.pinged_at < PING):
            return
        try:
            httpx.get(url, timeout=10).raise_for_status()
            self.pinged_at = now
        except httpx.HTTPError as error:
            failure("watch_ping_failed", error, logging.WARNING)


def anchor(title: str) -> str:
    """O endereço que o GitHub dá a cada título do guia."""
    return title.lower().replace(" ", "-")


def write(news, solved) -> tuple[str, str]:
    titles = [check.title for check, _ in news or solved]
    subject = titles[0] if len(titles) == 1 else f"{len(titles)} avisos"
    if not news:
        subject = f"Resolvido: {subject}"
    parts = [
        f"{check.title.upper()}\n{problem.detail}\n"
        f"Desde {problem.since:%d/%m %H:%M} (UTC).\n"
        f"Comece por: {check.first_step}\n"
        f"Passo a passo: {GUIDE}#{anchor(check.title)}\n"
        for check, problem in news
    ]
    parts += [
        f"RESOLVIDO: {check.title}\nDurou {ago(problem.since)}.\n"
        for check, problem in solved
    ]
    return f"KINUA: {subject}", "\n".join(parts)


def send(subject: str, text: str) -> None:
    """Direto, sem a fila: ela depende do banco e do processador, que podem ter parado."""
    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = settings().mail_from
    message["To"] = ", ".join(config().recipients)
    message["Date"] = formatdate()
    message["Message-ID"] = make_msgid(domain=settings().mail_domain)
    message["Auto-Submitted"] = "auto-generated"
    message.set_content(f"{text}\nServidor: {settings().public_url}\n")
    deliver(message)


def tell(news, solved) -> bool:
    for check, problem in news:
        event("alert", logging.WARNING, title=check.title, detail=problem.detail)
    for check, _ in solved:
        event("alert_solved", title=check.title)
    if not (config().recipients and settings().smtp_host):
        return True  # Sem e-mail configurado, o aviso fica só no registro.
    try:
        send(*write(news, solved))
    except Exception as error:
        failure("alert_not_sent", error)
        return False
    return True


def main() -> None:
    setup()
    parser = argparse.ArgumentParser()
    parser.add_argument("--test", action="store_true")
    if parser.parse_args().test:
        if not (config().recipients and settings().smtp_host):
            raise SystemExit("Preencha ALERT_EMAILS e SMTP_HOST no .env.")
        send("KINUA: aviso de teste", "Os avisos do KINUA chegam neste endereço.\n")
        print("Aviso de teste enviado.")
        return
    if not config().recipients:
        event("alerts_only_in_log", logging.WARNING, reason="ALERT_EMAILS vazio")
    watch = Watch()
    while True:
        watch.turn()
        time.sleep(TURN)


if __name__ == "__main__":
    main()
