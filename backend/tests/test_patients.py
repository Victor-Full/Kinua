from datetime import date

from sqlalchemy import select

from app import models as m


def create(client, name):
    r = client.post("/patients", json={"name": name, "birth_date": "1990-01-01"})
    assert r.status_code == 201, r.text
    return r.json()


def search(client, **body):
    r = client.post("/patients/search", json=body)
    assert r.status_code == 200, r.text
    return r.json()


def test_pages_cover_every_patient_once(auth):
    created = {create(auth, f"Paciente {i:02}")["id"] for i in range(7)}
    pages = [search(auth, offset=offset, limit=3) for offset in (0, 3, 6)]
    assert [len(p["items"]) for p in pages] == [3, 3, 1]
    assert {p["total"] for p in pages} == {7}
    assert {i["id"] for p in pages for i in p["items"]} == created
    assert pages[0]["items"][0]["name"] == "Paciente 06"


def test_search_ignores_case_and_treats_symbols_as_text(auth):
    create(auth, "Maria Clara")
    create(auth, "Ana 100% QA")
    assert [i["name"] for i in search(auth, q="CLARA")["items"]] == ["Maria Clara"]
    assert search(auth, q="%")["total"] == 1
    assert search(auth, q="_")["total"] == 0


def test_page_size_is_bounded(auth):
    assert auth.post("/patients/search", json={"limit": 101}).status_code == 422
    assert auth.post("/patients/search", json={"offset": -1}).status_code == 422


def test_other_clinic_is_invisible(auth, db):
    mine = create(auth, "Da minha clínica")
    with db() as session:
        stranger = m.Patient(
            clinic_id="clinic-2", name="De outra", birth_date=date(1990, 1, 1)
        )
        session.add(stranger)
        session.commit()
    assert [i["id"] for i in search(auth)["items"]] == [mine["id"]]
    assert auth.get(f"/patients/{mine['id']}").json()["name"] == "Da minha clínica"
    assert auth.get(f"/patients/{stranger.id}").status_code == 404


def test_lists_carry_the_patient_name(auth, catalog):
    p = create(auth, "Nome na lista")
    auth.post(
        "/assessments",
        json={"patient_id": p["id"], "kind": "postural", "mode": "camera"},
    )
    assert auth.get("/dashboard").json()["recent"][0]["patient_name"] == p["name"]
    r = auth.post(
        "/assessment-protocols",
        json={"patient_id": p["id"], "version_id": "knee@1.0.0"},
    )
    assert r.status_code == 201, r.text
    assert auth.get("/protocols/pending").json()[0]["patient_name"] == p["name"]


def test_search_requires_login(client):
    assert client.post("/patients/search", json={}).status_code == 401


def test_archived_patient_leaves_the_lists_and_comes_back(auth, db):
    kept, gone = create(auth, "Fica"), create(auth, "Sai")
    url = f"/patients/{gone['id']}"
    archived = auth.post(url + "/archive", json={"archived": True}).json()
    assert archived["archived_at"]
    # Repetir não muda a data nem registra de novo.
    again = auth.post(url + "/archive", json={"archived": True}).json()
    assert again["archived_at"] == archived["archived_at"]

    assert [i["id"] for i in search(auth)["items"]] == [kept["id"]]
    assert search(auth)["total"] == auth.get("/dashboard").json()["patients"] == 1
    assert [i["id"] for i in search(auth, archived=True)["items"]] == [gone["id"]]

    # A ficha continua legível, e nada novo entra nela.
    assert auth.get(url).status_code == 200
    assert auth.get(url + "/assessments").status_code == 200
    edited = {"name": "Outro nome", "birth_date": "1990-01-01"}
    assert auth.patch(url, json=edited).status_code == 409
    new = {"patient_id": gone["id"]}
    assert auth.post("/assessments", json=new).status_code == 409

    auth.post(url + "/archive", json={"archived": False})
    assert search(auth)["total"] == 2
    assert auth.patch(url, json=edited).status_code == 200
    with db() as session:
        actions = set(session.scalars(select(m.AuditLog.action)))
    assert {"patient.archived", "patient.restored"} <= actions


def test_only_the_clinic_admin_archives(auth, client):
    patient = create(auth, "Da clínica 1")
    client.post(
        "/auth/login",
        json={"email": "user2@test.local", "password": "Test-password-123"},
    )
    refused = client.post(f"/patients/{patient['id']}/archive", json={"archived": True})
    assert refused.status_code == 403
