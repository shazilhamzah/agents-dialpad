"""Project subfolder categorization: FolderStore, Store folder support, and HTTP API."""
import json

import pytest
from fastapi.testclient import TestClient

from agents_dialpad import config
from agents_dialpad.app import create_app
from agents_dialpad.store import FolderStore, Store


@pytest.fixture
def client_env(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DATA", tmp_path)
    monkeypatch.delenv("AG_TOKEN", raising=False)
    (tmp_path / "ws").mkdir()
    (tmp_path / "dialtone").mkdir()
    (tmp_path / "config.json").write_text(
        json.dumps({"projects": {"workspace": str(tmp_path / "ws"), "dialtone": str(tmp_path / "dialtone")}}),
        encoding="utf-8",
    )
    cfg, token = config.load()
    return TestClient(create_app(cfg, token)), {"Authorization": "Bearer " + token}, tmp_path


def test_store_folder_roundtrip_and_rename(tmp_path):
    s = Store(tmp_path)
    c1 = s.create("claude", "dialtone", "readonly", folder="Auth")
    c2 = s.create("claude", "dialtone", "readonly", folder="UI")
    c3 = s.create("claude", "other", "readonly", folder="Auth")
    assert c1["folder"] == "Auth"
    listed = {c["id"]: c for c in s.list()}
    assert listed[c1["id"]]["folder"] == "Auth"
    assert listed[c2["id"]]["folder"] == "UI"

    moved = s.rename_folder("dialtone", "Auth", "Security")
    assert moved == 1
    assert s.get(c1["id"])["folder"] == "Security"
    assert s.get(c2["id"])["folder"] == "UI"
    assert s.get(c3["id"])["folder"] == "Auth"

    s.rename_folder("dialtone", "Security", "")
    assert s.get(c1["id"])["folder"] == ""

    # Case-insensitive rename
    c4 = s.create("claude", "dialtone", "readonly", folder="Auth/OAuth")
    assert s.rename_folder("dialtone", "auth", "Identity") == 1
    assert s.get(c4["id"])["folder"] == "Identity/OAuth"


def test_folder_store_crud_and_persistence(tmp_path):
    p = tmp_path / "folders.json"
    fs = FolderStore(p)
    assert fs.list() == {}

    name, folders = fs.create("dialtone", "  Bug   Fixes ")
    assert name == "Bug Fixes"
    assert folders == ["Bug Fixes"]

    with pytest.raises(ValueError, match="already exists"):
        fs.create("dialtone", "bug fixes")

    fs.create("dialtone", "Auth")
    assert fs.list_project("dialtone") == ["Auth", "Bug Fixes"]

    assert fs.ensure("dialtone", "auth") == "Auth"
    assert fs.ensure("dialtone", "Perf") == "Perf"

    new_name, updated = fs.rename("dialtone", "Bug Fixes", "Bugs")
    assert new_name == "Bugs"
    assert updated == ["Auth", "Bugs", "Perf"]

    with pytest.raises(ValueError, match="already exists"):
        fs.rename("dialtone", "Bugs", "auth")

    with pytest.raises(KeyError):
        fs.rename("dialtone", "DoesNotExist", "Other")

    # Reload from disk
    fs2 = FolderStore(p)
    assert fs2.list_project("dialtone") == ["Auth", "Bugs", "Perf"]

    remaining = fs2.delete("dialtone", "Bugs")
    assert remaining == ["Auth", "Perf"]

    # Nested folder creation, ancestor creation, rename cascade, and delete cascade
    created, all_folders = fs2.create("dialtone", "OAuth", parent="Auth")
    assert created == "Auth/OAuth"
    assert "Auth/OAuth" in all_folders

    created2, all_folders2 = fs2.create("dialtone", "Backend/API/V2")
    assert created2 == "Backend/API/V2"
    assert "Backend" in all_folders2 and "Backend/API" in all_folders2 and "Backend/API/V2" in all_folders2

    with pytest.raises(ValueError, match="inside itself"):
        fs2.rename("dialtone", "Backend", "Backend/Sub")

    ren_path, after_ren = fs2.rename("dialtone", "Backend", "Server")
    assert ren_path == "Server"
    assert "Server/API" in after_ren and "Server/API/V2" in after_ren
    assert not any(f.startswith("Backend") for f in after_ren)

    after_del = fs2.delete("dialtone", "Server/API")
    assert "Server" in after_del
    assert "Server/API" not in after_del
    assert "Server/API/V2" not in after_del


def test_folder_api_lifecycle_and_move_chat(client_env):
    client, h, _ = client_env
    with client:
        r = client.post("/api/projects/dialtone/folders", headers=h, json={"name": "Frontend"})
        assert r.status_code == 200, r.text
        assert r.json()["folders"] == ["Frontend"]

        # Duplicate rejected
        dup = client.post("/api/projects/dialtone/folders", headers=h, json={"name": "frontend"})
        assert dup.status_code == 400

        # Unknown project rejected
        unk = client.post("/api/projects/nope/folders", headers=h, json={"name": "Misc"})
        assert unk.status_code == 404

        # Create a chat in project root, then move to Frontend
        c = client.post("/api/chats", headers=h, json={"provider": "claude", "project": "dialtone", "mode": "readonly"})
        assert c.status_code == 200, c.text
        cid = c.json()["id"]
        assert c.json()["folder"] == ""

        mv = client.patch(f"/api/chats/{cid}", headers=h, json={"folder": "Frontend"})
        assert mv.status_code == 200
        assert mv.json()["folder"] == "Frontend"

        # GET /api/chats reflects both folders and chat.folder
        listed = client.get("/api/chats", headers=h).json()
        assert listed["folders"] == {"dialtone": ["Frontend"]}
        assert listed["chats"][0]["folder"] == "Frontend"

        # Rename folder moves chat along with it
        ren = client.patch("/api/projects/dialtone/folders", headers=h, json={"old_name": "Frontend", "name": "UI"})
        assert ren.status_code == 200
        assert ren.json()["folders"] == ["UI"]
        assert ren.json()["moved"] == 1
        assert client.get(f"/api/chats/{cid}", headers=h).json()["folder"] == "UI"

        # Delete folder uncategorizes chat without deleting it
        d = client.delete("/api/projects/dialtone/folders", headers=h, params={"name": "UI"})
        assert d.status_code == 200
        assert d.json()["folders"] == []
        assert d.json()["moved"] == 1
        chat_after = client.get(f"/api/chats/{cid}", headers=h).json()
        assert chat_after["folder"] == ""

        # Moving a chat directly to a new folder name auto-creates it
        mv2 = client.patch(f"/api/chats/{cid}", headers=h, json={"folder": "Refactor"})
        assert mv2.status_code == 200
        assert client.get("/api/projects/dialtone/folders", headers=h).json()["folders"] == ["Refactor"]

        # Moving back to root clears folder
        mv3 = client.patch(f"/api/chats/{cid}", headers=h, json={"folder": ""})
        assert mv3.status_code == 200
        assert mv3.json()["folder"] == ""

        # Nested folders via API: create parent + child, rename parent cascades, delete child moves chat to parent
        sub = client.post("/api/projects/dialtone/folders", headers=h, json={"name": "OAuth", "parent": "Backend/Auth"})
        assert sub.status_code == 200, sub.text
        assert sub.json()["name"] == "Backend/Auth/OAuth"
        assert "Backend" in sub.json()["folders"] and "Backend/Auth" in sub.json()["folders"]

        client.patch(f"/api/chats/{cid}", headers=h, json={"folder": "Backend/Auth/OAuth"})
        ren_parent = client.patch("/api/projects/dialtone/folders", headers=h, json={"old_name": "Backend", "name": "Server"})
        assert ren_parent.status_code == 200
        assert client.get(f"/api/chats/{cid}", headers=h).json()["folder"] == "Server/Auth/OAuth"

        del_mid = client.delete("/api/projects/dialtone/folders", headers=h, params={"name": "Server/Auth"})
        assert del_mid.status_code == 200
        assert client.get(f"/api/chats/{cid}", headers=h).json()["folder"] == "Server"
