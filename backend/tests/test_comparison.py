import pytest
from sqlalchemy import select, text
from test_api import patient, upload

from app import models as m


def snapshots(auth, landmarks):
    p = patient(auth)
    result = []
    for _ in range(2):
        a = auth.post(
            "/assessments",
            json={"patient_id": p["id"], "kind": "postural", "mode": "photo"},
        ).json()
        media = upload(auth, a)
        response = auth.post(
            "/assessments/" + a["id"] + "/analyze",
            json={
                "media_id": media["id"],
                "provider": "MediaPipePoseProvider",
                "provider_version": "test-fixture/1",
                "landmarks": landmarks,
                "camera_level_confirmed": True,
                "view_confirmed": True,
            },
        )
        assert response.status_code == 201, response.text
        result.append(response.json()["analyses"][0])
    return result


def test_comparison_preserves_values_and_rejects_versions(auth, db, landmarks):
    a, b = snapshots(auth, landmarks)
    response = auth.get("/comparisons", params={"a": a["id"], "b": b["id"]})
    assert response.status_code == 200
    assert response.json()["comparable"]
    with db() as session:
        assessment_id = session.get(m.Analysis, b["id"]).assessment_id
    pdf = auth.get(
        "/assessments/" + assessment_id + "/report",
        params={"compare_to": a["id"], "analysis_id": b["id"]},
    )
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")
    assert all(m["difference"] in (0, None) for m in response.json()["measurements"])
    assert (
        auth.get("/comparisons", params={"a": a["id"], "b": a["id"]}).status_code == 422
    )
    with db() as session:
        if session.bind.dialect.name == "postgresql":
            # O banco recusa mudar uma análise; aqui simulamos uma versão futura.
            session.execute(text("ALTER TABLE analyses DISABLE TRIGGER immutable"))
        session.get(m.Analysis, b["id"]).biomechanics_version = "future/99"
        session.commit()
    result = auth.get("/comparisons", params={"a": a["id"], "b": b["id"]}).json()
    assert not result["comparable"] and "biomechanics_version" in result["reasons"]


def test_comparison_scope(auth, landmarks):
    a, b = snapshots(auth, landmarks)
    auth.post("/auth/logout")
    auth.post(
        "/auth/login",
        json={"email": "user2@test.local", "password": "Test-password-123"},
    )
    assert (
        auth.get("/comparisons", params={"a": a["id"], "b": b["id"]}).status_code == 404
    )


def change(db, *statements):
    """Muda registros que o banco protege, para simular outra captura."""
    with db() as session:
        if session.bind.dialect.name == "postgresql":
            for table in (
                "analyses",
                "assessments",
                "assessment_media",
                "biomechanical_measurements",
            ):
                session.execute(text(f"ALTER TABLE {table} DISABLE TRIGGER USER"))
        for model, key, values in statements:
            row = session.get(model, key)
            for name, value in values.items():
                setattr(row, name, value)
        session.commit()


@pytest.mark.parametrize(
    "model, values, reason",
    [
        (m.Assessment, {"protocol": "outro"}, "protocolo"),
        (m.Assessment, {"side": "left"}, "lado"),
        (m.AssessmentMedia, {"view": "posterior"}, "vista"),
        (m.Analysis, {"provider_version": "outro/2"}, "provider_version"),
        (m.Analysis, {"rules_version": "outra/2"}, "rules_version"),
        (m.Analysis, {"motion": {"target_fps": 5}}, "FPS de análise"),
        (
            m.Analysis,
            {"motion": {"rom": {"movement": "knee_flexion"}}},
            "movimento ROM",
        ),
    ],
)
def test_each_difference_in_the_capture_blocks_the_comparison(
    auth, db, landmarks, model, values, reason
):
    a, b = snapshots(auth, landmarks)
    pair = {"a": a["id"], "b": b["id"]}
    assert auth.get("/comparisons", params=pair).json()["comparable"]
    with db() as session:
        analysis = session.get(m.Analysis, b["id"])
        key = {
            m.Analysis: analysis.id,
            m.Assessment: analysis.assessment_id,
            m.AssessmentMedia: analysis.media_id,
        }[model]
    change(db, (model, key, values))
    result = auth.get("/comparisons", params=pair).json()
    assert not result["comparable"] and result["reasons"] == [reason]
    assert result["measurements"] == []


def test_two_patients_are_never_compared(auth, landmarks):
    (a, _), (b, _) = snapshots(auth, landmarks), snapshots(auth, landmarks)
    response = auth.get("/comparisons", params={"a": a["id"], "b": b["id"]})
    assert response.status_code == 422
    assert "mesmo paciente" in response.json()["detail"]


def test_differences_are_shown_only_between_equal_methods(auth, db, landmarks):
    a, b = snapshots(auth, landmarks)
    pair = {"a": a["id"], "b": b["id"]}
    before = auth.get("/comparisons", params=pair).json()["measurements"]
    keys = [item["key"] for item in before if item["difference"] is not None]
    assert len(before) == len(a["measurements"]) and len(keys) >= 6
    moved, unit, method, statistic, empty, gone = keys[:6]
    with db() as session:
        found = {
            row.key: row
            for row in session.scalars(
                select(m.BiomechanicalMeasurement).where(
                    m.BiomechanicalMeasurement.analysis_id == b["id"]
                )
            )
        }
        first = found[moved].value
        values = {
            moved: {"value": first + 5.25},
            unit: {"unit": "outra"},
            method: {"details": {**found[method].details, "method": "outro"}},
            statistic: {"details": {**found[statistic].details, "statistic": "outra"}},
            empty: {"value": None},
            gone: {"key": "desconhecida"},
        }
        changes = [
            (m.BiomechanicalMeasurement, found[key].id, value)
            for key, value in values.items()
        ]
    change(db, *changes)
    after = {
        item["key"]: item
        for item in auth.get("/comparisons", params=pair).json()["measurements"]
    }
    assert after[moved]["difference"] == 5.25
    assert after[moved]["b"] == pytest.approx(after[moved]["a"] + 5.25)
    for key in (unit, method, statistic, empty):
        assert after[key]["difference"] is None and after[key]["reason"]
    assert gone not in after and "desconhecida" not in after
    # Na ordem inversa, o sinal inverte.
    back = auth.get("/comparisons", params={"a": b["id"], "b": a["id"]}).json()
    assert {i["key"]: i["difference"] for i in back["measurements"]}[moved] == -5.25


def test_an_assessment_is_not_compared_with_itself(auth, db, landmarks):
    a, b = snapshots(auth, landmarks)
    with db() as session:
        same = session.get(m.Analysis, a["id"]).assessment_id
    change(db, (m.Analysis, b["id"], {"assessment_id": same}))
    pair = {"a": a["id"], "b": b["id"]}
    assert auth.get("/comparisons", params=pair).status_code == 422
