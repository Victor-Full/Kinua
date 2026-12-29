"""Engineering release checks. These do not establish clinical validity."""

import hashlib
import io
import math
import sys
from types import ModuleType

import pytest
from PIL import Image
from test_api import assessment, upload

from app import models as m
from app.biomechanics.engine import angle
from app.core.config import settings
from app.storage import LocalStorageProvider
from app.vision import provider


def test_partial_assessment_update_preserves_existing_fields(auth):
    a = assessment(auth)
    path = "/assessments/" + a["id"]
    assert (
        auth.patch(
            path,
            json={
                "notes": "Nota anterior",
                "conclusion": "Conclusão anterior",
                "status": "draft",
            },
        ).status_code
        == 200
    )
    result = auth.patch(path, json={"notes": "Nota revisada"}).json()
    assert result["notes"] == "Nota revisada"
    assert result["conclusion"] == "Conclusão anterior"
    assert result["status"] == "draft"


@pytest.mark.parametrize("endpoint", ["media", "report"])
@pytest.mark.parametrize("same_size", [False, True])
def test_replaced_media_is_rejected(auth, db, landmarks, endpoint, same_size):
    a = assessment(auth)
    media = upload(auth, a)
    response = auth.post(
        "/assessments/" + a["id"] + "/analyze",
        json={
            "media_id": media["id"],
            "provider": "MediaPipePoseProvider",
            "provider_version": "fixture",
            "landmarks": landmarks,
            "camera_level_confirmed": True,
            "view_confirmed": True,
        },
    )
    assert response.status_code == 201
    with db() as session:
        record = session.get(m.AssessmentMedia, media["id"])
        path = LocalStorageProvider().path(record.storage_key)
    replacement = io.BytesIO()
    Image.new("RGB", (640, 960), "red").save(replacement, format="JPEG")
    if same_size:
        content = bytearray(path.read_bytes())
        content[-1] ^= 1
        path.write_bytes(content)
    else:
        path.write_bytes(replacement.getvalue())
    route = (
        "/media/" + media["id"]
        if endpoint == "media"
        else "/assessments/" + a["id"] + "/report"
    )
    assert auth.get(route).status_code == 409


def test_angle_against_constructed_reference_sweep():
    for expected in range(1, 180):
        rad = math.radians(expected)
        a = (1.0, 0.0)
        b = (0.0, 0.0)
        c = (math.cos(rad), math.sin(rad))
        for scale in (0.01, 1.0, 100.0):
            points = [(p[0] * scale + 3, p[1] * scale - 4) for p in (a, b, c)]
            assert angle(*points) == pytest.approx(expected, abs=1e-8)
            assert angle(*[(-p[0], p[1]) for p in points]) == pytest.approx(
                expected, abs=1e-8
            )


def test_production_config_refuses_insecure_defaults():
    from pydantic import ValidationError

    from app.core.config import Settings

    with pytest.raises(ValidationError, match="SECURE_COOKIES"):
        Settings(
            _env_file=None,
            environment="production",
            database_url="postgresql://example",
            secure_cookies=False,
        )
    with pytest.raises(ValidationError, match="HTTPS"):
        Settings(
            _env_file=None,
            environment="production",
            database_url="postgresql://example",
            secure_cookies=True,
            allowed_origins="http://example.test",
        )
    with pytest.raises(ValidationError, match="PostgreSQL"):
        Settings(
            _env_file=None,
            environment="production",
            database_url="sqlite:///test.db",
            secure_cookies=True,
            allowed_origins="https://example.test",
        )
    settings = Settings(
        _env_file=None,
        environment="production",
        database_url="postgresql://example",
        secure_cookies=True,
        allowed_origins="https://example.test",
        secrets_key="A" * 43 + "=",
        require_two_factor=True,
    )
    assert settings.origins == ["https://example.test"]


def test_only_the_approved_pose_model_is_used(tmp_path, monkeypatch):
    path = tmp_path / "models" / "pose.task"
    monkeypatch.setattr(settings(), "pose_model_path", str(path))
    served = [b"outro modelo"]
    monkeypatch.setattr(
        provider.urllib.request, "urlopen", lambda *_, **__: io.BytesIO(served[0])
    )
    # Só a conferência do arquivo interessa: o detector nem chega a abrir.
    monkeypatch.setitem(sys.modules, "mediapipe", ModuleType("mediapipe"))
    # Baixado diferente: não chega ao disco.
    with pytest.raises(ValueError, match="integridade"):
        provider.prepare_model()
    assert not path.exists()
    with pytest.raises(ValueError, match="Modelo ausente"):
        provider.MediaPipePoseProvider()
    # Trocado no disco: nem o preparo nem a análise aceitam.
    path.write_bytes(b"modelo trocado")
    with pytest.raises(ValueError, match="diferente da vers"):
        provider.prepare_model()
    with pytest.raises(ValueError, match="inv"):
        provider.MediaPipePoseProvider()
    # O aprovado é aceito.
    monkeypatch.setattr(
        provider, "MODEL_HASH", hashlib.sha256(b"modelo aprovado").hexdigest()
    )
    path.unlink()
    served[0] = b"modelo aprovado"
    assert provider.prepare_model().read_bytes() == b"modelo aprovado"
