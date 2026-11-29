"""File operations for project browsing and viewing."""
from __future__ import annotations

import ctypes
import fnmatch
import os
import sys
import time
from pathlib import Path
from typing import Any

MAX_LIST = 1000
MAX_TEXT = 1_048_576
MAX_PREVIEW = 50 * 1024 * 1024

DENY_GLOBS = (
    ".env",
    ".env.*",
    ".envrc",
    "*.pem",
    "*.key",
    "*.p12",
    "*.pfx",
    "id_rsa*",
    "id_ed25519*",
    "id_ecdsa*",
    "id_dsa*",
    ".git-credentials",
    "known_hosts",
    "authorized_keys",
    "*.jks",
    "*.keystore",
    ".htpasswd",
    "*.tfstate",
    "*.tfstate.*",
    "kubeconfig",
    "*.kdbx",
    ".npmrc",
    ".pypirc",
    "credentials*",
    ".netrc",
)
DENY_DIRS = (".ssh", ".gnupg", ".aws", ".kube", ".docker")
ALLOW_DESPITE_DENY = (".env.example", ".env.sample", "*.pub")
TEMP_UPLOAD_GLOB = ".dialpad-upload-*.part"

RESERVED_NAMES = frozenset({
    "CON",
    "PRN",
    "AUX",
    "NUL",
    *(f"COM{i}" for i in range(1, 10)),
    *(f"LPT{i}" for i in range(1, 10)),
})

IMAGE_EXTENSIONS = frozenset({
    ".png",
    ".jpg",
    ".jpeg",
    ".gif",
    ".webp",
    ".svg",
    ".bmp",
    ".ico",
    ".heic",
    ".heif",
    ".tiff",
    ".tif",
})

TEXT_EXTENSIONS = frozenset({
    ".txt",
    ".py",
    ".js",
    ".mjs",
    ".cjs",
    ".ts",
    ".tsx",
    ".jsx",
    ".html",
    ".htm",
    ".xhtml",
    ".css",
    ".scss",
    ".sass",
    ".less",
    ".xml",
    ".yaml",
    ".yml",
    ".toml",
    ".ini",
    ".cfg",
    ".conf",
    ".sh",
    ".bash",
    ".zsh",
    ".fish",
    ".ps1",
    ".bat",
    ".cmd",
    ".c",
    ".h",
    ".cpp",
    ".hpp",
    ".cc",
    ".cxx",
    ".rs",
    ".go",
    ".java",
    ".kt",
    ".kts",
    ".rb",
    ".php",
    ".sql",
    ".log",
    ".diff",
    ".patch",
    ".dockerfile",
    ".editorconfig",
    ".gitignore",
    ".gitattributes",
    ".gitmodules",
    ".env.example",
    ".env.sample",
})

VIEW_MEDIA_TYPES = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".bmp": "image/bmp",
    ".ico": "image/x-icon",
    ".heic": "image/heic",
    ".heif": "image/heif",
    ".pdf": "application/pdf",
    # Script/markup/SVG types served as text/plain to prevent script execution
    ".html": "text/plain; charset=utf-8",
    ".htm": "text/plain; charset=utf-8",
    ".xhtml": "text/plain; charset=utf-8",
    ".svg": "text/plain; charset=utf-8",
    ".xml": "text/plain; charset=utf-8",
    ".js": "text/plain; charset=utf-8",
    ".mjs": "text/plain; charset=utf-8",
}

DOWNLOAD_MEDIA_TYPES = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".bmp": "image/bmp",
    ".ico": "image/x-icon",
    ".heic": "image/heic",
    ".heif": "image/heif",
    ".pdf": "application/pdf",
}


def is_binary(head: bytes) -> bool:
    """Return True if head contains a NUL byte."""
    return b"\0" in head


def kind_for(path: Path) -> str:
    """Return the viewer kind: 'image' | 'pdf' | 'markdown' | 'json' | 'csv' | 'text' | 'binary'."""
    name = path.name.lower()
    suffix = path.suffix.lower()
    if suffix == ".pdf":
        return "pdf"
    if suffix in (".md", ".markdown", ".mdown", ".mkdn"):
        return "markdown"
    if suffix == ".json":
        return "json"
    if suffix in (".csv", ".tsv"):
        return "csv"
    if suffix in IMAGE_EXTENSIONS:
        return "image"
    if suffix in TEXT_EXTENSIONS or name in ("dockerfile", "makefile", "license", "authors"):
        return "text"
    if path.is_file():
        try:
            with path.open("rb") as f:
                chunk = f.read(8192)
            if is_binary(chunk):
                return "binary"
            return "text"
        except (OSError, PermissionError):
            pass
    return "binary"


def media_type(path: Path, *, for_view: bool) -> str:
    """Return the Content-Type header value based on fixed allow-map."""
    suffix = path.suffix.lower()
    if for_view:
        if suffix in VIEW_MEDIA_TYPES:
            return VIEW_MEDIA_TYPES[suffix]
        k = kind_for(path)
        if k in ("text", "markdown", "json", "csv"):
            return "text/plain; charset=utf-8"
        return "application/octet-stream"
    else:
        if suffix in DOWNLOAD_MEDIA_TYPES:
            return DOWNLOAD_MEDIA_TYPES[suffix]
        return "application/octet-stream"


def is_denied(name: str, extra_deny: tuple[str, ...] = ()) -> bool:
    """Check if filename matches the secrets denylist unless explicitly allowed."""
    name_lower = name.lower()
    for allow_pattern in ALLOW_DESPITE_DENY:
        if fnmatch.fnmatch(name_lower, allow_pattern.lower()):
            return False
    all_deny = DENY_GLOBS + tuple(extra_deny)
    for deny_pattern in all_deny:
        if fnmatch.fnmatch(name_lower, deny_pattern.lower()):
            return True
    return False


def resolve(
    root: Path,
    rel: str,
    *,
    data_dir: Path,
    extra_deny: tuple[str, ...] = (),
    allow_root: bool = False,
    must_exist: bool = True,
) -> Path:
    """Validate a client path and return the real resolved path.

    Raises:
        ValueError: for bad syntax / traversal input (maps to 400).
        FileNotFoundError: for anything denied or missing (maps to 404).
    """
    if not isinstance(rel, str):
        raise ValueError("Invalid path: must be a string")
    if "\0" in rel:
        raise ValueError("Invalid path: contains NUL byte")

    clean_rel = rel.replace("\\", "/")

    if clean_rel == "" or clean_rel == ".":
        if not allow_root:
            raise ValueError("Target cannot be root directory")
        target_candidate = root
    else:
        if clean_rel.startswith("/") or rel.startswith(("\\\\", "//")):
            raise ValueError("Absolute path not allowed")
        if len(rel) >= 2 and rel[1] == ":":
            raise ValueError("Absolute path with drive letter not allowed")
        p_obj = Path(rel)
        if p_obj.is_absolute():
            raise ValueError("Absolute path not allowed")

        segments = clean_rel.split("/")
        for seg in segments:
            if seg in ("..", ".", ""):
                raise ValueError(f"Invalid path segment '{seg}'")
            if ":" in seg:
                raise ValueError(f"Invalid path segment '{seg}': contains ':'")
            if seg.endswith((".", " ")):
                raise ValueError(f"Invalid path segment '{seg}': trailing dot or space not allowed")

            stem = seg.split(".")[0].upper()
            if stem in RESERVED_NAMES:
                raise ValueError(f"Invalid path segment '{seg}': reserved device name")

        target_candidate = root / clean_rel

    try:
        resolved_root = root.resolve()
        resolved_data = data_dir.resolve()
        resolved_target = target_candidate.resolve()
    except OSError:
        raise FileNotFoundError("File not found")

    norm_root = os.path.normcase(str(resolved_root))
    norm_target = os.path.normcase(str(resolved_target))
    norm_data = os.path.normcase(str(resolved_data))

    norm_root_path = Path(norm_root)
    norm_target_path = Path(norm_target)
    norm_data_path = Path(norm_data)

    try:
        if not (norm_target_path == norm_root_path or norm_target_path.is_relative_to(norm_root_path)):
            raise FileNotFoundError("File not found")
    except (ValueError, AttributeError):
        raise FileNotFoundError("File not found")

    if not allow_root and norm_target_path == norm_root_path:
        raise ValueError("Target cannot be root directory")

    if norm_root_path == norm_data_path:
        raise FileNotFoundError("File not found")

    if not norm_root_path.is_relative_to(norm_data_path):
        try:
            if norm_target_path == norm_data_path or norm_target_path.is_relative_to(norm_data_path):
                raise FileNotFoundError("File not found")
        except (ValueError, AttributeError):
            raise FileNotFoundError("File not found")

    rel_to_root = norm_target_path.relative_to(norm_root_path)
    deny_dirs_lower = {d.lower() for d in DENY_DIRS}
    if any(part.lower() == ".git" or part.lower() in deny_dirs_lower for part in rel_to_root.parts):
        raise FileNotFoundError("File not found")

    for part in rel_to_root.parts:
        if is_denied(part, extra_deny):
            raise FileNotFoundError("File not found")

    if must_exist and not resolved_target.exists():
        raise FileNotFoundError("File not found")

    return resolved_target


def list_dir(
    root: Path,
    rel: str = "",
    *,
    data_dir: Path,
    extra_deny: tuple[str, ...] = (),
    show_hidden: bool = False,
) -> dict[str, Any]:
    """List directory entries for project browsing."""
    folder = resolve(root, rel, data_dir=data_dir, extra_deny=extra_deny, allow_root=True)
    if not folder.is_dir():
        raise ValueError(f"'{rel}' is not a directory")

    resolved_root = root.resolve()
    resolved_data = data_dir.resolve()
    norm_root = Path(os.path.normcase(str(resolved_root)))
    norm_data = Path(os.path.normcase(str(resolved_data)))

    raw_dirs: list[tuple[str, int]] = []
    raw_files: list[tuple[str, Path, int, int]] = []

    try:
        deny_dirs_lower = {d.lower() for d in DENY_DIRS}
        with os.scandir(folder) as it:
            for entry in it:
                name = entry.name
                if name.lower() == ".git" or name.lower() in deny_dirs_lower:
                    continue
                if fnmatch.fnmatch(name, TEMP_UPLOAD_GLOB):
                    continue
                if is_denied(name, extra_deny):
                    continue
                if not show_hidden and name.startswith("."):
                    continue

                try:
                    entry_path = Path(entry.path)
                    entry_res = entry_path.resolve()
                    norm_entry = Path(os.path.normcase(str(entry_res)))

                    # Do not follow symlinks leaving root or entering data_dir
                    if not (norm_entry == norm_root or norm_entry.is_relative_to(norm_root)):
                        continue
                    if not norm_root.is_relative_to(norm_data):
                        if norm_entry == norm_data or norm_entry.is_relative_to(norm_data):
                            continue

                    st = entry.stat()
                except (OSError, PermissionError):
                    continue

                if entry.is_dir(follow_symlinks=True):
                    raw_dirs.append((name, int(st.st_mtime)))
                else:
                    raw_files.append((name, entry_path, st.st_size, int(st.st_mtime)))
    except OSError as e:
        raise FileNotFoundError("Directory not found") from e

    raw_dirs.sort(key=lambda x: x[0].lower())
    raw_files.sort(key=lambda x: x[0].lower())

    total = len(raw_dirs) + len(raw_files)
    truncated = total > MAX_LIST
    if truncated:
        if len(raw_dirs) >= MAX_LIST:
            raw_dirs = raw_dirs[:MAX_LIST]
            raw_files = []
        else:
            raw_files = raw_files[: MAX_LIST - len(raw_dirs)]

    dir_entries = [
        {"name": name, "kind": "dir", "size": 0, "mtime": mtime, "type": "dir"}
        for name, mtime in raw_dirs
    ]
    file_entries = [
        {"name": name, "kind": "file", "size": size, "mtime": mtime, "type": kind_for(entry_path)}
        for name, entry_path, size, mtime in raw_files
    ]

    return {
        "path": rel,
        "entries": dir_entries + file_entries,
        "truncated": truncated,
    }


SEARCH_SKIP_DIRS = frozenset({".git", "node_modules", ".venv", "__pycache__", "dist", "build"})


def search_files(
    root: Path,
    query: str,
    *,
    data_dir: Path,
    extra_deny: tuple[str, ...] = (),
    max_results: int = 200,
    max_dirs: int = 20000,
    max_seconds: float = 3.0,
) -> dict[str, Any]:
    """Walk project root (followlinks=False) for filename substring matches, respecting denylist and limits."""
    q = query.strip().lower()
    if not q:
        return {"results": [], "truncated": False}

    resolved_root = root.resolve()
    resolved_data = data_dir.resolve()
    norm_root = Path(os.path.normcase(str(resolved_root)))
    norm_data = Path(os.path.normcase(str(resolved_data)))
    if norm_root == norm_data:
        return {"results": [], "truncated": False}

    deny_dirs_lower = {d.lower() for d in DENY_DIRS}
    results: list[dict[str, Any]] = []
    dirs_seen = 0
    truncated = False
    deadline = time.monotonic() + max_seconds

    for dirpath, dirnames, filenames in os.walk(resolved_root, followlinks=False):
        dirs_seen += 1
        if dirs_seen > max_dirs or time.monotonic() > deadline:
            truncated = True
            break

        # Prune skipped/denied directories in-place
        kept_dirs: list[str] = []
        for d in dirnames:
            dl = d.lower()
            if dl in SEARCH_SKIP_DIRS or dl in deny_dirs_lower or is_denied(d, extra_deny):
                continue
            cand = Path(dirpath) / d
            if cand.is_symlink():
                continue
            norm_cand = Path(os.path.normcase(str(cand.resolve())))
            if not norm_root.is_relative_to(norm_data):
                if norm_cand == norm_data or norm_cand.is_relative_to(norm_data):
                    continue
            kept_dirs.append(d)
        kept_dirs.sort(key=str.lower)
        dirnames[:] = kept_dirs

        rel_dir = Path(dirpath).relative_to(resolved_root).as_posix()
        prefix = "" if rel_dir == "." else rel_dir + "/"

        for fname in sorted(filenames, key=str.lower):
            if fnmatch.fnmatch(fname, TEMP_UPLOAD_GLOB) or is_denied(fname, extra_deny):
                continue
            if q in fname.lower():
                fpath = Path(dirpath) / fname
                try:
                    if fpath.is_symlink():
                        norm_f = Path(os.path.normcase(str(fpath.resolve())))
                        if not (norm_f == norm_root or norm_f.is_relative_to(norm_root)):
                            continue
                    st = fpath.stat()
                except OSError:
                    continue
                results.append({
                    "name": fname,
                    "path": prefix + fname,
                    "kind": "file",
                    "size": st.st_size,
                    "mtime": int(st.st_mtime),
                })
                if len(results) >= max_results:
                    truncated = True
                    break
        if truncated:
            break

    return {"results": results, "truncated": truncated}


MAX_UPLOAD = 200 * 1024 * 1024
_CONTROL = {chr(c) for c in range(32)} | {"\x7f"}


def clean_entry_name(name: str, extra_deny: tuple[str, ...] = ()) -> str:
    """Validate one file or folder name typed or picked on the phone and return it trimmed.

    Raises ValueError for anything that could escape the folder, hide in .git, or land on the secrets denylist.
    """
    if not isinstance(name, str):
        raise ValueError("Invalid name")
    clean = name.replace("\\", "/").rsplit("/", 1)[-1].strip()
    if not clean or clean in (".", ".."):
        raise ValueError("Name cannot be empty")
    if len(clean) > 200 or len(clean.encode("utf-8")) > 255:
        raise ValueError("Name is too long (200 characters max)")
    if any(ch in _CONTROL for ch in clean) or any(ch in clean for ch in ':*?"<>|'):
        raise ValueError("Name contains characters that are not allowed")
    if clean.endswith("."):
        raise ValueError("Name cannot end with a dot")
    if clean.split(".")[0].upper() in RESERVED_NAMES:
        raise ValueError("That name is reserved")
    if clean.lower() == ".git" or clean.lower() in {d.lower() for d in DENY_DIRS}:
        raise ValueError("That name is reserved")
    if is_denied(clean, extra_deny):
        raise ValueError("Files with that name are hidden from the phone, so they cannot be uploaded")
    return clean


def unique_child(folder: Path, name: str) -> Path:
    """Return folder/name, or 'stem (2).ext', 'stem (3).ext'... if it already exists."""
    dest = folder / name
    if not dest.exists():
        return dest
    stem, ext = os.path.splitext(name)
    if stem.startswith(".") and not ext:  # dotfile like ".bashrc"
        stem, ext = name, ""
    for n in range(2, 1000):
        cand = folder / f"{stem} ({n}){ext}"
        if not cand.exists():
            return cand
    raise ValueError("Too many files with that name")


def rel_to(root: Path, target: Path) -> str:
    return target.resolve().relative_to(root.resolve()).as_posix()


def sweep_stale_uploads(roots: list[Path], max_age_seconds: int = 3600) -> None:
    """Best-effort cleanup of stale .dialpad-upload-*.part files in top 3 levels of each root."""
    cutoff = time.time() - max_age_seconds
    for root in roots:
        if not root.is_dir():
            continue
        _sweep_dir(root, depth=0, max_depth=2, cutoff=cutoff)


def _sweep_dir(folder: Path, *, depth: int, max_depth: int, cutoff: float) -> None:
    try:
        with os.scandir(folder) as it:
            for entry in it:
                try:
                    if entry.is_symlink():
                        continue
                    if entry.is_dir(follow_symlinks=False):
                        if depth < max_depth and entry.name.lower() != ".git":
                            _sweep_dir(Path(entry.path), depth=depth + 1, max_depth=max_depth, cutoff=cutoff)
                    elif fnmatch.fnmatch(entry.name, TEMP_UPLOAD_GLOB):
                        if entry.stat(follow_symlinks=False).st_mtime < cutoff:
                            os.unlink(entry.path)
                except OSError:
                    continue
    except OSError:
        return


WINDOWS_SYSTEM_DIRS = frozenset({
    "$recycle.bin",
    "system volume information",
    "recovery",
    "config.msi",
    "documents and settings",
})


def is_forbidden_project_dir(
    path: Path,
    data_dir: Path,
    *,
    allow_existing_paths: set[str] | None = None,
) -> bool:
    """Return True if path is inside Dialpad's internal data_dir or sensitive credential dirs."""
    try:
        resolved_target = path.resolve()
        resolved_data = data_dir.resolve()
    except OSError:
        return True

    norm_str = os.path.normcase(str(resolved_target))
    if allow_existing_paths and norm_str in allow_existing_paths:
        return False

    norm_target = Path(norm_str)
    norm_data = Path(os.path.normcase(str(resolved_data)))
    try:
        if norm_target == norm_data or norm_target.is_relative_to(norm_data):
            return True
    except (ValueError, AttributeError):
        return True

    deny_dirs_lower = {d.lower() for d in DENY_DIRS}
    for part in resolved_target.parts:
        pl = part.lower()
        if pl == ".git" or pl in deny_dirs_lower:
            return True
    return False


def _windows_drives() -> list[dict[str, str]]:
    """Return accessible Windows drive roots as quick-jump entries."""
    if os.name != "nt":
        return []
    out: list[dict[str, str]] = []
    try:
        kernel32 = ctypes.windll.kernel32  # type: ignore[attr-defined]
        mask = kernel32.GetLogicalDrives()
        for idx in range(26):
            if not (mask & (1 << idx)):
                continue
            letter = chr(ord("A") + idx)
            root = f"{letter}:\\"
            dtype = kernel32.GetDriveTypeW(root)
            if dtype in (2, 3, 4) and os.path.isdir(root):
                out.append({"label": root, "path": root, "kind": "drive"})
    except Exception:
        pass
    if not out:
        anchor = Path.home().anchor or "C:\\"
        if os.path.isdir(anchor):
            out.append({"label": anchor, "path": anchor, "kind": "drive"})
    return out


def fs_roots(extra_dirs: list[str] | None = None) -> dict[str, Any]:
    """Return quick-jump root directories and the default starting path for the folder picker."""
    home = Path.home()
    docs = home / "Documents"
    default_path = docs if docs.is_dir() else home

    candidates: list[tuple[str, Path, str]] = [
        ("Documents", docs, "place"),
        ("Home", home, "place"),
        ("Desktop", home / "Desktop", "place"),
        ("Downloads", home / "Downloads", "place"),
    ]
    if isinstance(extra_dirs, list):
        for raw in extra_dirs:
            if isinstance(raw, str) and raw.strip():
                p = Path(raw).expanduser()
                candidates.append((p.name or str(p), p, "place"))

    roots: list[dict[str, str]] = []
    seen: set[str] = set()

    def add_root(label: str, p: Path, kind: str) -> None:
        try:
            if not p.is_dir():
                return
            res = p.resolve()
        except OSError:
            return
        key = os.path.normcase(str(res))
        if key in seen:
            return
        seen.add(key)
        roots.append({"label": label, "path": str(res), "kind": kind})

    for label, p, kind in candidates:
        add_root(label, p, kind)

    if os.name == "nt":
        for drv in _windows_drives():
            add_root(drv["label"], Path(drv["path"]), "drive")
    else:
        add_root("/", Path("/"), "drive")
        if sys.platform == "darwin":
            add_root("Volumes", Path("/Volumes"), "drive")

    try:
        default_str = str(default_path.resolve())
    except OSError:
        default_str = str(home)
    return {"default": default_str, "roots": roots}


def _fs_crumbs(resolved: Path) -> list[dict[str, str]]:
    """Build cumulative breadcrumb entries from a resolved directory path."""
    parts = resolved.parts
    if not parts:
        return [{"label": str(resolved), "path": str(resolved)}]
    crumbs: list[dict[str, str]] = []
    cur = Path(parts[0])
    crumbs.append({"label": parts[0], "path": str(cur)})
    for part in parts[1:]:
        cur = cur / part
        crumbs.append({"label": part, "path": str(cur)})
    return crumbs


def _proj_map_by_norm(projects: dict[str, str]) -> dict[str, str]:
    out: dict[str, str] = {}
    for k, v in (projects or {}).items():
        try:
            out[os.path.normcase(str(Path(v).resolve()))] = k
        except OSError:
            continue
    return out


def browse_dirs(
    raw_path: str,
    *,
    data_dir: Path,
    projects: dict[str, str],
    show_hidden: bool = False,
) -> dict[str, Any]:
    """List subdirectories of any non-forbidden host path for the Open Folder picker."""
    if not isinstance(raw_path, str) or "\0" in raw_path:
        raise ValueError("Invalid path")

    if not raw_path.strip():
        home = Path.home()
        docs = home / "Documents"
        candidate = docs if docs.is_dir() else home
    else:
        candidate = Path(raw_path.strip()).expanduser()

    try:
        target = candidate.resolve()
    except OSError as e:
        raise FileNotFoundError("Folder not found") from e

    if not target.exists():
        raise FileNotFoundError("Folder not found")
    if not target.is_dir():
        raise ValueError("That path is not a folder")

    proj_by_norm = _proj_map_by_norm(projects)
    allowed = set(proj_by_norm)
    if is_forbidden_project_dir(target, data_dir, allow_existing_paths=allowed):
        raise PermissionError("That folder cannot be opened")

    deny_dirs_lower = {d.lower() for d in DENY_DIRS}
    raw_dirs: list[dict[str, Any]] = []
    try:
        with os.scandir(target) as it:
            for entry in it:
                name = entry.name
                nl = name.lower()
                if nl == ".git" or nl in deny_dirs_lower:
                    continue
                if os.name == "nt" and nl in WINDOWS_SYSTEM_DIRS:
                    continue
                if not show_hidden and name.startswith("."):
                    continue
                try:
                    if not entry.is_dir(follow_symlinks=True):
                        continue
                    entry_res = Path(entry.path).resolve()
                    if is_forbidden_project_dir(entry_res, data_dir, allow_existing_paths=allowed):
                        continue
                    norm_entry = os.path.normcase(str(entry_res))
                    try:
                        is_git = (entry_res / ".git").exists()
                    except OSError:
                        is_git = False
                    raw_dirs.append({
                        "name": name,
                        "path": str(entry_res),
                        "is_git": is_git,
                        "existing_project": proj_by_norm.get(norm_entry),
                    })
                except (OSError, PermissionError):
                    continue
    except PermissionError as e:
        raise PermissionError("Permission denied") from e
    except OSError as e:
        raise FileNotFoundError("Folder not found") from e

    raw_dirs.sort(key=lambda x: x["name"].lower())
    truncated = len(raw_dirs) > MAX_LIST
    if truncated:
        raw_dirs = raw_dirs[:MAX_LIST]

    norm_target = os.path.normcase(str(target))
    try:
        target_is_git = (target / ".git").exists()
    except OSError:
        target_is_git = False

    parent_str = str(target.parent) if target.parent != target else None
    return {
        "path": str(target),
        "name": target.name or str(target),
        "parent": parent_str,
        "crumbs": _fs_crumbs(target),
        "is_git": target_is_git,
        "existing_project": proj_by_norm.get(norm_target),
        "entries": raw_dirs,
        "truncated": truncated,
    }


def create_fs_dir(
    parent_raw: str,
    name: str,
    *,
    data_dir: Path,
    projects: dict[str, str],
) -> dict[str, str]:
    """Create a new subfolder under parent_raw for the Open Folder picker."""
    if not isinstance(parent_raw, str) or not parent_raw.strip() or "\0" in parent_raw:
        raise ValueError("Invalid parent folder")
    try:
        parent = Path(parent_raw.strip()).expanduser().resolve()
    except OSError as e:
        raise FileNotFoundError("Parent folder not found") from e
    if not parent.exists():
        raise FileNotFoundError("Parent folder not found")
    if not parent.is_dir():
        raise ValueError("Parent path is not a folder")

    allowed = set(_proj_map_by_norm(projects))
    if is_forbidden_project_dir(parent, data_dir, allow_existing_paths=allowed):
        raise PermissionError("Cannot create folders inside that location")

    clean = clean_entry_name(name)
    dest = parent / clean
    if dest.exists():
        raise FileExistsError("A file or folder with that name already exists")
    if is_forbidden_project_dir(dest, data_dir, allow_existing_paths=allowed):
        raise PermissionError("Cannot create that folder")

    dest.mkdir()
    return {"name": clean, "path": str(dest.resolve())}
