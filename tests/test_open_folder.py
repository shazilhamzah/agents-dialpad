"""Tests for Open Folder browsing, project opening/closing, and nested project scoping."""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from agents_dialpad import config
from agents_dialpad.app import create_app
from agents_dialpad.providers import antigravity, codex

FAKES = Path(__file__).parent / "fake_agents"


@pytest.fixture
def env(tmp_path, monkeypatch):
    data_dir = tmp_path / "data"
    data_dir.mkdir()
    ws_dir = data_dir / "workspace"
    ws_dir.mkdir()
    monkeypatch.setattr(config, "DATA", data_dir)
    monkeypatch.delenv("AG_TOKEN", raising=False)
    monkeypatch.setenv("AG_CLAUDE", sys.executable)
    monkeypatch.setenv("AG_CLAUDE_ARGS", json.dumps([str(FAKES / "fake_claude.py")]))
    monkeypatch.setenv("AG_AGY", sys.executable)
    monkeypatch.setenv("AG_AGY_ARGS", json.dumps([str(FAKES / "fake_agy.py")]))
    monkeypatch.setenv("AG_CODEX", sys.executable)
    monkeypatch.setenv("AG_CODEX_ARGS", json.dumps([str(FAKES / "fake_codex.py")]))
    monkeypatch.setenv("FAKE_LOG", str(data_dir / "calls.jsonl"))
    monkeypatch.setattr(antigravity, "_models_cache", None)
    monkeypatch.setattr(antigravity, "_limits_cache", None)
    monkeypatch.setattr(codex, "_status_cache", None)

    def make(**extra):
        cfg_data = {"projects": {"workspace": str(ws_dir)}, **extra}
        (data_dir / "config.json").write_text(json.dumps(cfg_data), encoding="utf-8")
        cfg, token = config.load()
        return TestClient(create_app(cfg, token)), {"Authorization": "Bearer " + token}, data_dir

    return make


def test_fs_roots_auth_and_disable(env):
    client, h, _ = env()
    with client:
        assert client.get("/api/fs/roots").status_code == 401
        r = client.get("/api/fs/roots", headers=h)
        assert r.status_code == 200, r.text
        body = r.json()
        assert isinstance(body["default"], str) and body["default"]
        assert isinstance(body["roots"], list) and len(body["roots"]) >= 1

    client_off, h_off, _ = env(allow_open_folder=False)
    with client_off:
        assert client_off.get("/api/fs/roots", headers=h_off).status_code == 403
        info = client_off.get("/api/info", headers=h_off).json()
        assert info["allow_open_folder"] is False


def test_fs_list_nested_hidden_and_denylist(env, tmp_path):
    host = tmp_path / "host"
    nested = host / "uni" / "IS" / "Project"
    nested.mkdir(parents=True)
    (nested / ".git").mkdir()
    (host / "uni" / ".hidden_dir").mkdir()
    (host / "uni" / ".ssh").mkdir()
    (host / "uni" / ".aws").mkdir()
    (host / "uni" / "readme.txt").write_text("file, not dir", encoding="utf-8")

    client, h, data_dir = env()
    with client:
        r = client.get("/api/fs/list", headers=h, params={"path": str(host / "uni")})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["path"] == str((host / "uni").resolve())
        assert d["parent"] == str(host.resolve())
        assert d["crumbs"][-1]["label"] == "uni"
        names = [e["name"] for e in d["entries"]]
        assert names == ["IS"]

        # Hidden toggle reveals normal dotfiles but never .git or DENY_DIRS
        r_hid = client.get("/api/fs/list", headers=h, params={"path": str(host / "uni"), "show_hidden": 1})
        assert r_hid.status_code == 200
        hid_names = [e["name"] for e in r_hid.json()["entries"]]
        assert ".hidden_dir" in hid_names
        assert ".ssh" not in hid_names
        assert ".aws" not in hid_names

        # Subfolder detects git repo
        r_is = client.get("/api/fs/list", headers=h, params={"path": str(host / "uni" / "IS")})
        assert r_is.status_code == 200
        proj_entry = next(e for e in r_is.json()["entries"] if e["name"] == "Project")
        assert proj_entry["is_git"] is True
        assert proj_entry["existing_project"] is None

        # Forbidden directories cannot be listed directly
        assert client.get("/api/fs/list", headers=h, params={"path": str(data_dir)}).status_code == 403
        assert client.get("/api/fs/list", headers=h, params={"path": str(host / "uni" / ".ssh")}).status_code == 403
        assert client.get("/api/fs/list", headers=h, params={"path": str(nested / ".git")}).status_code == 403

        # Missing path -> 404, file path -> 400
        assert client.get("/api/fs/list", headers=h, params={"path": str(host / "nope")}).status_code == 404
        assert client.get("/api/fs/list", headers=h, params={"path": str(host / "uni" / "readme.txt")}).status_code == 400


def test_fs_mkdir_creates_and_validates(env, tmp_path):
    host = tmp_path / "host"
    host.mkdir()
    client, h, data_dir = env()
    with client:
        r = client.post("/api/fs/mkdir", headers=h, json={"parent": str(host), "name": "NewProj"})
        assert r.status_code == 200, r.text
        assert r.json()["name"] == "NewProj"
        assert (host / "NewProj").is_dir()

        # Duplicate -> 409
        assert client.post("/api/fs/mkdir", headers=h, json={"parent": str(host), "name": "NewProj"}).status_code == 409
        # Reserved/denied names -> 400
        assert client.post("/api/fs/mkdir", headers=h, json={"parent": str(host), "name": ".git"}).status_code == 400
        assert client.post("/api/fs/mkdir", headers=h, json={"parent": str(host), "name": ".ssh"}).status_code == 400
        # Inside data_dir -> 403
        assert client.post("/api/fs/mkdir", headers=h, json={"parent": str(data_dir), "name": "evil"}).status_code == 403


def test_open_nested_project_scopes_agent_and_files(env, tmp_path):
    docs = tmp_path / "Documents"
    uni = docs / "uni"
    is_proj = uni / "IS" / "Project"
    ai_proj = uni / "AI" / "Project"
    is_proj.mkdir(parents=True)
    ai_proj.mkdir(parents=True)
    (uni / "parent_only.txt").write_text("parent", encoding="utf-8")
    (is_proj / "main.py").write_text("print('is project')\n", encoding="utf-8")

    client, h, data_dir = env(scan_dirs=[str(docs)])
    with client:
        # Before opening, only "uni" (top-level under scan_dirs) and "workspace" exist
        info0 = client.get("/api/info", headers=h).json()
        assert "uni" in info0["projects"]
        assert "Project" not in info0["projects"]

        # Open nested Documents/uni/IS/Project
        r1 = client.post("/api/projects/open", headers=h, json={"path": str(is_proj)})
        assert r1.status_code == 200, r1.text
        d1 = r1.json()
        assert d1["project"] == "Project"
        assert Path(d1["path"]).resolve() == is_proj.resolve()
        assert d1["created"] is True
        assert "Project" in d1["projects"]
        assert Path(d1["project_paths"]["Project"]).resolve() == is_proj.resolve()

        # Persisted in config.json without polluting config.json with auto-scanned dirs
        saved_cfg = json.loads((data_dir / "config.json").read_text(encoding="utf-8"))
        assert Path(saved_cfg["projects"]["Project"]).resolve() == is_proj.resolve()
        assert "uni" not in saved_cfg["projects"]

        # Re-opening the same folder returns created=False and reuses the same project
        r1_again = client.post("/api/projects/open", headers=h, json={"path": str(is_proj)})
        assert r1_again.status_code == 200
        assert r1_again.json()["project"] == "Project"
        assert r1_again.json()["created"] is False

        # Opening a second folder with the same leaf name disambiguates using parent folder
        r2 = client.post("/api/projects/open", headers=h, json={"path": str(ai_proj)})
        assert r2.status_code == 200, r2.text
        assert r2.json()["project"] == "AI - Project"
        assert r2.json()["created"] is True

        # Custom name validation and conflict handling
        assert client.post("/api/projects/open", headers=h, json={"path": str(docs), "name": "a/b"}).status_code == 400
        assert client.post("/api/projects/open", headers=h, json={"path": str(docs), "name": "Project"}).status_code == 409

        # Forbidden targets rejected
        assert client.post("/api/projects/open", headers=h, json={"path": str(data_dir)}).status_code == 403
        assert client.post("/api/projects/open", headers=h, json={"path": str(data_dir / "chats")}).status_code == 403
        (is_proj / ".git").mkdir()
        assert client.post("/api/projects/open", headers=h, json={"path": str(is_proj / ".git")}).status_code == 403

        # End-to-end: file viewer & agent cwd are strictly scoped to Documents/uni/IS/Project
        files_res = client.get("/api/projects/Project/files", headers=h)
        assert files_res.status_code == 200
        entry_names = [e["name"] for e in files_res.json()["entries"]]
        assert entry_names == ["main.py"]
        assert "parent_only.txt" not in entry_names

        chat = client.post("/api/chats", headers=h, json={"provider": "codex", "project": "Project", "mode": "readonly"})
        assert chat.status_code == 200, chat.text
        cid = chat.json()["id"]
        assert Path(client.get(f"/api/chats/{cid}", headers=h).json()["project_path"]).resolve() == is_proj.resolve()

        assert client.post(f"/api/chats/{cid}/messages", headers=h, json={"text": "hello scoped"}).status_code == 202
        with client.stream("GET", f"/api/chats/{cid}/stream?start=0", headers=h) as stream_res:
            events = [json.loads(line) for line in stream_res.iter_lines() if line and '"ping"' not in line]
        text = "".join(e.get("text", "") for e in events if e["type"] == "text")
        meta = json.loads(text.split(" ", 1)[1])
        assert os.path.normcase(str(Path(meta["cwd"]).resolve())) == os.path.normcase(str(is_proj.resolve()))


def test_open_project_disabled_and_delete_project(env, tmp_path):
    docs = tmp_path / "Documents"
    sub = docs / "uni"
    sub.mkdir(parents=True)

    client_off, h_off, _ = env(allow_open_folder=False)
    with client_off:
        assert client_off.post("/api/projects/open", headers=h_off, json={"path": str(sub)}).status_code == 403
        assert client_off.delete("/api/projects/workspace", headers=h_off).status_code == 403

    client, h, _ = env(scan_dirs=[str(docs)])
    with client:
        info = client.get("/api/info", headers=h).json()
        assert "uni" in info["projects"]

        d = client.delete("/api/projects/uni", headers=h)
        assert d.status_code == 200, d.text
        assert "uni" not in d.json()["projects"]

        # Refreshing /api/info does not resurrect a closed scanned folder
        info_after = client.get("/api/info", headers=h).json()
        assert "uni" not in info_after["projects"]
        assert client.delete("/api/projects/uni", headers=h).status_code == 404

        # Re-opening explicitly un-ignores it
        reopen = client.post("/api/projects/open", headers=h, json={"path": str(sub)})
        assert reopen.status_code == 200
        assert "uni" in reopen.json()["projects"]
