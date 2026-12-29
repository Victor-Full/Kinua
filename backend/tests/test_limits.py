"""Os limites, no valor exato e um passo antes e depois dele."""

import io
import math
from datetime import datetime, timedelta, timezone

import cv2
import numpy as np
import pytest
from PIL import Image

from app import models as m
from app.accounts import new_account
from app.core.access import access_state
from app.core.config import settings
from app.core.security import hasher
from app.rom import DEFINITIONS, ROMEngine, definition
from app.schemas import Landmark
from app.vision.video import probe
from tests.test_api import assessment, patient
from tests.test_clinic_members import invite, login

UTC = timezone.utc


@pytest.fixture
def later(monkeypatch):
    real = m.now
    return lambda **time: monkeypatch.setattr(
        m, "now", lambda: real() + timedelta(**time)
    )


# Senha


@pytest.mark.parametrize("size, status", [(11, 422), (12, 200), (128, 200), (129, 422)])
def test_password_size(auth, size, status):
    answer = auth.post(
        "/auth/password",
        json={
            "current_password": "Test-password-123",
            "password": ("abcdefghij" * 13)[:size],
        },
    )
    assert answer.status_code == status, answer.text


# Convites


@pytest.mark.parametrize("seconds, status", [(118, 429), (121, 200)])
def test_invite_waits_two_minutes(auth, later, seconds, status):
    member = invite(auth, "nova@test.local").json()
    later(seconds=seconds)
    assert auth.post(f"/admin/users/{member['id']}/invite").status_code == status


def test_fifty_invites_a_day_for_each_clinic(auth, client, db, later):
    with db() as session:
        session.get(m.ClinicMember, "user-2").role = "admin"
        session.commit()
    answers = [invite(auth, f"p{n}@test.local").status_code for n in range(51)]
    assert answers == [201] * 50 + [429]
    auth.post("/auth/logout")
    login(client, "user2@test.local")
    assert invite(client, "outra@test.local").status_code == 201
    client.post("/auth/logout")
    later(hours=24, seconds=30)
    login(client, "user1@test.local")
    assert invite(client, "amanha@test.local").status_code == 201


# Assinatura


def allowed(moment, *, clinic=None, member=None, plan="monthly"):
    clinic = m.Clinic(
        name="C",
        is_active=True,
        is_demo=False,
        plan_code=plan,
        subscription_status="trial" if plan == "trial" else "active",
        **(clinic or {}),
    )
    member = m.ClinicMember(
        role="physiotherapist", is_active=True, invite_pending=False, **(member or {})
    )
    state = access_state(member, clinic, moment)
    return state["allowed"], state["code"]


@pytest.mark.parametrize("plan", ["trial", "monthly", "quarterly", "annual", "custom"])
@pytest.mark.parametrize(
    "start",
    [
        datetime(2028, 1, 31, tzinfo=UTC),
        datetime(2028, 2, 29, 3, tzinfo=UTC),
        # Meia-noite do último dia do ano no horário de Brasília.
        datetime(2027, 12, 31, tzinfo=timezone(timedelta(hours=-3))),
    ],
)
def test_plan_is_valid_from_the_first_to_the_last_instant(plan, start):
    end = start + timedelta(days=30)
    window = {"access_starts_at": start, "access_expires_at": end}
    tick = timedelta(microseconds=1)
    for zone in (UTC, timezone(timedelta(hours=-3))):

        def at(moment):
            return allowed(moment.astimezone(zone), clinic=window, plan=plan)

        assert at(start - tick) == (False, "access_not_started")
        assert at(start) == (True, None)
        assert at(end - tick) == (True, None)
        assert at(end) == (False, "subscription_expired")


def test_personal_dates_only_shorten_the_plan():
    now = datetime(2028, 3, 1, tzinfo=UTC)
    clinic = {"access_starts_at": now, "access_expires_at": now + timedelta(days=30)}
    short = {"access_expires_at": now + timedelta(days=10)}
    long = {"access_expires_at": now + timedelta(days=60)}

    def on(day, member):
        return allowed(now + timedelta(days=day), clinic=clinic, member=member)

    assert on(9, short)[0] and on(10, short) == (False, "user_access_expired")
    assert on(29, long)[0] and on(30, long) == (False, "subscription_expired")
    assert on(29, {})[0] and not on(30, {})[0]


# Arquivos


def photo(size):
    image = io.BytesIO()
    Image.new("RGB", (640, 960), (180, 180, 180)).save(image, format="JPEG")
    return image.getvalue().ljust(size, b"\0")


@pytest.mark.parametrize("extra, status", [(-1, 201), (0, 201), (1, 413)])
def test_photo_size(auth, extra, status):
    a = assessment(auth)
    answer = auth.post(
        f"/assessments/{a['id']}/media",
        files={"file": ("a.jpg", photo(settings().max_upload_bytes + extra))},
        data={"view": "anterior"},
    )
    assert answer.status_code == status, answer.text


@pytest.mark.parametrize("extra, status", [(-1, 201), (0, 201), (1, 413)])
def test_video_size(auth, db, mov_video, extra, status):
    film = auth.post(
        "/assessments",
        json={
            "patient_id": patient(auth)["id"],
            "kind": "movement",
            "mode": "video",
            "protocol": "bilateral_squat",
        },
    ).json()
    data = mov_video.read_bytes()
    # Espaço livre do próprio formato: o vídeo continua válido.
    free = settings().max_video_bytes + extra - len(data)
    data += free.to_bytes(4, "big") + b"free" + bytes(free - 8)
    answer = auth.post(
        f"/assessments/{film['id']}/videos",
        files={"file": ("a.mov", data, "video/quicktime")},
        data={"view": "anterior"},
    )
    assert answer.status_code == status, answer.text
    with db() as session:
        assert session.query(m.AssessmentMedia).count() == (status == 201)


@pytest.mark.parametrize("seconds, accepted", [(59, True), (60, True), (61, False)])
def test_video_duration(tmp_path, seconds, accepted):
    path = tmp_path / "a.mp4"
    writer = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"mp4v"), 10, (64, 64))
    for _ in range(seconds * 10):
        writer.write(np.zeros((64, 64, 3), dtype=np.uint8))
    writer.release()
    if accepted:
        assert probe(path)["duration_seconds"] == pytest.approx(seconds)
    else:
        with pytest.raises(ValueError, match="60 segundos"):
            probe(path)


# Amplitude de movimento


def limb(movement, degrees, width, height, reach=0.2, visibility=0.96):
    """Três pontos com um ângulo conhecido entre os segmentos, já em pixels."""
    turn = math.radians(degrees)
    place = [(0.5, 0.5 - reach), (0.5, 0.5)]
    place.append((0.5 + 0.2 * math.sin(turn), 0.5 - 0.2 * math.cos(turn)))
    return [
        Landmark(
            name="right_" + name,
            x=0.5 + (x - 0.5) * height / width,
            y=y,
            visibility=visibility,
        )
        for name, (x, y) in zip(definition(movement)["points"], place)
    ]


def measured(movement, points, width=640, height=480, brightness=0.7):
    engine = ROMEngine(definition(movement))
    view = "anterior" if engine.config["plane"] == "frontal" else "lateral_right"
    (value,), _ = engine.measure(
        points, width, height, view, "rom", "right", brightness
    )
    return value


@pytest.mark.parametrize("size", [(640, 480), (1920, 1080), (1080, 1920)])
@pytest.mark.parametrize("movement", DEFINITIONS)
def test_sixty_degrees_in_any_screen_shape(movement, size):
    expected = 60 if movement.startswith("shoulder") else 120
    value = measured(movement, limb(movement, 60, *size), *size)["value"]
    assert value == pytest.approx(expected, abs=0.01)


@pytest.mark.parametrize(
    "options, brightness, available",
    [
        ({"visibility": 0.64}, 0.7, False),
        ({"visibility": 0.65}, 0.7, True),
        ({}, 0.11, False),
        ({}, 0.12, True),
        ({"reach": 0.00009}, 0.7, False),
        ({"reach": 0.00011}, 0.7, True),
    ],
)
def test_technical_filters(options, brightness, available):
    points = limb("knee_flexion", 60, 640, 480, **options)
    result = measured("knee_flexion", points, brightness=brightness)
    assert (result["value"] is not None) is available
    assert bool(result["details"].get("reason")) is not available


def series(movement, values, step=100, fps=10):
    engine = ROMEngine(definition(movement))
    formula = engine.config["formula"]
    records = []
    for index, value in enumerate(values):
        turn = value if formula == "angle" else 180 - value
        points = limb(movement, turn, 640, 480)
        view = "anterior" if engine.config["plane"] == "frontal" else "lateral_right"
        found, quality = engine.measure(points, 640, 480, view, "rom", "right", 0.7)
        records.append(
            {
                "frame_index": index,
                "timestamp_ms": index * step,
                "measurements": {v["key"]: v for v in found},
                "quality": quality,
            }
        )
    (summary,), _ = engine.summarize(records, view, "rom", "right", fps)
    return summary["details"], records


@pytest.mark.parametrize(
    "movement, peak",
    [("shoulder_flexion", 55), ("shoulder_abduction", 55), ("knee_extension", 20)],
)
def test_peak_follows_the_direction(movement, peak):
    details, _ = series(movement, [20, 55, 35])
    assert details["peak_value"] == pytest.approx(peak, abs=0.01)
    assert details["amplitude"] == pytest.approx(35, abs=0.01)


@pytest.mark.parametrize("change, start", [(4, None), (4.1, 3)])
@pytest.mark.parametrize("movement", DEFINITIONS)
def test_movement_starts_after_four_degrees(movement, change, start):
    # Na extensão, o movimento é o ângulo diminuir.
    turn = -change if movement.endswith("extension") else change
    details, _ = series(movement, [30, 30, 30, 30 + turn])
    assert details["movement_start_index"] == start


def test_start_needs_a_stable_moment_without_a_gap():
    assert series("knee_flexion", [10, 15, 20, 25])[0]["baseline"] is None
    assert series("knee_flexion", [10, 14, 12])[0]["baseline"] == pytest.approx(12)
    # 2,1 intervalos ainda contam; depois disso a espera recomeça.
    still = [10, 10, 10, 20]
    assert series("knee_flexion", still, 210)[0]["movement_start_index"] == 3
    assert series("knee_flexion", still, 211)[0]["movement_start_index"] is None
    assert series("knee_flexion", still, 1100, 1)[0]["movement_start_index"] == 3
    assert series("knee_flexion", still, 1101, 1)[0]["movement_start_index"] is None


def test_only_points_inside_the_picture_are_measured():
    points = limb("knee_flexion", 60, 640, 480)
    for axis in ("x", "y"):
        for value, available in [(0, True), (1, True), (-0.01, False), (1.01, False)]:
            moved = points[0].model_copy(update={axis: value})
            result = measured("knee_flexion", [moved, *points[1:]])
            assert (result["value"] is not None) is available
    # Sem o ponto, a visibilidade é zero, e não a dos outros.
    assert measured("knee_flexion", points[1:])["confidence"] == 0


def test_summary_describes_the_whole_video():
    engine = ROMEngine(definition("shoulder_abduction"))
    right = limb("shoulder_abduction", 60, 640, 480)
    half, quality = engine.measure(right, 640, 480, "anterior", "rom", "bilateral", 0.7)
    assert [m["value"] is None for m in half] == [True, False]
    assert half[0]["key"] == "left_rom" and half[0]["label"].endswith("esquerdo")
    assert half[1]["key"] == "right_rom" and half[1]["label"].endswith("direito")
    assert quality["valid_frames"] == 1 and quality["coverage"] == 0.5
    assert quality["landmark_visibility_mean"] == pytest.approx(0.96)
    nobody, empty = engine.measure([], 640, 480, "anterior", "rom", "right", 0.7)
    assert (empty["valid_frames"], empty["landmark_visibility_mean"]) == (0, 0)
    records = [
        {
            "frame_index": i,
            "timestamp_ms": i * 500,
            "measurements": {"right_rom": found},
            "quality": state,
        }
        for i, (found, state) in enumerate(
            [(half[1], quality), (nobody[0], empty), (half[1], quality)]
        )
    ]
    (summary,), motion = engine.summarize(records, "anterior", "rom", "right", 2)
    assert motion["duration_seconds"] == 1 and motion["sample_count"] == 3
    assert summary["value"] == pytest.approx(60, abs=0.01)
    assert summary["confidence"] == pytest.approx(0.96)
    assert summary["details"]["valid_samples"] == 2
    (summary,), _ = engine.summarize([records[1]], "anterior", "rom", "right", 2)
    assert summary["value"] is None and summary["confidence"] == 0


@pytest.mark.parametrize("step, speed", [(200, 50), (220, None), (0, None)])
def test_speed_only_between_close_samples(step, speed):
    _, records = series("knee_flexion", [10, 20], step)
    found = records[1]["velocity"]["right_rom"]
    assert found == (speed if speed is None else pytest.approx(speed, abs=0.1))


def test_seat_is_free_again_after_cancelling_the_invite(auth, db):
    with db() as session:
        session.get(m.Clinic, "clinic-1").max_users = 2
        session.commit()
    member = invite(auth, "um@test.local").json()
    assert invite(auth, "dois@test.local").status_code == 409
    auth.post(f"/admin/users/{member['id']}/invite/cancel")
    assert invite(auth, "dois@test.local").status_code == 201
    # Reduzir o limite não tira ninguém; só impede novas entradas.
    with db() as session:
        new_account(
            session,
            "clinic-1",
            name="Três",
            email="tres@test.local",
            password_hash=hasher.hash("Test-password-123"),
        )
        session.get(m.Clinic, "clinic-1").max_users = 1
        session.commit()
    assert auth.get("/dashboard").status_code == 200
    assert invite(auth, "quatro@test.local").status_code == 409
    assert len(auth.get("/admin/users", params={"status": "active"}).json()) == 2
