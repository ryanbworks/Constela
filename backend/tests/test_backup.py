from tests.conftest import make_person


def test_backup_and_restore_keeps_login(auth_client):
    make_person(auth_client, "Antes do Backup")
    backup = auth_client.post("/api/backups")
    assert backup.status_code == 201
    name = backup.json()["name"]

    make_person(auth_client, "Depois do Backup")
    assert len(auth_client.get("/api/people").json()) == 2

    restored = auth_client.post(f"/api/backups/{name}/restore")
    assert restored.status_code == 200, restored.text
    # Continua logado e os dados voltaram ao estado do backup.
    assert [p["name"] for p in auth_client.get("/api/people").json()] == ["Antes do Backup"]
    # Um backup de segurança foi criado antes de restaurar.
    names = [b["name"] for b in auth_client.get("/api/backups").json()]
    assert any("antes-restauracao" in n for n in names)

    download = auth_client.get(f"/api/backups/{name}/download")
    assert download.status_code == 200
    assert download.content[:2] == b"PK"


def test_backup_name_is_validated(auth_client):
    assert auth_client.get("/api/backups/..%2Fbrain.db/download").status_code == 404
    assert auth_client.post("/api/backups/qualquer.zip/restore").status_code == 400


def test_upload_rejects_non_backup(auth_client):
    response = auth_client.post("/api/backups/upload", files={"file": ("x.zip", b"nao e zip", "application/zip")})
    assert response.status_code == 400


def test_export_json(auth_client):
    make_person(auth_client, "Exportada")
    response = auth_client.get("/api/export")
    assert response.status_code == 200
    assert response.json()["people"][0]["name"] == "Exportada"
