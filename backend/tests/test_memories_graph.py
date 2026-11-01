from datetime import date, timedelta

from app.services.dates import resolve_date
from tests.conftest import make_person

TODAY = date(2026, 10, 24)  # sábado


def test_resolve_date_expressions():
    assert resolve_date("ontem", TODAY) == date(2026, 10, 23)
    assert resolve_date("anteontem", TODAY) == date(2026, 10, 22)
    assert resolve_date("há 3 dias", TODAY) == date(2026, 10, 21)
    assert resolve_date("duas semanas atrás", TODAY) == date(2026, 10, 10)
    assert resolve_date("mês passado", TODAY) == date(2026, 9, 24)
    assert resolve_date("12/03/2024", TODAY) == date(2024, 3, 12)
    assert resolve_date("3 de maio", TODAY) == date(2026, 5, 3)
    assert resolve_date("25 de dezembro", TODAY) == date(2025, 12, 25)  # sem ano: passado
    assert resolve_date("na sexta", TODAY) == date(2026, 10, 23)
    assert resolve_date("sei lá quando", TODAY) is None


def test_memory_crud_with_revisions(auth_client):
    person = make_person(auth_client, "Paula")
    created = auth_client.post(
        "/api/memories", json={"content": "Conversamos sobre música", "person_ids": [person["id"]], "occurred_text": "ontem"}
    )
    assert created.status_code == 201
    memory = created.json()
    assert memory["occurred_on"] == (date.today() - timedelta(days=1)).isoformat()

    edited = auth_client.patch(f"/api/memories/{memory['id']}", json={"content": "Conversamos sobre jazz"}).json()
    assert [r["change_type"] for r in edited["revisions"]] == ["created", "updated"]
    assert edited["revisions"][0]["snapshot"]["content"] == "Conversamos sobre música"

    # Editar sem mudar nada não cria revisão.
    same = auth_client.patch(f"/api/memories/{memory['id']}", json={"content": "Conversamos sobre jazz"}).json()
    assert len(same["revisions"]) == 2

    listing = auth_client.get("/api/memories", params={"q": "jazz"}).json()
    assert listing["total"] == 1
    assert auth_client.get("/api/memories", params={"person_id": person["id"]}).json()["total"] == 1

    assert auth_client.delete(f"/api/memories/{memory['id']}").status_code == 200
    assert auth_client.get(f"/api/memories/{memory['id']}").status_code == 404


def test_memory_with_unknown_person(auth_client):
    response = auth_client.post("/api/memories", json={"content": "x", "person_ids": ["naoexiste"]})
    assert response.status_code == 404


def test_interpretation_confirm(auth_client):
    memory = auth_client.post("/api/memories", json={"content": "Acho que ela gosta de rock", "status": "interpretation"}).json()
    confirmed = auth_client.post(f"/api/memories/{memory['id']}/confirm").json()
    assert confirmed["status"] == "confirmed"


def test_relationships_and_graph(auth_client):
    a = make_person(auth_client, "Ana", categories=["Amigos"])
    b = make_person(auth_client, "Bruno")
    rel = auth_client.post("/api/relationships", json={"source_id": a["id"], "target_id": b["id"], "type": "friendship", "label": "amigos da escola"})
    assert rel.status_code == 201
    assert auth_client.post("/api/relationships", json={"source_id": b["id"], "target_id": a["id"], "type": "friendship"}).status_code == 409
    assert auth_client.post("/api/relationships", json={"source_id": a["id"], "target_id": a["id"]}).status_code == 400
    assert auth_client.post("/api/relationships", json={"source_id": a["id"], "target_id": b["id"], "type": "work"}).status_code == 201

    detail = auth_client.get(f"/api/people/{b['id']}").json()
    assert {c["person"]["name"] for c in detail["relationships"]} == {"Ana"}

    graph = auth_client.get("/api/graph").json()
    assert len(graph["nodes"]) == 2 and len(graph["edges"]) == 2
    assert graph["nodes"][0]["x"] is None

    saved = auth_client.put("/api/graph/positions", json={"positions": [{"id": a["id"], "x": 10.5, "y": -20}]})
    assert saved.status_code == 200
    node = next(n for n in auth_client.get("/api/graph").json()["nodes"] if n["id"] == a["id"])
    assert (node["x"], node["y"]) == (10.5, -20)

    # Soltar uma estrela (posição nula) a devolve para a física do mapa.
    auth_client.put("/api/graph/positions", json={"positions": [{"id": a["id"], "x": None, "y": None}]})
    node = next(n for n in auth_client.get("/api/graph").json()["nodes"] if n["id"] == a["id"])
    assert node["x"] is None
    assert auth_client.put("/api/graph/positions", json={"positions": [{"id": a["id"], "x": 1, "y": None}]}).status_code == 422

    auth_client.delete("/api/graph/positions")
    assert all(n["x"] is None for n in auth_client.get("/api/graph").json()["nodes"])

    assert auth_client.delete(f"/api/relationships/{rel.json()['id']}").status_code == 200
    assert len(auth_client.get("/api/relationships").json()) == 1


def test_conflict_resolution(auth_client):
    from app.database import SessionLocal
    from app.models import Person
    from app.services.conflicts import open_conflict

    person = make_person(auth_client, "Gabi", occupation="Dentista")
    with SessionLocal() as db:
        open_conflict(db, db.get(Person, person["id"]), "occupation", {"value": "Dentista"}, {"value": "Médica"}, None)
        db.commit()
    conflicts = auth_client.get("/api/conflicts").json()
    assert len(conflicts) == 1
    resolved = auth_client.post(f"/api/conflicts/{conflicts[0]['id']}/resolve", json={"resolution": "accept_new"})
    assert resolved.json()["status"] == "resolved"
    assert auth_client.get(f"/api/people/{person['id']}").json()["occupation"] == "Médica"
    again = auth_client.post(f"/api/conflicts/{conflicts[0]['id']}/resolve", json={"resolution": "keep_existing"})
    assert again.status_code == 400


def test_demo_data_is_separate(auth_client):
    make_person(auth_client, "Pessoa Real")
    assert auth_client.post("/api/demo").json()["count"] == 4
    assert auth_client.post("/api/demo").status_code == 409
    assert auth_client.get("/api/dashboard").json()["has_demo_data"] is True
    assert auth_client.delete("/api/demo").json()["count"] == 4
    people = auth_client.get("/api/people").json()
    assert [p["name"] for p in people] == ["Pessoa Real"]
    assert auth_client.get("/api/memories").json()["total"] == 0
