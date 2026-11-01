import io
from datetime import date

from tests.conftest import make_person

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


def test_create_and_read_person(auth_client):
    person = make_person(
        auth_client,
        "Marina Souza",
        nicknames=["Mari", "mari", " "],
        categories=["Amigos"],
        occupation="Designer",
        birth={"day": 12, "month": 3},
        attributes=[{"kind": "like", "value": "gatos"}, {"kind": "like", "value": "Gatos"}],
    )
    assert person["nicknames"] == ["Mari"]
    assert person["birth"] == {"day": 12, "month": 3, "year": None}
    assert [a["value"] for a in person["attributes"]] == ["gatos"]  # duplicata ignorada
    detail = auth_client.get(f"/api/people/{person['id']}").json()
    assert detail["occupation"] == "Designer"
    assert detail["description"] is None  # campo desconhecido continua vazio


def test_validation(auth_client):
    assert auth_client.post("/api/people", json={"name": "   "}).status_code == 422
    assert auth_client.post("/api/people", json={"name": "X", "birth": {"day": 31, "month": 2}}).status_code == 422
    assert auth_client.post("/api/people", json={"name": "X", "birth": {"day": 5}}).status_code == 422
    assert auth_client.post("/api/people", json={"name": "X", "campo_extra": 1}).status_code == 422


def test_search_filter_and_categories(auth_client):
    make_person(auth_client, "João Pereira", nicknames=["Jota"], categories=["Trabalho"])
    make_person(auth_client, "Ana Lima", categories=["Família", "Amigos"])
    make_person(auth_client, "Bia", categories=["amigos"])

    assert [p["name"] for p in auth_client.get("/api/people", params={"q": "joao"}).json()] == ["João Pereira"]
    assert [p["name"] for p in auth_client.get("/api/people", params={"q": "jota"}).json()] == ["João Pereira"]
    friends = auth_client.get("/api/people", params={"category": "Amigos"}).json()
    assert {p["name"] for p in friends} == {"Ana Lima", "Bia"}
    categories = auth_client.get("/api/people/categories").json()
    assert {"name": "Amigos", "count": 2} in categories


def test_duplicates(auth_client):
    make_person(auth_client, "Marina Souza", nicknames=["Mari"])
    candidates = auth_client.get("/api/people/duplicates", params={"name": "Marina"}).json()
    assert candidates[0]["name"] == "Marina Souza"
    assert auth_client.get("/api/people/duplicates", params={"name": "Mari"}).json()[0]["reason"] == "Mesmo nome ou apelido"
    assert auth_client.get("/api/people/duplicates", params={"name": "Pedro"}).json() == []


def test_update_and_clear_fields(auth_client):
    person = make_person(auth_client, "Carlos", occupation="Professor", birth={"day": 1, "month": 1, "year": 1990})
    updated = auth_client.patch(
        f"/api/people/{person['id']}", json={"occupation": "", "birth": None, "is_favorite": True}
    ).json()
    assert updated["occupation"] is None
    assert updated["birth"] is None
    assert updated["is_favorite"] is True


def test_attributes_and_gifts(auth_client):
    person = make_person(auth_client, "Lia")
    attr = auth_client.post(f"/api/people/{person['id']}/attributes", json={"kind": "dislike", "value": "café"})
    assert attr.status_code == 201
    assert auth_client.post(f"/api/people/{person['id']}/attributes", json={"kind": "dislike", "value": "Café"}).status_code == 409
    gift = auth_client.post(
        f"/api/people/{person['id']}/gifts", json={"description": "Livro", "given_on": "2025-12-25", "occasion": "Natal"}
    )
    assert gift.status_code == 201
    detail = auth_client.get(f"/api/people/{person['id']}").json()
    assert detail["gifts"][0]["description"] == "Livro"
    assert auth_client.delete(f"/api/attributes/{attr.json()['id']}").status_code == 200
    assert auth_client.delete(f"/api/gifts/{gift.json()['id']}").status_code == 200
    assert auth_client.get(f"/api/people/{person['id']}").json()["attributes"] == []


def test_photo_upload_validates_content(auth_client):
    person = make_person(auth_client, "Rui")
    fake = auth_client.post(
        f"/api/people/{person['id']}/photo", files={"file": ("foto.png", io.BytesIO(b"<script>"), "image/png")}
    )
    assert fake.status_code == 400
    ok = auth_client.post(f"/api/people/{person['id']}/photo", files={"file": ("foto.png", io.BytesIO(PNG), "image/png")})
    assert ok.status_code == 200
    url = ok.json()["photo_url"]
    image = auth_client.get(url)
    assert image.status_code == 200
    assert image.headers["content-type"] == "image/png"
    assert auth_client.delete(f"/api/people/{person['id']}/photo").json()["photo_url"] is None


def test_delete_person_with_memories(auth_client):
    a = make_person(auth_client, "Alice")
    b = make_person(auth_client, "Beto")
    only_a = auth_client.post("/api/memories", json={"content": "Só da Alice", "person_ids": [a["id"]]}).json()
    shared = auth_client.post("/api/memories", json={"content": "Alice e Beto", "person_ids": [a["id"], b["id"]]}).json()

    assert auth_client.delete(f"/api/people/{a['id']}", params={"delete_memories": True}).status_code == 200
    assert auth_client.get(f"/api/people/{a['id']}").status_code == 404
    assert auth_client.get(f"/api/memories/{only_a['id']}").status_code == 404
    remaining = auth_client.get(f"/api/memories/{shared['id']}").json()
    assert [p["name"] for p in remaining["people"]] == ["Beto"]


def test_timeline_and_dashboard(auth_client):
    today = date.today()
    person = make_person(auth_client, "Duda", birth={"day": today.day, "month": today.month})
    auth_client.post("/api/memories", json={"content": "Fomos ao cinema", "person_ids": [person["id"]], "kind": "event", "occurred_on": today.isoformat(), "important": True})
    timeline = auth_client.get(f"/api/people/{person['id']}/timeline").json()
    assert {item["type"] for item in timeline} == {"memory", "person_created"}

    dash = auth_client.get("/api/dashboard").json()
    assert dash["people_count"] == 1
    assert dash["upcoming_birthdays"][0]["days_until"] == 0
    assert dash["highlights"][0]["content"] == "Fomos ao cinema"


def test_global_search(auth_client):
    person = make_person(auth_client, "Fábio")
    auth_client.post("/api/memories", json={"content": "Viagem para a praia em janeiro", "person_ids": [person["id"]]})
    result = auth_client.get("/api/search", params={"q": "praia"}).json()
    assert result["memories"][0]["people"][0]["name"] == "Fábio"
    assert auth_client.get("/api/search", params={"q": "fabio"}).json()["people"][0]["name"] == "Fábio"
