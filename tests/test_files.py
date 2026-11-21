"""Unit tests for agents_dialpad.files module."""
from __future__ import annotations

import os
from pathlib import Path
import pytest

from agents_dialpad import files


def test_resolve_rejects_traversal(tmp_path: Path):
    root = tmp_path / "proj"
    root.mkdir()
    data_dir = tmp_path / "data"
    data_dir.mkdir()

    # Traversal and invalid patterns
    bad_paths = [
        "../x",
        "a/../../x",
        "a\\..\\..\\x",
        "/etc/passwd",
        "\\Windows\\System32",
        "C:\\autoexec.bat",
        "\\\\server\\share\\file.txt",
        "file\0name.txt",
        "",
        ".",
    ]
    for bad in bad_paths:
        with pytest.raises(ValueError):
            files.resolve(root, bad, data_dir=data_dir, allow_root=False)


def test_resolve_rejects_alternate_data_streams_and_reserved_names(tmp_path: Path):
    root = tmp_path / "proj"
    root.mkdir()
    data_dir = tmp_path / "data"
    data_dir.mkdir()

    bad_names = [
        "a.txt:s",
        "a.txt::$DATA",
        "CON",
        "con.txt",
        "PRN",
        "prn.dat",
        "AUX",
        "NUL",
        "nul.txt",
        "COM1",
        "com2.txt",
        "LPT1",
        "lpt9.log",
        "x.",
        "x ",
        "folder/nul.txt",
    ]
    for bad in bad_names:
        with pytest.raises(ValueError):
            files.resolve(root, bad, data_dir=data_dir)


def test_resolve_rejects_symlink_that_escapes_root(tmp_path: Path):
    root = tmp_path / "proj"
    root.mkdir()
    data_dir = tmp_path / "data"
    data_dir.mkdir()

    secret = tmp_path / "secret.txt"
    secret.write_text("secret", encoding="utf-8")

    link = root / "link_to_secret.txt"
    try:
        os.symlink(secret, link)
    except (OSError, NotImplementedError) as e:
        pytest.skip(f"Symlinks not supported in this environment: {e}")

    with pytest.raises(FileNotFoundError) as exc_info:
        files.resolve(root, "link_to_secret.txt", data_dir=data_dir)
    assert "File not found" in str(exc_info.value)


def test_resolve_denies_data_dir_and_dot_git_and_secret_names(tmp_path: Path):
    root = tmp_path / "proj"
    root.mkdir()
    data_dir = root / "data"  # data folder inside project
    data_dir.mkdir()
    (data_dir / "token.txt").write_text("secret_token", encoding="utf-8")

    git_dir = root / ".git"
    git_dir.mkdir()
    (git_dir / "config").write_text("git config", encoding="utf-8")

    (root / ".env").write_text("API_KEY=123", encoding="utf-8")
    (root / ".env.local").write_text("API_KEY=123", encoding="utf-8")
    (root / "key.pem").write_text("pem", encoding="utf-8")
    (root / "id_rsa").write_text("rsa", encoding="utf-8")
    (root / "id_ed25519").write_text("ed25519", encoding="utf-8")
    (root / ".env.example").write_text("EXAMPLE=1", encoding="utf-8")
    (root / "id_rsa.pub").write_text("public_key", encoding="utf-8")

    # Inside data_dir -> 404
    with pytest.raises(FileNotFoundError):
        files.resolve(root, "data/token.txt", data_dir=data_dir)

    # Inside .git -> 404
    with pytest.raises(FileNotFoundError):
        files.resolve(root, ".git/config", data_dir=data_dir)

    # Secret files -> 404
    for denied in [".env", ".env.local", "key.pem", "id_rsa", "id_ed25519"]:
        with pytest.raises(FileNotFoundError):
            files.resolve(root, denied, data_dir=data_dir)

    # Allowed despite deny pattern
    allowed_example = files.resolve(root, ".env.example", data_dir=data_dir)
    assert allowed_example.name == ".env.example"

    allowed_pub = files.resolve(root, "id_rsa.pub", data_dir=data_dir)
    assert allowed_pub.name == "id_rsa.pub"


def test_denied_and_missing_look_identical(tmp_path: Path):
    root = tmp_path / "proj"
    root.mkdir()
    data_dir = tmp_path / "data"
    data_dir.mkdir()

    (root / ".env").write_text("SECRET=1", encoding="utf-8")

    with pytest.raises(FileNotFoundError) as exc_denied:
        files.resolve(root, ".env", data_dir=data_dir)

    with pytest.raises(FileNotFoundError) as exc_missing:
        files.resolve(root, "nonexistent.txt", data_dir=data_dir)

    assert str(exc_denied.value) == str(exc_missing.value)
    assert type(exc_denied.value) is type(exc_missing.value)


def test_list_dir_sorts_hides_dot_git_and_denied_and_truncates(tmp_path: Path):
    root = tmp_path / "proj"
    root.mkdir()
    data_dir = tmp_path / "data"
    data_dir.mkdir()

    # Create .git and denied file
    git_dir = root / ".git"
    git_dir.mkdir()
    (git_dir / "HEAD").write_text("ref", encoding="utf-8")
    (root / ".env").write_text("SECRET=1", encoding="utf-8")

    # Create directories (mixed case)
    (root / "src").mkdir()
    (root / "assets").mkdir()
    (root / "docs").mkdir()

    # Create 1,005 files (named f_0000 to f_1004)
    for i in range(1005):
        (root / f"file_{i:04d}.txt").write_text("x", encoding="utf-8")

    res = files.list_dir(root, "", data_dir=data_dir)
    assert res["path"] == ""
    assert res["truncated"] is True
    assert len(res["entries"]) == files.MAX_LIST

    # .git and .env must not be in listing
    names = [e["name"] for e in res["entries"]]
    assert ".git" not in names
    assert ".env" not in names

    # Directories must come first, case-insensitively sorted
    dir_names = [e["name"] for e in res["entries"] if e["kind"] == "dir"]
    assert dir_names == ["assets", "docs", "src"]

    # Files follow directories, case-insensitively sorted
    file_entries = [e for e in res["entries"] if e["kind"] == "file"]
    file_names = [e["name"] for e in file_entries]
    assert file_names == sorted(file_names, key=lambda x: x.lower())


def test_kind_and_media_type_never_return_html_or_svg_inline(tmp_path: Path):
    root = tmp_path / "proj"
    root.mkdir()

    html_file = root / "index.html"
    html_file.write_text("<h1>hello</h1>", encoding="utf-8")

    svg_file = root / "graphic.svg"
    svg_file.write_text("<svg></svg>", encoding="utf-8")

    xml_file = root / "data.xml"
    xml_file.write_text("<xml></xml>", encoding="utf-8")

    js_file = root / "app.js"
    js_file.write_text("console.log(1)", encoding="utf-8")

    png_file = root / "image.png"
    png_file.write_bytes(b"\x89PNG\r\n\x1a\n")

    pdf_file = root / "doc.pdf"
    pdf_file.write_bytes(b"%PDF-1.4")

    # Kind check
    assert files.kind_for(html_file) == "text"
    assert files.kind_for(svg_file) == "image"
    assert files.kind_for(xml_file) == "text"
    assert files.kind_for(js_file) == "text"
    assert files.kind_for(png_file) == "image"
    assert files.kind_for(pdf_file) == "pdf"

    # media_type for view MUST never be html, svg or xml (prevent code execution)
    assert files.media_type(html_file, for_view=True) == "text/plain; charset=utf-8"
    assert files.media_type(svg_file, for_view=True) == "text/plain; charset=utf-8"
    assert files.media_type(xml_file, for_view=True) == "text/plain; charset=utf-8"
    assert files.media_type(js_file, for_view=True) == "text/plain; charset=utf-8"

    # Safe images and pdf return real media types
    assert files.media_type(png_file, for_view=True) == "image/png"
    assert files.media_type(pdf_file, for_view=True) == "application/pdf"

    # For download
    assert files.media_type(html_file, for_view=False) == "application/octet-stream"
    assert files.media_type(svg_file, for_view=False) == "application/octet-stream"
    assert files.media_type(png_file, for_view=False) == "image/png"
    assert files.media_type(pdf_file, for_view=False) == "application/pdf"


def test_is_binary_by_nul_byte():
    assert files.is_binary(b"Hello world\n") is False
    assert files.is_binary(b"Hello\0world\n") is True
    assert files.is_binary(b"") is False


def test_pdfjs_no_remote_network_urls():
    import re
    vendor_dir = Path(__file__).resolve().parent.parent / "agents_dialpad" / "static" / "vendor" / "pdfjs"
    assert (vendor_dir / "pdf.min.mjs").exists()
    assert (vendor_dir / "pdf.worker.min.mjs").exists()
    assert (vendor_dir / "LICENSE").exists()

    for p in vendor_dir.glob("*.mjs"):
        text = p.read_text(encoding="utf-8", errors="ignore")
        text_clean = re.sub(r"/\*.*?\*/", "", text, flags=re.DOTALL)
        text_clean = re.sub(r"//.*", "", text_clean)
        found = re.findall(r"https?://[^\s\"\'<>]+", text_clean)
        # Exclude XML/schema namespaces that are not network fetch targets
        runtime_fetches = [u for u in found if not any(ns in u for ns in ("w3.org", "adobe.com", "purl.org", "mozilla.org/MPL"))]
        assert not runtime_fetches, f"Found remote fetch URLs in {p.name}: {runtime_fetches}"


def test_files_content_range_request_and_denied_path(tmp_path: Path, monkeypatch):
    from starlette.testclient import TestClient
    from agents_dialpad.app import create_app
    from agents_dialpad import config

    monkeypatch.setattr(config, "DATA", tmp_path)
    ws = tmp_path / "ws"
    ws.mkdir()
    pdf_path = ws / "sample.pdf"
    content = b"%PDF-1.4 sample content for range request verification " * 10
    pdf_path.write_bytes(content)

    cfg = {
        "projects": {"workspace": str(ws)},
        "file_viewer": True,
        "token": "test-token",
        "port": 0,
    }
    app = create_app(cfg=cfg, token="test-token")
    client = TestClient(app)
    headers = {"Authorization": "Bearer test-token", "Range": "bytes=0-100"}

    # Range request returns 206, Content-Range, security headers kept
    res = client.get("/api/projects/workspace/files/content?path=sample.pdf&download=0", headers=headers)
    assert res.status_code == 206
    assert res.headers.get("Content-Range") == f"bytes 0-100/{len(content)}"
    assert res.headers.get("Accept-Ranges") == "bytes"
    assert res.headers.get("X-Content-Type-Options") == "nosniff"
    assert "no-store" in res.headers.get("Cache-Control", "")
    assert "sandbox" in res.headers.get("Content-Security-Policy", "")
    assert res.content == content[0:101]

    # Denied path returns 404 (or 400 traversal) even with Range header
    res_denied = client.get("/api/projects/workspace/files/content?path=../outside.txt&download=0", headers=headers)
    assert res_denied.status_code in (400, 404)

    # Missing file returns 404 with Range header
    res_missing = client.get("/api/projects/workspace/files/content?path=nonexistent.pdf&download=0", headers=headers)
    assert res_missing.status_code == 404


@pytest.mark.parametrize("bad_name", [
    "id_ecdsa",
    "id_ecdsa_work",
    "id_dsa",
    ".git-credentials",
    "known_hosts",
    "authorized_keys",
    "keystore.jks",
    "app.keystore",
    ".htpasswd",
    "terraform.tfstate",
    "terraform.tfstate.backup",
    ".envrc",
    "kubeconfig",
])
def test_extended_deny_globs(tmp_path: Path, bad_name: str):
    data = tmp_path / "data"
    data.mkdir()
    ws = tmp_path / "ws"
    ws.mkdir()
    (ws / bad_name).write_text("secret", encoding="utf-8")
    with pytest.raises(FileNotFoundError):
        files.resolve(ws, bad_name, data_dir=data)


@pytest.mark.parametrize("deny_dir", [".ssh", ".gnupg", ".aws", ".kube", ".docker"])
def test_deny_dirs_and_allow_despite_deny(tmp_path: Path, deny_dir: str):
    data = tmp_path / "data"
    data.mkdir()
    ws = tmp_path / "ws"
    ws.mkdir()
    (ws / deny_dir).mkdir()
    (ws / deny_dir / "id_rsa.pub").write_text("pub", encoding="utf-8")
    (ws / "id_rsa.pub").write_text("pub", encoding="utf-8")

    # *.pub is allowed at root, but denied inside DENY_DIRS
    assert files.resolve(ws, "id_rsa.pub", data_dir=data) == (ws / "id_rsa.pub").resolve()
    with pytest.raises(FileNotFoundError):
        files.resolve(ws, f"{deny_dir}/id_rsa.pub", data_dir=data)
    listing = files.list_dir(ws, "", data_dir=data)
    assert all(e["name"] != deny_dir for e in listing["entries"])


def test_list_dir_show_hidden_and_search_files(tmp_path: Path, monkeypatch):
    from starlette.testclient import TestClient
    from agents_dialpad.app import create_app
    from agents_dialpad import config

    data = tmp_path / "data"
    data.mkdir()
    ws = tmp_path / "ws"
    (ws / "src").mkdir(parents=True)
    (ws / "node_modules" / "pkg").mkdir(parents=True)
    (ws / ".hidden_note").write_text("hi", encoding="utf-8")
    (ws / ".env").write_text("SECRET=1", encoding="utf-8")
    (ws / "src" / "main.py").write_text("print(1)", encoding="utf-8")
    (ws / "node_modules" / "pkg" / "main.js").write_text("x", encoding="utf-8")

    # Symlink loop must not hang search_files
    (ws / "src" / "loop").symlink_to(ws)

    # Default hides dotfiles, show_hidden=True shows non-denied dotfiles
    assert [e["name"] for e in files.list_dir(ws, "", data_dir=data)["entries"]] == ["node_modules", "src"]
    shown = [e["name"] for e in files.list_dir(ws, "", data_dir=data, show_hidden=True)["entries"]]
    assert ".hidden_note" in shown
    assert ".env" not in shown

    # search_files skips node_modules, .env, symlink loops
    res = files.search_files(ws, "main", data_dir=data)
    assert [r["path"] for r in res["results"]] == ["src/main.py"]
    assert files.search_files(ws, ".env", data_dir=data)["results"] == []

    # Cap at max_results
    for i in range(5):
        (ws / "src" / f"item_{i}.txt").write_text("x", encoding="utf-8")
    capped = files.search_files(ws, "item_", data_dir=data, max_results=3)
    assert len(capped["results"]) == 3
    assert capped["truncated"] is True

    # HTTP route /files/search
    monkeypatch.setattr(config, "DATA", data)
    cfg = {"projects": {"workspace": str(ws)}, "file_viewer": True, "token": "t", "port": 0}
    client = TestClient(create_app(cfg=cfg, token="t"))
    r = client.get("/api/projects/workspace/files/search?q=main", headers={"Authorization": "Bearer t"})
    assert r.status_code == 200
    assert [x["path"] for x in r.json()["results"]] == ["src/main.py"]


