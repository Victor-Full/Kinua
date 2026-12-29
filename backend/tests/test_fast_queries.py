"""Busca sem acento e número de consultas que não cresce com a clínica."""

import os
from datetime import date, timedelta

import pytest
from sqlalchemy import event

from app import models as m
from app.accounts import new_account
from app.core.security import hasher


@pytest.fixture
def queries(db):
    """Conta os comandos enviados ao banco."""
    engine, sent = db.kw["bind"], []

    def count(_c, _cur, statement, *_):
        sent.append(statement)

    event.listen(engine, "before_cursor_execute", count)
    yield sent
    event.remove(engine, "before_cursor_execute", count)


def add_patient(client, name):
    body = {"name": name, "birth_date": "1990-01-01"}
    return client.post("/patients", json=body).json()


@pytest.mark.parametrize("typed", ["joao", "JOÃO", "joão", "Joao", "conceicao"])
def test_search_ignores_accents(auth, typed):
    add_patient(auth, "João da Conceição")
    add_patient(auth, "Maria")
    found = auth.post("/patients/search", json={"q": typed}).json()
    assert [p["name"] for p in found["items"]] == ["João da Conceição"]


def test_search_never_shows_another_clinic(auth, db):
    with db() as session:
        session.add(
            m.Patient(clinic_id="clinic-2", name="João", birth_date=date(1990, 1, 1))
        )
        session.commit()
    assert auth.post("/patients/search", json={"q": "joao"}).json()["total"] == 0


def pending_protocols(client, amount):
    patient = add_patient(client, "Paciente")
    version = client.get("/protocols").json()["versions"][0]["id"]
    for _ in range(amount):
        response = client.post(
            "/assessment-protocols",
            json={"patient_id": patient["id"], "version_id": version},
        )
        assert response.status_code == 201


@pytest.mark.parametrize("path", ["/protocols/pending", "/protocols"])
def test_lists_use_the_same_queries_for_any_size(auth, catalog, queries, path):
    pending_protocols(auth, 1)
    queries.clear()
    auth.get(path)
    small = len(queries)
    pending_protocols(auth, 4)
    queries.clear()
    result = auth.get(path).json()
    assert len(queries) == small
    if path.endswith("pending"):
        assert len(result) == 5 and result[0]["completed_steps"] == 0


def test_platform_dashboard_counts_each_situation(client, db):
    yesterday = m.now() - timedelta(days=1)
    with db() as session:
        session.add(m.Clinic(id="late", name="Late", access_expires_at=yesterday))
        session.add(m.Clinic(id="demo", name="Demo", is_demo=True))
        session.flush()
        people = [
            ("root", "clinic-1", "platform_admin", True, None),
            ("off", "clinic-1", "physiotherapist", False, None),
            ("gone", "clinic-1", "physiotherapist", True, yesterday),
            ("late", "late", "admin", True, None),
            ("demo", "demo", "admin", True, None),
        ]
        for name, clinic, role, active, expires in people:
            new_account(
                session,
                clinic,
                name=name,
                email=f"{name}@test.local",
                password_hash=hasher.hash("Test-password-123"),
                role=role,
                is_active=active,
                access_expires_at=expires,
            )
        session.commit()
    client.post(
        "/auth/login",
        json={"email": "root@test.local", "password": "Test-password-123"},
    )
    result = client.get("/platform/dashboard").json()
    assert (
        result["active_users"],
        result["suspended_users"],
        result["expired_users"],
        result["demo_clinics"],
    ) == (3, 1, 2, 1)


@pytest.mark.skipif("TEST_DATABASE_URL" not in os.environ, reason="PostgreSQL")
def test_no_index_repeats_the_start_of_another(db):
    from sqlalchemy import inspect

    inspector = inspect(db.kw["bind"])
    repeated = []
    for table in inspector.get_table_names():
        full = [
            tuple(i["column_names"])
            for i in inspector.get_indexes(table)
            if not i.get("dialect_options", {}).get("postgresql_where")
        ]
        full += [
            tuple(u["column_names"]) for u in inspector.get_unique_constraints(table)
        ]
        full += [tuple(inspector.get_pk_constraint(table)["constrained_columns"])]
        full = sorted(set(full), key=str)
        repeated += [
            (table, a) for a in full for b in full if a != b and b[: len(a)] == a
        ]
    # O índice de id + clínica existe para a ligação paciente e avaliação.
    assert repeated == [("patients", ("id",))]
