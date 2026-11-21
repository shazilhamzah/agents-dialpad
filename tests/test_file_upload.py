"""Uploading files and creating folders inside a project from the phone's Files browser."""
from __future__ import annotations

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from agents_dialpad import config, files
from agents_dialpad.app import create_app


@pytest.fixture
def env(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DATA", tmp_path / "data")
    monkeypatch.delenv("AG_TOKEN", raising=False)
    (tmp_path / "data").mkdir()
    ws = tmp_path / "ws"
    (ws / "docs").mkdir(parents=True)

    def make(**extra):
        (tmp_path / "data" / "config.json").write_text(
            json.dumps({"projects": {"workspace": str(ws)}, **extra}), encoding="utf-8"
        )
        cfg, token = config.load()
        return TestClient(create_app(cfg, token)), {"Authorization": "Bearer " + token}, ws

    return make


def put(client, h, path, name, data=b"hello", **params):
    q = {"path": path, "name": name, **params}
    return client.put("/api/projects/workspace/files/upload", params=q, content=data, headers=h)


def test_upload_into_subfolder(env):
    client, h, ws = env()
    r = put(client, h, "docs", "report.docx", b"abc")
    assert r.status_code == 200, r.text
    assert r.json() == {"name": "report.docx", "path": "docs/report.docx", "size": 3, "renamed": False}
    assert (ws / "docs" / "report.docx").read_bytes() == b"abc"
    assert not [p for p in (ws / "docs").iterdir() if p.name.endswith(".part")]


def test_upload_to_project_root_and_keeps_spaces(env):
    client, h, ws = env()
    r = put(client, h, "", "My Notes.pdf")
    assert r.status_code == 200
    assert (ws / "My Notes.pdf").exists()


def test_upload_does_not_overwrite_by_default(env):
    client, h, ws = env()
    (ws / "docs" / "a.txt").write_text("old")
    r = put(client, h, "docs", "a.txt", b"new")
    assert r.json()["name"] == "a (2).txt"
    assert r.json()["renamed"] is True
    assert (ws / "docs" / "a.txt").read_text() == "old"
    r = put(client, h, "docs", "a.txt", b"newer", overwrite=1)
    assert r.json()["name"] == "a.txt"
    assert (ws / "docs" / "a.txt").read_text() == "newer"


@pytest.mark.parametrize("path", ["../", "..", "/etc", "docs/../..", ".git", "C:/x"])
def test_upload_rejects_bad_folders(env, path):
    client, h, ws = env()
    (ws / ".git").mkdir()
    r = put(client, h, path, "x.txt")
    assert r.status_code in (400, 404)


@pytest.mark.parametrize("name", [".env", "id_rsa", "server.pem", ".git", "..", "a:b.txt", "CON.txt", "bad.", "x\x01y"])
def test_upload_rejects_bad_names(env, name):
    client, h, ws = env()
    r = put(client, h, "docs", name)
    assert r.status_code == 400
    assert list((ws / "docs").iterdir()) == []


def test_upload_name_with_slashes_keeps_only_basename(env):
    client, h, ws = env()
    r = put(client, h, "docs", "../../evil.txt")
    assert r.status_code == 200
    assert r.json()["path"] == "docs/evil.txt"


def test_upload_size_limit(env):
    client, h, ws = env(file_upload_max_mb=1)
    r = put(client, h, "docs", "big.bin", b"x" * (1024 * 1024 + 1))
    assert r.status_code == 413
    assert list((ws / "docs").iterdir()) == []


def test_upload_and_mkdir_can_be_disabled(env):
    client, h, ws = env(file_upload=False)
    assert put(client, h, "docs", "a.txt").status_code == 404
    r = client.post("/api/projects/workspace/files/mkdir", json={"path": "", "name": "new"}, headers=h)
    assert r.status_code == 404
    assert client.get("/api/info", headers=h).json()["file_upload"] is False


def test_upload_needs_token(env):
    client, h, ws = env()
    assert put(client, {}, "docs", "a.txt").status_code == 401


def test_mkdir(env):
    client, h, ws = env()
    r = client.post("/api/projects/workspace/files/mkdir", json={"path": "docs", "name": "Week 1"}, headers=h)
    assert r.status_code == 200
    assert r.json() == {"name": "Week 1", "path": "docs/Week 1"}
    assert (ws / "docs" / "Week 1").is_dir()
    r = client.post("/api/projects/workspace/files/mkdir", json={"path": "docs", "name": "Week 1"}, headers=h)
    assert r.status_code == 409
    r = client.post("/api/projects/workspace/files/mkdir", json={"path": "docs", "name": ".git"}, headers=h)
    assert r.status_code == 400


def test_unique_child_handles_dotfiles(tmp_path: Path):
    (tmp_path / ".bashrc").write_text("")
    assert files.unique_child(tmp_path, ".bashrc").name == ".bashrc (2)"


def test_upload_overwrite_blocked_when_agent_active(env, monkeypatch):
    client, h, ws = env()
    (ws / "docs" / "a.txt").write_text("old")
    monkeypatch.setattr("agents_dialpad.runs.RunManager.active_in_project", lambda self, p: True)
    r = put(client, h, "docs", "a.txt", b"new", overwrite=1)
    assert r.status_code == 409
    assert (ws / "docs" / "a.txt").read_text() == "old"


def test_upload_list_dir_hides_part_and_sweeps_stale_on_startup(tmp_path, monkeypatch):
    import os, time
    monkeypatch.setattr(config, "DATA", tmp_path / "data")
    monkeypatch.delenv("AG_TOKEN", raising=False)
    (tmp_path / "data").mkdir()
    ws = tmp_path / "ws"
    (ws / "docs").mkdir(parents=True)
    stale = ws / "docs" / ".dialpad-upload-deadbeef.part"
    fresh = ws / "docs" / ".dialpad-upload-cafebabe.part"
    stale.write_bytes(b"old")
    fresh.write_bytes(b"new")
    old_t = time.time() - 7200
    os.utime(stale, (old_t, old_t))

    listing = files.list_dir(ws, "docs", data_dir=tmp_path / "data")
    assert listing["entries"] == []

    (tmp_path / "data" / "config.json").write_text(
        json.dumps({"projects": {"workspace": str(ws)}}), encoding="utf-8"
    )
    cfg, token = config.load()
    with TestClient(create_app(cfg, token)):
        assert not stale.exists()
        assert fresh.exists()


def test_upload_max_mb_clamped_and_safe(env):
    client, h, ws = env(file_upload_max_mb="not-an-int")
    assert client.get("/api/info", headers=h).json()["file_upload_max_mb"] == 200
    client2, h2, ws2 = env(file_upload_max_mb=99999)
    assert client2.get("/api/info", headers=h2).json()["file_upload_max_mb"] == 2048
    client3, h3, ws3 = env(file_upload_max_mb=0)
    assert client3.get("/api/info", headers=h3).json()["file_upload_max_mb"] == 1


def test_mkdir_dangling_symlink_returns_409(env):
    client, h, ws = env()
    (ws / "docs" / "dangling").symlink_to(ws / "docs" / "missing")
    r = client.post("/api/projects/workspace/files/mkdir", json={"path": "docs", "name": "dangling"}, headers=h)
    assert r.status_code == 409


def test_upload_too_many_utf8_bytes_returns_400(env):
    client, h, ws = env()
    long_utf8 = "é" * 150  # 150 chars < 200, but 300 UTF-8 bytes > 255
    r = put(client, h, "docs", long_utf8)
    assert r.status_code == 400


def test_upload_overwrite_ask_returns_409_exists(env):
    client, h, ws = env()
    (ws / "docs" / "a.txt").write_text("old")
    r = put(client, h, "docs", "a.txt", b"new", overwrite="ask")
    assert r.status_code == 409
    assert r.json()["exists"] is True
    assert (ws / "docs" / "a.txt").read_text() == "old"


def test_delete_chat_upload(env):
    client, h, ws = env()
    chat = client.post("/api/chats", json={"provider": "claude", "project": "workspace", "mode": "readonly"}, headers=h).json()
    cid = chat["id"]
    up = client.put(f"/api/chats/{cid}/uploads", params={"name": "note.txt"}, content=b"hello", headers=h)
    assert up.status_code == 200
    stored = up.json()["name"]
    d = client.delete(f"/api/chats/{cid}/uploads/{stored}", headers=h)
    assert d.status_code == 200
    assert d.json() == {"ok": True}
    # Second delete is idempotent
    assert client.delete(f"/api/chats/{cid}/uploads/{stored}", headers=h).status_code == 200
