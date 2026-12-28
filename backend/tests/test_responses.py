"""Toda rota diz o que devolve, e só isso sai do servidor."""

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.main import app, documentation

# Devolvem arquivo, não JSON.
FILES = {"/media/{media_id}", "/assessments/{assessment_id}/report"}


def answers():
    for path, methods in app.openapi()["paths"].items():
        for method, route in methods.items():
            for status, answer in route["responses"].items():
                if status.startswith("2") and path not in FILES:
                    yield (
                        f"{method} {path}",
                        answer["content"]["application/json"]["schema"],
                    )


def test_every_route_declares_its_answer():
    undeclared = [route for route, schema in answers() if not schema.keys() - {"title"}]
    assert undeclared == []


def test_internal_columns_are_in_no_answer():
    schemas = app.openapi()["components"]["schemas"]
    used, waiting = set(), [schema for _, schema in answers()]
    while waiting:
        node = waiting.pop()
        if isinstance(node, list):
            waiting.extend(node)
        elif isinstance(node, dict):
            name = node.get("$ref", "").rpartition("/")[2]
            if name and name not in used:
                used.add(name)
                waiting.append(schemas[name])
            waiting.extend(v for v in node.values() if isinstance(v, (dict, list)))
    fields = {field for name in used for field in schemas[name].get("properties", {})}
    assert len(used) > 30
    assert not fields & {
        "password_hash",
        "totp_secret",
        "totp_pending",
        "token_hash",
        "run_token",
        "storage_key",
        "sha256",
        "owner_id",
    }


def test_wrong_answer_is_refused_without_patient_data_in_the_log(
    auth, monkeypatch, logged
):
    created = auth.post(
        "/patients", json={"name": "Paciente Sigiloso", "birth_date": "1990-01-01"}
    ).json()
    monkeypatch.setattr(
        "app.main.row", lambda item: {"id": item.id, "name": [item.name]}
    )
    answer = auth.get("/patients/" + created["id"])
    assert answer.status_code == 500
    (line,) = logged()
    assert "Sigiloso" not in answer.text + str(line)
    assert line["route"] == "/patients/{patient_id}" and "birth_date" in line["fields"]
    assert line["code"] in answer.json()["detail"]


@pytest.mark.parametrize("environment, status", [("production", 404), ("test", 200)])
def test_production_does_not_publish_the_route_list(environment, status):
    with TestClient(FastAPI(**documentation(environment))) as client:
        for path in ("/docs", "/redoc", "/openapi.json"):
            assert client.get(path).status_code == status


def test_series_answer_carries_only_what_the_screen_uses():
    # Um vídeo tem centenas de quadros: campo a mais pesa em cada um deles.
    schema = app.openapi()["components"]["schemas"]["Frame"]
    assert set(schema["properties"]) == {
        "frame_index",
        "timestamp_ms",
        "phase",
        "measurements",
        "landmarks",
    }
