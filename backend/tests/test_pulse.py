"""O processador mostra que está vivo, e um defeito não o derruba."""

import os
import subprocess
import sys
import time
from datetime import timedelta

import pytest

from app import emails, jobs
from app import models as m
from app.core import pulse as p


@pytest.fixture(autouse=True)
def folder(tmp_path, monkeypatch, db):
    monkeypatch.setattr(p, "FOLDER", tmp_path)
    monkeypatch.setattr(p, "_last", {})
    monkeypatch.setattr("app.core.database.SessionLocal", db.app_sessions)
    return tmp_path


def test_each_part_leaves_its_mark(db, monkeypatch):
    assert p.silent() == ["videos"]
    p.pulse("videos")
    p.pulse("emails")
    assert p.silent() == []
    assert p.silent(time.time() + p.SILENCE + 1) == ["emails", "videos"]

    moment = m.now()
    monkeypatch.setattr(m, "now", lambda: moment + timedelta(minutes=2))
    p.pulse("videos")  # Cedo demais: não escreve de novo.
    p._last["emails"] -= p.EVERY
    p.pulse("emails")
    with db() as session:
        gap = (
            session.get(m.Pulse, "emails").seen_at
            - session.get(m.Pulse, "videos").seen_at
        )
    assert gap > timedelta(minutes=1)


@pytest.mark.parametrize("alive", [True, False])
def test_docker_check(folder, alive):
    if alive:
        (folder / "kinua-pulso-videos").touch()
    check = subprocess.run(
        [sys.executable, "-m", "app.core.pulse"],
        env={**os.environ, "TMPDIR": str(folder)},
        capture_output=True,
        text=True,
    )
    assert (check.returncode == 0) is alive
    assert ("videos" in check.stderr) is not alive


def test_the_queue_gives_a_sign_on_every_turn(monkeypatch):
    seen = []
    monkeypatch.setattr(jobs, "pulse", seen.append)
    monkeypatch.setattr(jobs, "claim", lambda: None)
    monkeypatch.setattr(jobs, "clean_up_hourly", lambda last: last)
    monkeypatch.setattr(jobs, "send_forever", lambda: None)
    monkeypatch.setattr(jobs.stopping, "wait", lambda _: None)
    monkeypatch.setattr("sys.argv", ["jobs", "--once"])
    jobs.main()
    assert seen == ["videos"]


def test_sending_survives_any_failure(monkeypatch, logged):
    class Enough(BaseException):
        pass

    turns = []

    def broken(_db):
        turns.append(1)
        raise KeyError("defeito")

    def rest(_seconds):
        if len(turns) == 2:
            raise Enough

    monkeypatch.setattr(emails.settings(), "smtp_host", "correio")
    monkeypatch.setattr(emails, "send_next", broken)
    monkeypatch.setattr(emails.time, "sleep", rest)
    with pytest.raises(Enough):
        emails.send_forever()
    assert [line["error"] for line in logged()] == ["KeyError", "KeyError"]
