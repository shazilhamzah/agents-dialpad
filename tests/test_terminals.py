"""Unit and integration tests for multi-kind interactive terminals."""
from __future__ import annotations

import json
import os
import sys
import time

import pytest
from fastapi.testclient import TestClient

from agents_dialpad import config, terminals
from agents_dialpad.app import create_app


@pytest.fixture
def term_env(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DATA", tmp_path)
    monkeypatch.delenv("AG_TOKEN", raising=False)
    ws = tmp_path / "ws"
    ws.mkdir()

    def make(**extra):
        (tmp_path / "config.json").write_text(
            json.dumps({"projects": {"workspace": str(ws)}, **extra}),
            encoding="utf-8",
        )
        cfg, token = config.load()
        return TestClient(create_app(cfg, token)), {"Authorization": "Bearer " + token}, ws

    return make


def test_detect_shells_finds_host_shells_and_python():
    shells = terminals.detect_shells()
    ids = {s["id"] for s in shells}
    assert "python" in ids
    if os.name == "nt":
        assert "cmd" in ids
        assert "powershell" in ids
        for s in shells:
            if s["id"] == "git-bash":
                assert "system32" not in s["path"].lower()
    else:
        assert "sh" in ids or "bash" in ids


def test_normalize_custom_shells_validates_and_rejects_bad():
    raw = [
        {"id": "my-py", "label": "Custom Python", "argv": [sys.executable, "-i"], "prompt": "py>"},
        {"id": "Bad Id!", "label": "Nope", "argv": ["sh"]},
        {"id": "empty-argv", "label": "Empty", "argv": []},
        {"id": "my-py", "label": "Duplicate", "argv": ["sh"]},
        {"id": "bad-prompt", "label": "Long", "argv": ["sh"], "prompt": "x" * 20},
    ]
    clean, problems = terminals.normalize_custom_shells(raw)
    assert len(clean) == 1
    assert clean[0]["id"] == "my-py"
    assert len(problems) == 4


def _read_stream_until(client, h, sid, needle: str, timeout: float = 5.0) -> list[dict]:
    """Send commands first or read bounded NDJSON events until needle appears or process exits."""
    events: list[dict] = []
    deadline = time.time() + timeout
    with client.stream("GET", f"/api/terminals/{sid}/stream?start=0", headers=h) as r:
        assert r.status_code == 200
        for line in r.iter_lines():
            if not line or '"ping"' in line:
                if time.time() > deadline:
                    break
                continue
            ev = json.loads(line)
            events.append(ev)
            if ev.get("type") == "output" and needle in (ev.get("data") or ""):
                break
            if ev.get("type") == "exit":
                break
            if time.time() > deadline:
                break
    return events


def test_terminals_require_auth(term_env):
    client, h, _ws = term_env()
    with client:
        assert client.get("/api/terminals").status_code == 401
        assert client.post("/api/terminals", json={"shell": "python", "project": "workspace"}).status_code == 401


def test_terminals_disabled_returns_403(term_env):
    client, h, _ws = term_env(terminals=False)
    with client:
        info = client.get("/api/info", headers=h).json()
        assert info["terminals"] is False
        assert info["terminal_shells"] == []
        assert client.get("/api/terminals", headers=h).status_code == 403
        assert client.post("/api/terminals", headers=h, json={"shell": "python", "project": "workspace"}).status_code == 403


def test_terminal_python_repl_stateful_lifecycle(term_env):
    client, h, ws = term_env()
    with client:
        info = client.get("/api/info", headers=h).json()
        assert info["terminals"] is True
        assert any(s["id"] == "python" for s in info["terminal_shells"])

        # Bad shell / bad project
        assert client.post("/api/terminals", headers=h, json={"shell": "no-such-shell", "project": "workspace"}).status_code == 400
        assert client.post("/api/terminals", headers=h, json={"shell": "python", "project": "missing-proj"}).status_code == 400

        # Create python REPL
        r = client.post("/api/terminals", headers=h, json={"shell": "python", "project": "workspace"})
        assert r.status_code == 200, r.text
        sess = r.json()
        sid = sess["id"]
        assert sess["alive"] is True
        assert sess["shell"] == "python"

        # Stateful multi-command execution
        eol = "\r" if sess.get("pty") else "\n"
        assert client.post(f"/api/terminals/{sid}/input", headers=h, json={"data": f"val = 21 * 2{eol}"}).status_code == 200
        assert client.post(f"/api/terminals/{sid}/input", headers=h, json={"data": f"print('TERM_OUT', val){eol}"}).status_code == 200
        assert client.post(f"/api/terminals/{sid}/input", headers=h, json={"data": f"import os; print('CWD_OK', os.path.basename(os.getcwd())){eol}"}).status_code == 200
        assert client.post(f"/api/terminals/{sid}/input", headers=h, json={"data": f"exit(){eol}"}).status_code == 200

        events = _read_stream_until(client, h, sid, "CWD_OK ws")
        combined = "".join(e.get("data", "") for e in events if e.get("type") == "output")
        assert "TERM_OUT 42" in combined
        assert "CWD_OK ws" in combined

        # Wait briefly for exit()
        for _ in range(30):
            st = client.get(f"/api/terminals/{sid}", headers=h).json()
            if not st["alive"]:
                break
            time.sleep(0.1)
        assert st["alive"] is False

        # Clear + Restart
        assert client.post(f"/api/terminals/{sid}/clear", headers=h).status_code == 200
        restarted = client.post(f"/api/terminals/{sid}/restart", headers=h)
        assert restarted.status_code == 200
        assert restarted.json()["alive"] is True

        # Interrupt + Delete
        assert client.post(f"/api/terminals/{sid}/interrupt", headers=h).status_code == 200
        assert client.delete(f"/api/terminals/{sid}", headers=h).status_code == 200
        assert client.get(f"/api/terminals/{sid}", headers=h).status_code == 404


def test_terminal_max_sessions_enforced(term_env):
    client, h, _ws = term_env(terminal_max_sessions=1)
    with client:
        r1 = client.post("/api/terminals", headers=h, json={"shell": "python", "project": "workspace"})
        assert r1.status_code == 200
        r2 = client.post("/api/terminals", headers=h, json={"shell": "python", "project": "workspace"})
        assert r2.status_code == 409
        client.delete(f"/api/terminals/{r1.json()['id']}", headers=h)


@pytest.mark.skipif(os.name != "nt", reason="Windows shells test")
def test_windows_cmd_and_powershell_execute_commands(term_env):
    client, h, ws = term_env()
    with client:
        # cmd
        r_cmd = client.post("/api/terminals", headers=h, json={"shell": "cmd", "project": "workspace"})
        assert r_cmd.status_code == 200
        cmd_id = r_cmd.json()["id"]
        assert client.post(f"/api/terminals/{cmd_id}/input", headers=h, json={"data": "set MYVAR=WINCMD\r\necho %MYVAR%\r\nexit\r\n"}).status_code == 200
        evs_cmd = _read_stream_until(client, h, cmd_id, "WINCMD")
        assert "WINCMD" in "".join(e.get("data", "") for e in evs_cmd if e.get("type") == "output")
        client.delete(f"/api/terminals/{cmd_id}", headers=h)

        # powershell
        r_ps = client.post("/api/terminals", headers=h, json={"shell": "powershell", "project": "workspace"})
        assert r_ps.status_code == 200
        ps_sess = r_ps.json()
        ps_id = ps_sess["id"]
        ps_eol = "\r" if ps_sess.get("pty") else "\n"
        for cmd in (
            "$v = 'WINPS'",
            'Write-Output "PWD=$((Get-Location).Path)"',
            'Write-Output ("VAL=" + $v)',
            "exit",
        ):
            assert client.post(f"/api/terminals/{ps_id}/input", headers=h, json={"data": f"{cmd}{ps_eol}"}).status_code == 200
        evs_ps = _read_stream_until(client, h, ps_id, "VAL=WINPS", timeout=10.0)
        out_ps = "".join(e.get("data", "") for e in evs_ps if e.get("type") == "output")
        assert "VAL=WINPS" in out_ps
        assert f"PWD={ws.resolve()}" in out_ps
        client.delete(f"/api/terminals/{ps_id}", headers=h)


def test_terminal_favorites_crud_and_auth(term_env):
    client, h, _ws = term_env()
    with client:
        assert client.get("/api/terminals/favorites").status_code == 401
        assert client.get("/api/terminals/favorites", headers=h).json() == {"favorites": []}

        # Bad shell / empty command rejected
        bad_shell = client.post(
            "/api/terminals/favorites",
            headers=h,
            json={"label": "Bad", "command": "ls", "shell": "Bad Shell!"},
        )
        assert bad_shell.status_code == 400

        # Create favorite
        r1 = client.post(
            "/api/terminals/favorites",
            headers=h,
            json={"label": "Git Status", "command": "git status -sb", "shell": "powershell", "project": "workspace", "pinned": True},
        )
        assert r1.status_code == 200, r1.text
        fav = r1.json()
        fid = fav["id"]
        assert fav["label"] == "Git Status"
        assert fav["command"] == "git status -sb"
        assert fav["pinned"] is True

        # List
        listed = client.get("/api/terminals/favorites", headers=h).json()["favorites"]
        assert len(listed) == 1
        assert listed[0]["id"] == fid

        # Patch
        r_patch = client.patch(
            f"/api/terminals/favorites/{fid}",
            headers=h,
            json={"label": "Status Short", "pinned": False},
        )
        assert r_patch.status_code == 200
        assert r_patch.json()["label"] == "Status Short"
        assert r_patch.json()["pinned"] is False

        # Delete
        assert client.delete(f"/api/terminals/favorites/{fid}", headers=h).status_code == 200
        assert client.delete(f"/api/terminals/favorites/{fid}", headers=h).status_code == 404

        # Restore with explicit id (undo flow)
        r_restore = client.post(
            "/api/terminals/favorites",
            headers=h,
            json={"id": fid, "label": "Status Short", "command": "git status -sb", "pinned": False},
        )
        assert r_restore.status_code == 200
        assert r_restore.json()["id"] == fid


def test_terminal_favorites_disabled_returns_403(term_env):
    client, h, _ws = term_env(terminals=False)
    with client:
        assert client.get("/api/terminals/favorites", headers=h).status_code == 403
        assert client.post("/api/terminals/favorites", headers=h, json={"label": "x", "command": "y"}).status_code == 403


def test_terminal_idempotency_keys_and_rename(term_env):
    client, h, _ws = term_env(terminal_max_sessions=1)
    with client:
        term_headers = {**h, "Idempotency-Key": "term-idem-12345678"}
        r1 = client.post("/api/terminals", headers=term_headers, json={"shell": "python", "project": "workspace"})
        assert r1.status_code == 200
        r2 = client.post("/api/terminals", headers=term_headers, json={"shell": "python", "project": "workspace"})
        assert r2.status_code == 200
        assert r1.json()["id"] == r2.json()["id"]

        # Rename terminal
        sid = r1.json()["id"]
        ren = client.patch(f"/api/terminals/{sid}", headers=h, json={"title": "PS Dev Console"})
        assert ren.status_code == 200
        assert ren.json()["title"] == "PS Dev Console"
        assert client.patch(f"/api/terminals/{sid}", headers=h, json={"title": "   "}).status_code == 400

        # Idempotent favorite creation
        fav_headers = {**h, "Idempotency-Key": "fav-idem-12345678"}
        f1 = client.post("/api/terminals/favorites", headers=fav_headers, json={"label": "Tests", "command": "pytest"})
        f2 = client.post("/api/terminals/favorites", headers=fav_headers, json={"label": "Tests", "command": "pytest"})
        assert f1.status_code == 200 and f2.status_code == 200
        assert f1.json()["id"] == f2.json()["id"]
        assert len(client.get("/api/terminals/favorites", headers=h).json()["favorites"]) == 1

        client.delete(f"/api/terminals/{sid}", headers=h)


def test_terminal_resize_validation_and_pty_size(term_env):
    client, h, _ws = term_env()
    with client:
        shells = {s["id"] for s in client.get("/api/terminals", headers=h).json()["shells"]}
        if os.name == "nt":
            shell_id = "powershell" if "powershell" in shells else "python"
        else:
            shell_id = "bash" if "bash" in shells else ("sh" if "sh" in shells else "python")
        r = client.post("/api/terminals", headers=h, json={"shell": shell_id, "project": "workspace"})
        assert r.status_code == 200, r.text
        sess = r.json()
        sid = sess["id"]

        for bad in ({"cols": 9, "rows": 24}, {"cols": 501, "rows": 24}, {"cols": 80, "rows": 3}, {"cols": 80, "rows": 201}):
            assert client.post(f"/api/terminals/{sid}/resize", headers=h, json=bad).status_code == 422

        res = client.post(f"/api/terminals/{sid}/resize", headers=h, json={"cols": 111, "rows": 37})
        assert res.status_code == 200
        assert res.json() == {"ok": True, "cols": 111, "rows": 37}
        meta = client.get(f"/api/terminals/{sid}", headers=h).json()
        assert meta["cols"] == 111 and meta["rows"] == 37

        if sess.get("pty"):
            if os.name != "nt":
                assert client.post(f"/api/terminals/{sid}/input", headers=h, json={"data": "stty size\r"}).status_code == 200
                evs = _read_stream_until(client, h, sid, "37 111", timeout=5.0)
                combined = "".join(e.get("data", "") for e in evs if e.get("type") == "output")
                assert "37 111" in combined
            elif shell_id == "powershell":
                time.sleep(0.2)
                cmd = "'SZ=' + $host.UI.RawUI.WindowSize.Width + 'x' + $host.UI.RawUI.WindowSize.Height\r"
                assert client.post(f"/api/terminals/{sid}/input", headers=h, json={"data": cmd}).status_code == 200
                evs = _read_stream_until(client, h, sid, "SZ=111x37", timeout=8.0)
                combined = "".join(e.get("data", "") for e in evs if e.get("type") == "output")
                assert "SZ=111x37" in combined

        assert client.delete(f"/api/terminals/{sid}", headers=h).status_code == 200
