"""O vigia avisa uma vez, lembra por dia, conta quando resolve e não se cala."""

import socket
import ssl
import subprocess
import threading
from collections import namedtuple
from datetime import timedelta
from pathlib import Path
from types import SimpleNamespace

import httpx
import pytest
from sqlalchemy.exc import OperationalError

from app import models as m
from app import watch as w
from app.core.failure_count import counting
from app.core.log import failure

MINUTE = timedelta(minutes=1)


@pytest.fixture(autouse=True)
def configured(db, monkeypatch, tmp_path):
    config = w.WatchSettings(
        alert_emails="a@kinua.test, b@kinua.test",
        alert_ping_url="https://sinal.test/x",
        watch_url="http://site.test/api/health/ready",
        watch_backup_dir=str(tmp_path),
    )
    monkeypatch.setattr(w, "config", lambda: config)
    monkeypatch.setattr(w.settings(), "smtp_host", "correio")
    monkeypatch.setattr(w, "SessionLocal", db.app_sessions)
    monkeypatch.setattr("app.core.failure_count.SessionLocal", db.app_sessions)
    return config


@pytest.fixture
def sent(monkeypatch):
    messages = []
    monkeypatch.setattr(w, "deliver", messages.append)
    return messages


@pytest.fixture
def pings(monkeypatch):
    urls = []

    def get(url, **_):
        urls.append(url)
        return httpx.Response(200, request=httpx.Request("GET", url))

    monkeypatch.setattr(w.httpx, "get", get)
    return urls


@pytest.fixture
def clock(monkeypatch):
    time = SimpleNamespace(now=m.now())
    monkeypatch.setattr(m, "now", lambda: time.now)
    return time


def watching(wait=timedelta(0)):
    state = SimpleNamespace(detail=None)

    def probe():
        if isinstance(state.detail, Exception):
            raise state.detail
        return state.detail

    return state, w.Watch([w.Check("Disco enchendo", probe, "veja o disco", wait)])


def test_one_alert_one_reminder_a_day_and_the_end(sent, pings, clock):
    state, watch = watching(wait=3 * MINUTE)
    state.detail = "81% do disco em uso."
    for _ in range(3):
        watch.turn()
        clock.now += MINUTE
    assert sent == []  # Ainda pode ser passageiro.
    for _ in range(5):
        watch.turn()
        clock.now += MINUTE
    (alert,) = sent
    assert alert["Subject"] == "KINUA: Disco enchendo"
    assert alert["To"] == "a@kinua.test, b@kinua.test"
    assert "81% do disco" in alert.get_content()
    assert "veja o disco" in alert.get_content()

    clock.now += timedelta(days=1)
    watch.turn()
    assert len(sent) == 2
    state.detail = None
    watch.turn()
    watch.turn()
    assert [x["Subject"] for x in sent[2:]] == ["KINUA: Resolvido: Disco enchendo"]


def test_a_short_problem_bothers_nobody(sent, pings, clock):
    state, watch = watching(wait=3 * MINUTE)
    for detail in ("lento", None, "lento", None):
        state.detail = detail
        watch.turn()
        clock.now += 2 * MINUTE
    assert sent == [] and watch.open == {}


@pytest.mark.parametrize(
    "error", [OperationalError("", {}, Exception()), KeyError("defeito")]
)
def test_not_knowing_does_not_mean_solved(sent, pings, clock, error):
    state, watch = watching()
    state.detail = "cheio"
    watch.turn()
    state.detail = error
    watch.turn()
    assert len(sent) == 1 and watch.open


def test_when_email_fails_the_outside_service_notices(monkeypatch, pings, clock, sent):
    def broken(_message):
        raise OSError

    state, watch = watching()
    watch.turn()
    watch.turn()
    assert len(pings) == 1  # Um sinal a cada 5 minutos.

    monkeypatch.setattr(w, "deliver", broken)
    state.detail = "cheio"
    clock.now += 10 * MINUTE
    watch.turn()
    assert len(pings) == 1

    monkeypatch.setattr(w, "deliver", sent.append)
    watch.turn()
    assert len(pings) == 2 and len(sent) == 1


def test_several_problems_travel_together(sent, pings):
    checks = [w.Check(title, lambda: "x", "y") for title in ("Um", "Dois")]
    w.Watch(checks).turn()
    assert [message["Subject"] for message in sent] == ["KINUA: 2 avisos"]


def test_without_recipients_the_alert_stays_in_the_log(configured, sent, logged):
    configured.alert_emails = configured.alert_ping_url = ""
    state, watch = watching()
    state.detail = "cheio"
    watch.turn()
    watch.turn()
    assert sent == [] and [line["event"] for line in logged()] == ["alert"]


def test_system(monkeypatch):
    def answer(status):
        def get(*_, **__):
            if status:
                return httpx.Response(status)
            raise httpx.ConnectError("fora")

        monkeypatch.setattr(w.httpx, "get", get)
        return w.system()

    assert answer(200) is None
    assert "503" in answer(503)
    assert "não respondeu" in answer(None)


@pytest.mark.parametrize("days, words", [(60, None), (5, "vence em 4 dias")])
def test_certificate(configured, tmp_path, days, words):
    key, certificate = tmp_path / "k.pem", tmp_path / "c.pem"
    subprocess.run(
        ["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes"]
        + ["-days", str(days), "-subj", "/CN=kinua.teste"]
        + ["-keyout", key, "-out", certificate],
        check=True,
        capture_output=True,
    )
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(certificate, key)
    # O vigia só lê o certificado e desliga. Sem isto, o servidor ainda mandava
    # dados de retomada da conexão e às vezes encontrava o outro lado fechado.
    context.num_tickets = 0
    with socket.create_server(("127.0.0.1", 0)) as server:

        def serve():
            plain, _ = server.accept()
            with context.wrap_socket(plain, server_side=True) as secure:
                secure.recv(1)

        thread = threading.Thread(target=serve)
        thread.start()
        configured.watch_entry = f"127.0.0.1:{server.getsockname()[1]}"
        configured.kinua_host = "kinua.teste"
        found = w.entry()
        thread.join()
    assert found is None if words is None else words in found
    assert "não respondeu" in w.entry()


def test_worker(db):
    assert "nenhum sinal" in w.worker()
    with db() as session:
        session.add(m.Pulse(part="videos", seen_at=m.now()))
        session.add(m.Pulse(part="emails", seen_at=m.now() - 9 * MINUTE))
        session.commit()
    assert w.worker() == "Fila de e-mails sem sinal há 9 min."


def test_emails(db, clock):
    with db() as session:
        # Desistiu: endereço errado não é problema do servidor.
        given_up = m.Email(kind="password_reset", user_id="user-1")
        session.add(given_up)
        session.flush()
        given_up.next_attempt_at = None
        session.commit()
    clock.now += timedelta(hours=2)
    assert w.emails() is None
    with db() as session:
        session.add(
            m.Email(
                kind="password_reset",
                user_id="user-2",
                created_at=clock.now - timedelta(hours=2),
            )
        )
        session.commit()
    assert w.emails().startswith("1 e-mail")


def test_failures_are_counted_without_details(db):
    with counting(background=False):
        for _ in range(9):
            failure("request_failed", ValueError("Paciente Sigiloso"))
        failure("email_not_sent", None, level=30)  # Aviso não conta.
    assert w.failures() is None
    with counting(background=False):
        failure("video_failed", None)
    assert w.failures() == (
        "Nos últimos 10 minutos: 9 × request_failed, 1 × video_failed"
    )


def test_counting_never_waits_for_the_database(monkeypatch):
    released = threading.Event()

    def stuck():
        released.wait(5)
        raise OperationalError("", {}, Exception())

    monkeypatch.setattr("app.core.failure_count.SessionLocal", stuck)
    with counting() as counter:
        for _ in range(300):
            failure("request_failed", None)
        assert counter.waiting.full()
        released.set()


def test_disk(monkeypatch):
    usage = namedtuple("usage", "total used free")
    monkeypatch.setattr(w.shutil, "disk_usage", lambda _: usage(100e9, 0, 15e9))
    assert w.disk() == "85% do disco em uso, 15 GB livres."
    monkeypatch.setattr(w.shutil, "disk_usage", lambda _: usage(100e9, 0, 50e9))
    assert w.disk() is None


def test_backup(configured, tmp_path):
    assert "Nenhuma cópia" in w.backup()
    last = tmp_path / "last-success"
    last.write_text(f"{int(m.now().timestamp())}\n")
    assert w.backup() is None
    last.write_text(f"{int(m.now().timestamp()) - 30 * 3600}\n")
    assert w.backup() == "Última cópia há 30 h."
    configured.backup_every_hours = 48
    assert w.backup() is None
    configured.watch_backup_dir = ""
    assert w.backup() is None and w.drill() is None


def test_restore_drill(tmp_path):
    assert w.drill() is None  # Ainda sem cópia: quem avisa é o de backup.
    now = int(m.now().timestamp())
    (tmp_path / "last-success").write_text(str(now))
    assert "Nenhuma restauração" in w.drill()
    (tmp_path / "last-drill").write_text(str(now))
    assert w.drill() is None
    (tmp_path / "last-drill").write_text(str(now - 40 * 86400))
    assert w.drill().endswith("há 40 dias.")


def test_trial_message(configured, monkeypatch, sent, capsys):
    monkeypatch.setattr("sys.argv", ["watch", "--test"])
    w.main()
    assert sent[0]["Subject"] == "KINUA: aviso de teste"
    configured.alert_emails = ""
    with pytest.raises(SystemExit):
        w.main()


def test_every_alert_has_its_steps_in_the_guide():
    guide = Path(__file__).parents[2] / "docs" / "avisos.md"
    titles = [
        line.removeprefix("## ")
        for line in guide.read_text(encoding="utf-8").splitlines()
        if line.startswith("## ")
    ]
    assert [check.title for check in w.CHECKS] == titles[: len(w.CHECKS)]
