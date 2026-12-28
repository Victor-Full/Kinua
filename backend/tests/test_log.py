"""Todo erro deixa rastro para nós e nenhum deixa dado de ninguém."""

import json
import logging
import re
import subprocess
import sys
from types import SimpleNamespace

import pytest
from sqlalchemy.exc import DataError, IntegrityError, OperationalError

from app import jobs
from app.core import log

SECRET = "Paciente Sigiloso"
CODE = re.compile(r"[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}")


def breaks(error):
    def broken(*_args, **_kwargs):
        raise error

    return broken


def test_unexpected_failure_gives_the_person_a_code_and_us_the_place(
    auth, monkeypatch, logged
):
    monkeypatch.setattr("app.main.row", breaks(RuntimeError(SECRET)))
    answer = auth.post("/patients", json={"name": SECRET, "birth_date": "1990-01-01"})
    (line,) = logged()
    assert answer.status_code == 500
    assert CODE.search(answer.json()["detail"])[0] == line["code"]
    assert answer.headers["cache-control"] == "no-store"
    assert line["event"] == "request_failed" and line["error"] == "RuntimeError"
    assert (line["method"], line["route"]) == ("POST", "/patients")
    assert any(step.startswith("main.py:") for step in line["at"])
    assert SECRET not in answer.text + json.dumps(line, ensure_ascii=False)


@pytest.mark.parametrize(
    "kind, status, event",
    [
        (OperationalError, 503, "database_unavailable"),
        (IntegrityError, 409, "write_conflict"),
        (DataError, 422, "invalid_data"),
    ],
)
def test_database_failure_is_recorded_without_the_values(
    auth, monkeypatch, logged, kind, status, event
):
    original = Exception(f"Key (name)=({SECRET}) already exists")
    original.sqlstate = "23505"
    original.diag = SimpleNamespace(constraint_name="uq_people")
    error = kind(f"INSERT {SECRET}", {"name": SECRET}, original)
    monkeypatch.setattr("app.main.row", breaks(error))
    answer = auth.post("/patients", json={"name": SECRET, "birth_date": "1990-01-01"})
    (line,) = logged()
    assert answer.status_code == status and line["event"] == event
    assert (line["sqlstate"], line["constraint"]) == ("23505", "uq_people")
    assert SECRET not in answer.text + json.dumps(line, ensure_ascii=False)


def test_failure_in_the_middle_of_an_answer_only_closes_it(logged):
    import asyncio

    from app.core.failures import UnexpectedFailure

    async def half(_scope, _receive, send):
        await send({"type": "http.response.start", "status": 200, "headers": []})
        raise RuntimeError(SECRET)

    sent = []

    async def send(message):
        sent.append(message["type"])

    scope = {"type": "http", "method": "GET"}
    asyncio.run(UnexpectedFailure(half)(scope, None, send))
    assert sent == ["http.response.start"]
    assert [line["route"] for line in logged()] == ["desconhecida"]


def test_libraries_never_write_their_values(logged):
    # A lista de senhas vazadas recebe um pedaço do resumo da senha no endereço.
    logging.getLogger("httpx").warning("HTTP Request: %s", SECRET)
    (line,) = logged()
    assert line["event"] == "HTTP Request: %s" and line["source"] == "httpx"


def test_a_process_that_crashes_leaves_one_clean_line():
    program = (
        "from app.core import log; log.setup(); log.setup()\n"
        "import logging; logging.getLogger('httpx').info('GET /range/ABCDE')\n"
        f"raise RuntimeError('{SECRET}')"
    )
    ended = subprocess.run(
        [sys.executable, "-c", program], capture_output=True, text=True
    )
    (line,) = map(json.loads, ended.stdout.splitlines())
    assert ended.returncode == 1 and ended.stderr == ""
    assert line["event"] == "process_crashed" and line["error"] == "RuntimeError"
    assert SECRET not in ended.stdout


def test_a_line_that_cannot_be_written_hides_the_original(capsys):
    record = logging.makeLogRecord({"name": "kinua", "msg": "%d", "args": (SECRET,)})
    output = log.Output()
    output.setFormatter(log.SafeJson())
    output.handle(record)
    written = capsys.readouterr()
    assert json.loads(written.out)["event"] == "log_failed"
    assert SECRET not in written.out + written.err


def test_cause_of_a_failure_is_named(logged):
    try:
        try:
            raise KeyError(SECRET)
        except KeyError as error:
            raise RuntimeError(SECRET) from error
    except RuntimeError as error:
        log.failure("anything", error)
    (line,) = logged()
    assert (line["error"], line["cause"]) == ("RuntimeError", "KeyError")


@pytest.mark.parametrize(
    "error, event, shown",
    [
        (ValueError("Vídeo truncado."), "video_refused", "Vídeo truncado."),
        (RuntimeError(SECRET), "video_failed", None),
    ],
)
def test_video_failure_keeps_the_reason(monkeypatch, logged, error, event, shown):
    told = []
    monkeypatch.setattr(sys, "argv", ["jobs", "--job", "job-1", "--token", "t"])
    monkeypatch.setattr(jobs, "process_job", breaks(error))
    monkeypatch.setattr(
        jobs, "fail", lambda _job, message, _token: told.append(message)
    )
    jobs.main()
    (line,) = logged()
    assert (line["event"], line["job"]) == (event, "job-1")
    assert told == [shown] if shown else line["code"] in told[0]
    assert SECRET not in told[0] + json.dumps(line, ensure_ascii=False)
