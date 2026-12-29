"""Duas coisas ao mesmo tempo, ou uma falha no pior momento.

Em todos os casos a pergunta é a mesma: sobra um resultado só, e coerente?
"""

import os
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, func, select
from sqlalchemy.exc import DBAPIError, OperationalError
from sqlalchemy.orm import sessionmaker

from app import jobs, main
from app import models as m
from app.accounts import new_account
from app.core.config import settings
from app.core.isolation import use_clinic
from app.core.security import hasher
from app.main import app
from tests.test_api import assessment, patient, upload
from tests.test_clinic_members import answer as answer_invite
from tests.test_clinic_members import invite, login
from tests.test_protocols_rom import pose, start
from tests.test_video import enqueue, setup_video

postgres = pytest.mark.skipif(
    not os.environ.get("TEST_DATABASE_URL"), reason="exige PostgreSQL"
)


def device(email=None):
    """Outro aparelho, com a própria sessão."""
    found = TestClient(
        app,
        headers={"X-Requested-With": "Biometria"},
        raise_server_exceptions=False,
    )
    if email:
        assert login(found, email).status_code == 200
    return found


def together(*tasks):
    """Todas começam no mesmo instante."""
    barrier = threading.Barrier(len(tasks))

    def run(task):
        barrier.wait(5)
        return task()

    with ThreadPoolExecutor(len(tasks)) as pool:
        return list(pool.map(run, tasks))


def count(db, model, *where):
    with db() as session:
        return session.scalar(select(func.count()).select_from(model).where(*where))


def files():
    root = Path(settings().storage_dir)
    return {path for path in root.rglob("*") if path.is_file()}


@pytest.fixture
def colleague(db):
    """Segundo administrador da clínica 1."""
    with db() as session:
        new_account(
            session,
            "clinic-1",
            identifier="user-3",
            name="Colega",
            email="colega@test.local",
            password_hash=hasher.hash("Test-password-123"),
            role="admin",
        )
        session.commit()
    return device("colega@test.local")


# A resposta se perdeu: o servidor gravou e a tela não soube. A pessoa repete.


def test_repeated_registration_creates_one_patient(auth, db):
    body = {
        "id": "6f1c2b1e-3f0a-4a57-9d0a-0c5a6f1d2e3b",
        "name": "Ana",
        "birth_date": "1990-01-01",
        "height_cm": 170,
    }
    first = auth.post("/patients", json=body)
    again = auth.post("/patients", json=body)
    assert first.status_code == again.status_code == 201
    assert first.json() == again.json()
    assert count(db, m.Patient) == 1
    assert count(db, m.AuditLog, m.AuditLog.action == "patient.created") == 1
    # Mudou algo antes de repetir: nada some calado.
    changed = auth.post("/patients", json={**body, "name": "Ana Maria"})
    assert changed.status_code == 409 and "já foi salvo" in changed.json()["detail"]
    # O código de outra clínica não abre nem altera a ficha dela.
    auth.post("/auth/logout")
    login(auth, "user2@test.local")
    stranger = auth.post("/patients", json=body)
    assert stranger.status_code == 409 and "Ana" not in stranger.text
    assert count(db, m.Patient) == 1


def test_repeated_changes_are_accepted_once(auth, catalog, db):
    person = patient(auth)
    body = {
        "name": "Novo nome",
        "birth_date": "1990-01-01",
        "expected_revision": person["revision"],
    }
    url = "/patients/" + person["id"]
    assert auth.patch(url, json=body).status_code == 200
    assert auth.patch(url, json=body).status_code == 200
    assert auth.patch(url, json={**body, "name": "Outro"}).status_code == 409

    url = "/assessments/" + assessment(auth)["id"]
    body = {"notes": "primeira", "expected_notes": ""}
    assert auth.patch(url, json=body).status_code == 200
    assert auth.patch(url, json=body).status_code == 200
    assert auth.patch(url, json={**body, "notes": "outra"}).status_code == 409

    url = f"/assessment-protocols/{start(auth)}/steps/history"
    body = {"revision": 0, "state": "in_progress", "result": "texto"}
    first, again = auth.patch(url, json=body), auth.patch(url, json=body)
    assert first.status_code == again.status_code == 200
    assert first.json() == again.json()
    assert auth.patch(url, json={**body, "result": "outro"}).status_code == 409
    assert count(db, m.AuditLog, m.AuditLog.action == "protocol.step.in_progress") == 1


# Acesso retirado no meio do trabalho


def test_nothing_is_written_after_the_suspension(auth, client, colleague, db):
    invite(auth)
    login(client, "user2@test.local")
    answer_invite(client, True)
    client.post("/auth/clinic", json={"clinic_id": "clinic-1"})
    url = "/assessments/" + assessment(client)["id"]
    member = colleague.get("/admin/users", params={"q": "user2"}).json()[0]["id"]
    suspended = colleague.patch(f"/admin/users/{member}", json={"is_active": False})
    assert suspended.status_code == 200
    assert client.patch(url, json={"notes": "depois"}).status_code == 401
    # De volta, só a outra clínica: o texto não passa de uma para a outra.
    login(client, "user2@test.local")
    assert client.patch(url, json={"notes": "depois"}).status_code == 404
    other = "/assessments/" + assessment(client)["id"]
    assert client.patch(other, json={"notes": "da clínica 2"}).status_code == 200
    with db() as session:
        notes = dict(
            session.execute(select(m.Assessment.clinic_id, m.Assessment.notes)).all()
        )
    assert notes == {"clinic-1": "", "clinic-2": "da clínica 2"}


def test_former_admin_changes_nothing_more(auth, colleague, db):
    assert auth.patch(
        "/admin/users/user-3", json={"role": "physiotherapist"}
    ).is_success
    assert (
        colleague.patch("/admin/users/user-1", json={"is_active": False}).status_code
        == 401
    )
    login(colleague, "colega@test.local")
    assert (
        colleague.patch("/admin/users/user-1", json={"is_active": False}).status_code
        == 403
    )
    assert colleague.get("/admin/audit").status_code == 403
    assert colleague.post("/patients/search", json={}).status_code == 200
    with db() as session:
        assert session.get(m.ClinicMember, "user-1").is_active


def test_session_that_ends_during_the_upload_leaves_nothing(auth, db, video):
    a = auth.post(
        "/assessments",
        json={
            "patient_id": patient(auth)["id"],
            "kind": "movement",
            "mode": "video",
            "protocol": "bilateral_squat",
        },
    ).json()
    with db() as session:
        session.scalar(select(m.Session)).expires_at = m.now() - timedelta(seconds=1)
        session.commit()
    before = files()
    send = {
        "files": {"file": ("a.webm", video.read_bytes(), "video/webm")},
        "data": {"view": "anterior"},
    }
    url = f"/assessments/{a['id']}/videos"
    assert auth.post(url, **send).status_code == 401
    assert files() == before and count(db, m.AssessmentMedia) == 0
    login(auth, "user1@test.local")
    assert auth.post(url, **send).status_code == 201
    assert len(files() - before) == count(db, m.AssessmentMedia) == 1


# Duas pessoas no mesmo instante


@postgres
def test_two_admins_and_one_seat(auth, colleague, db):
    with db() as session:
        session.get(m.Clinic, "clinic-1").max_users = 3
        session.commit()
    for turn in range(5):
        answers = together(
            lambda: invite(auth, f"a{turn}@test.local"),
            lambda: invite(colleague, f"b{turn}@test.local"),
        )
        assert sorted(a.status_code for a in answers) == [201, 409]
        (member,) = [a.json()["id"] for a in answers if a.status_code == 201]
        assert auth.post(f"/admin/users/{member}/invite/cancel").status_code == 200


@postgres
def test_accepting_and_withdrawing_an_invite_together(auth, db):
    guest = device("user2@test.local")
    for _ in range(5):
        member = invite(auth).json()["id"]
        withdrawn, accepted = together(
            lambda: auth.post(f"/admin/users/{member}/invite/cancel"),
            lambda: answer_invite(guest, True),
        )
        done = (withdrawn.status_code, accepted.status_code)
        assert done in {(200, 404), (409, 200)}
        with db() as session:
            left = session.get(m.ClinicMember, member)
            assert (left is None) == (withdrawn.status_code == 200)
            assert not left or not left.invite_pending
            if left:
                session.delete(left)
                session.commit()


@postgres
def test_two_workers_never_take_the_same_video(auth, db, video, monkeypatch):
    monkeypatch.setattr(jobs, "SessionLocal", db.app_sessions)
    job = enqueue(auth, *setup_video(auth, video)).json()["id"]
    for _ in range(10):
        taken = together(jobs.claim, jobs.claim, jobs.claim)
        assert sorted(taken, key=str) == sorted([job, None, None], key=str)
        with db() as session:
            session.get(m.ProcessingJob, job).state = "pending"
            session.commit()


class Provider:
    version = "fixture/combinado"

    def __init__(self, before=lambda: None):
        self.before = before

    def detect(self, rgb, timestamp):
        self.before()
        self.before = lambda: None
        return pose_of_the_whole_body()

    def close(self):
        pass


def pose_of_the_whole_body():
    return pose("knee_flexion", 60) + [
        point
        for point in pose("shoulder_flexion", 60)
        if point.name not in ("right_hip",)
    ]


def test_worker_that_lost_its_turn_publishes_nothing(auth, db, video, monkeypatch):
    """O primeiro trava, a fila dá o vídeo a outro, e o primeiro volta."""
    monkeypatch.setattr(jobs, "SessionLocal", db.app_sessions)
    monkeypatch.setattr(jobs, "heartbeat", lambda *_: None)
    a, media = setup_video(auth, video)
    job = enqueue(auth, a, media).json()["id"]
    assert jobs.claim() == job

    def second_worker():
        with db() as session:
            session.get(m.ProcessingJob, job).updated_at = m.now() - timedelta(hours=1)
            session.commit()
        assert jobs.claim() is None  # marcou como interrompido
        assert enqueue(auth, a, media).status_code == 202
        assert jobs.claim() == job
        jobs.process_job(job, Provider)

    with pytest.raises(jobs.Cancelled):
        jobs.process_job(job, lambda: Provider(second_worker))
    with db() as session:
        assert session.get(m.ProcessingJob, job).state == "succeeded"
    assert count(db, m.Analysis) == 1


def test_only_the_new_recording_counts(auth, db, video, monkeypatch):
    """Cancelou, gravou de novo na mesma avaliação, e o primeiro termina depois."""
    monkeypatch.setattr(jobs, "SessionLocal", db.app_sessions)
    monkeypatch.setattr(jobs, "heartbeat", lambda *_: None)
    a, old = setup_video(auth, video)
    first = enqueue(auth, a, old).json()["id"]
    assert jobs.claim() == first
    new = {}

    def record_again():
        auth.post(f"/jobs/{first}/cancel")
        sent = auth.post(
            f"/assessments/{a['id']}/videos",
            files={"file": ("b.webm", video.read_bytes(), "video/webm")},
            data={"view": "anterior"},
        )
        new["media"] = sent.json()["id"]
        second = enqueue(auth, a, sent.json()).json()["id"]
        assert jobs.claim() == second
        jobs.process_job(second, Provider)

    with pytest.raises(jobs.Cancelled):
        jobs.process_job(first, lambda: Provider(record_again))
    found = auth.get("/assessments/" + a["id"]).json()["analyses"]
    assert [analysis["media_id"] for analysis in found] == [new["media"]]


@postgres
def test_report_shows_a_single_moment(auth, colleague, db, landmarks, monkeypatch):
    """Um colega revisa e conclui enquanto o laudo está sendo montado."""
    a = assessment(auth)
    media = upload(auth, a)
    url = "/assessments/" + a["id"]
    analysis = auth.post(
        url + "/analyze",
        json={
            "media_id": media["id"],
            "landmarks": landmarks,
            "provider": "MediaPipePoseProvider",
            "provider_version": "fixture",
            "camera_level_confirmed": True,
            "view_confirmed": True,
        },
    ).json()["analyses"][0]
    real = main.patient_for
    done = []

    def slow(*args, **options):
        found = real(*args, **options)
        if not done:
            done.append(True)
            for finding in analysis["findings"]:
                colleague.post(
                    f"/findings/{finding['id']}/review",
                    json={"state": "professional_confirmed"},
                )
            closed = colleague.patch(
                url, json={"status": "completed", "conclusion": "Concluído"}
            )
            assert closed.status_code == 200
        return found

    def printed():
        with db() as session:
            report = session.scalar(
                select(m.Report).order_by(m.Report.created_at.desc())
            )
        shown = report.snapshot["assessment"]
        states = {f["state"] for f in shown["analyses"][0]["findings"]}
        return shown["status"], shown["conclusion"], states

    monkeypatch.setattr(main, "patient_for", slow)
    assert auth.get(url + "/report").status_code == 200
    assert printed() == ("review", "", {"needs_review"})
    assert auth.get(url + "/report").status_code == 200
    assert printed() == ("completed", "Concluído", {"professional_confirmed"})


# Disco, armazenamento e auditoria


@pytest.mark.parametrize("kind", ["photo", "video"])
def test_full_disk_leaves_no_half_file(auth, db, video, monkeypatch, kind):
    a = assessment(auth) if kind == "photo" else None
    film = auth.post(
        "/assessments",
        json={
            "patient_id": patient(auth)["id"],
            "kind": "movement",
            "mode": "video",
            "protocol": "bilateral_squat",
        },
    ).json()
    before = files()
    real = Path.open

    def full(path, mode="r", *args, **options):
        stream = real(path, mode, *args, **options)
        if mode == "xb":
            write = stream.write

            class Full:
                def __enter__(self):
                    return self

                def __exit__(self, *_):
                    stream.close()

                def write(self, data):
                    write(data[:100])
                    raise OSError(28, "No space left on device")

            return Full()
        return stream

    monkeypatch.setattr(Path, "open", full)
    quiet = device("user1@test.local")
    if kind == "photo":
        from tests.test_limits import photo

        reply = quiet.post(
            f"/assessments/{a['id']}/media",
            files={"file": ("a.jpg", photo(0))},
            data={"view": "anterior"},
        )
    else:
        reply = quiet.post(
            f"/assessments/{film['id']}/videos",
            files={"file": ("a.webm", video.read_bytes())},
            data={"view": "anterior"},
        )
    assert reply.status_code == 500
    assert "No space" not in reply.text
    assert count(db, m.AssessmentMedia) == 0
    assert files() == before


def refuse(db, table):
    """O banco passa a recusar gravações nesta tabela."""
    engine = db.app_sessions.kw["bind"]

    @event.listens_for(engine, "before_cursor_execute")
    def fail(_conn, _cursor, statement, *_):
        if statement.startswith("INSERT INTO " + table):
            raise OperationalError("insert", {}, Exception("fora do ar"))

    return lambda: event.remove(engine, "before_cursor_execute", fail)


def test_file_without_a_record_is_removed(auth, db, monkeypatch):
    a = assessment(auth)
    before = files()
    recover = refuse(db, "assessment_media")
    from tests.test_limits import photo

    send = {
        "files": {"file": ("a.jpg", photo(0))},
        "data": {"view": "anterior"},
    }
    url = f"/assessments/{a['id']}/media"
    try:
        assert auth.post(url, **send).status_code == 503
    finally:
        recover()
    assert files() == before and count(db, m.AssessmentMedia) == 0
    assert auth.post(url, **send).status_code == 201
    # O contrário: há registro, mas o arquivo sumiu. A tela recebe um aviso claro.
    (missing,) = files() - before
    missing.unlink()
    media = count(db, m.AssessmentMedia)
    assert media == 1
    with db() as session:
        identifier = session.scalar(select(m.AssessmentMedia.id))
    assert auth.get("/media/" + identifier).status_code == 404


def test_failed_report_is_not_registered(auth, db, monkeypatch):
    a = assessment(auth)

    def full(*_):
        raise OSError(28, "No space left on device")

    quiet = device("user1@test.local")
    with monkeypatch.context() as patch:
        patch.setattr(main, "make_pdf", full)
        reply = quiet.get(f"/assessments/{a['id']}/report")
    assert reply.status_code == 500 and b"%PDF" not in reply.content
    assert count(db, m.Report) == 0
    assert quiet.get(f"/assessments/{a['id']}/report").content.startswith(b"%PDF")


def test_no_sensitive_change_without_its_record(auth, colleague, db):
    """Se a auditoria não grava, a mudança também não acontece."""
    person = patient(auth)
    a = assessment(auth)

    def state():
        with db() as session:
            return [
                [tuple(row) for row in session.execute(select(table)).all()]
                for table in (
                    m.ClinicMember.__table__,
                    m.Patient.__table__,
                    m.Assessment.__table__,
                    m.User.__table__,
                )
            ]

    before = state()
    recover = refuse(db, "audit_logs")
    try:
        for method, path, body in [
            ("patch", "/admin/users/user-3", {"role": "physiotherapist"}),
            ("patch", "/admin/users/user-3", {"is_active": False}),
            ("post", "/admin/users", {"name": "Nova", "email": "n@test.local"}),
            ("post", f"/patients/{person['id']}/archive", {"archived": True}),
            ("post", "/patients", {"name": "Novo", "birth_date": "1990-01-01"}),
            ("patch", "/assessments/" + a["id"], {"notes": "x"}),
            (
                "post",
                "/auth/password",
                {
                    "current_password": "Test-password-123",
                    "password": "outra-frase-comprida",
                },
            ),
        ]:
            reply = auth.request(method, path, json=body)
            assert reply.status_code == 503, (path, reply.text)
    finally:
        recover()
    assert state() == before
    assert auth.patch("/admin/users/user-3", json={"is_active": False}).is_success


@postgres
def test_reused_connection_carries_nothing(db):
    """Uma conexão só para as duas clínicas, com erro no meio."""
    with db() as session:
        for number, total in ((1, 2), (2, 3)):
            for turn in range(total):
                session.add(
                    m.Patient(
                        clinic_id=f"clinic-{number}",
                        name=f"P{turn}",
                        birth_date=m.now().date(),
                    )
                )
        session.commit()
        schema = session.scalar(select(func.current_schema()))
    engine = create_engine(
        os.environ["TEST_DATABASE_URL"],
        pool_size=1,
        max_overflow=0,
        pool_timeout=1,
        connect_args={"options": f"-csearch_path={schema} -crole=kinua_app"},
    )
    sessions = sessionmaker(bind=engine)
    seen = []
    for _ in range(3):
        with sessions() as session:
            use_clinic(session, "clinic-1")
            assert session.scalar(select(func.count()).select_from(m.Patient)) == 2
            with pytest.raises(DBAPIError):
                session.execute(select(func.kinua_does_not_exist()))
        with sessions() as session:
            assert session.scalar(select(func.count()).select_from(m.Patient)) == 0
        with sessions() as session:
            use_clinic(session, "clinic-2")
            seen.append(session.scalar(select(func.count()).select_from(m.Patient)))
    engine.dispose()
    assert seen == [3, 3, 3]
