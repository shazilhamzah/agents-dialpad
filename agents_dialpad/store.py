"""Tiny JSON-file chat store (one file per chat)."""
from __future__ import annotations

import json
import os
import re
import secrets
import time
import uuid
from pathlib import Path

ID_RE = re.compile(r"^[0-9a-f]{32}$")


class Store:
    def __init__(self, directory: Path):
        self.dir = directory
        self.dir.mkdir(parents=True, exist_ok=True)

    def _path(self, chat_id: str) -> Path:
        if not ID_RE.match(chat_id):
            raise KeyError(chat_id)
        return self.dir / f"{chat_id}.json"

    def create(self, provider: str, project: str, mode: str, model: str = "", folder: str = "") -> dict:
        now = time.time()
        clean_folder = FolderStore.normalize_path(folder) if folder and folder.strip() else ""
        chat = {
            "id": uuid.uuid4().hex,
            "title": "New chat",
            "provider": provider,
            "project": project,
            "folder": clean_folder,
            "mode": mode,
            "model": model,  # "" = the CLI's default
            "session_id": None,
            "pinned": False,
            "created": now,
            "updated": now,
            "messages": [],
        }
        self.save(chat)
        return chat

    def get(self, chat_id: str) -> dict:
        path = self._path(chat_id)
        if not path.exists():
            raise KeyError(chat_id)
        return json.loads(path.read_text(encoding="utf-8"))

    def save(self, chat: dict) -> None:
        path = self._path(chat["id"])
        tmp = path.with_name(f"{path.name}.{secrets.token_hex(4)}.tmp")
        tmp.write_text(json.dumps(chat), encoding="utf-8")
        os.replace(tmp, path)

    def exists(self, chat_id: str) -> bool:
        try:
            return self._path(chat_id).exists()
        except KeyError:
            return False

    def delete(self, chat_id: str) -> None:
        path = self._path(chat_id)
        if path.exists():
            path.unlink()

    def list(self) -> list[dict]:
        out = []
        for p in self.dir.glob("*.json"):
            try:
                c = json.loads(p.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            item = {k: c.get(k) for k in ("id", "title", "provider", "project", "mode", "updated")}
            item["pinned"] = bool(c.get("pinned"))
            item["folder"] = c.get("folder") or ""
            out.append(item)
        out.sort(key=lambda c: (not c["pinned"], -(c["updated"] or 0)))
        return out

    def search(self, q: str, limit: int = 50) -> list[dict]:
        """Case-insensitive substring match on title, user messages and assistant text. Adds a short 'snippet'."""
        out = []
        q_lower = q.lower()
        if not q_lower:
            return self.list()[:limit]

        for p in self.dir.glob("*.json"):
            try:
                c = json.loads(p.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue

            texts: list[str] = []
            if c.get("title"):
                texts.append(c["title"])
            for m in c.get("messages", []):
                if m.get("role") == "user" and m.get("text"):
                    texts.append(m["text"])
                elif m.get("role") == "assistant":
                    for ev in m.get("events", []):
                        if ev.get("type") == "text" and ev.get("text"):
                            texts.append(ev["text"])

            match_text = None
            pos = -1
            for t in texts:
                idx = t.lower().find(q_lower)
                if idx != -1:
                    match_text = t
                    pos = idx
                    break

            if match_text is None:
                continue

            start = max(0, pos - 40)
            end = min(len(match_text), pos + len(q) + 60)
            raw_snippet = match_text[start:end]
            collapsed = " ".join(raw_snippet.split())
            if start > 0:
                collapsed = "…" + collapsed
            if end < len(match_text):
                collapsed = collapsed + "…"

            item = {k: c.get(k) for k in ("id", "title", "provider", "project", "mode", "updated")}
            item["pinned"] = bool(c.get("pinned"))
            item["folder"] = c.get("folder") or ""
            item["snippet"] = collapsed
            out.append(item)

        out.sort(key=lambda c: (not c["pinned"], -(c["updated"] or 0)))
        return out[:limit]

    def rename_folder(self, project: str, old_name: str, new_name: str, collapse_descendants: bool = False) -> int:
        """Update the folder (and optionally subfolders) on every chat in `project` matching `old_name`."""
        updated = 0
        old_lower = old_name.lower()
        prefix_lower = old_lower + "/"
        for p in self.dir.glob("*.json"):
            try:
                c = json.loads(p.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            if c.get("project") != project:
                continue
            cur_folder = c.get("folder") or ""
            cur_lower = cur_folder.lower()
            if cur_lower == old_lower:
                c["folder"] = new_name
                self.save(c)
                updated += 1
            elif cur_lower.startswith(prefix_lower):
                if collapse_descendants:
                    c["folder"] = new_name
                else:
                    suffix = cur_folder[len(old_name):]
                    c["folder"] = (new_name + suffix) if new_name else suffix.lstrip("/")
                self.save(c)
                updated += 1
        return updated


class FolderStore:
    """<data>/folders.json: per-project logical nested subfolder paths (e.g. 'Backend/Auth')."""

    def __init__(self, path: Path):
        self.path = path
        self._mtime: tuple[int, int] | None = None
        self._projects: dict[str, list[str]] = {}
        self._load()

    def _file_mtime(self) -> tuple[int, int] | None:
        try:
            st = self.path.stat()
            return (st.st_mtime_ns, st.st_size)
        except OSError:
            return None

    def _fresh(self) -> None:
        if self._file_mtime() != self._mtime:
            self._load()

    def _load(self) -> None:
        self._mtime = self._file_mtime()
        if self.path.exists():
            try:
                data = json.loads(self.path.read_text(encoding="utf-8-sig"))
                raw = data.get("projects") if isinstance(data, dict) else None
                if isinstance(raw, dict):
                    loaded: dict[str, list[str]] = {}
                    for proj, folders in raw.items():
                        if isinstance(proj, str) and isinstance(folders, list):
                            cleaned: list[str] = []
                            for f in folders:
                                if isinstance(f, str):
                                    try:
                                        norm = self.normalize_path(f)
                                    except ValueError:
                                        continue
                                    for anc in self._ancestors(norm):
                                        cleaned.append(anc)
                            if cleaned:
                                loaded[proj] = sorted(dict.fromkeys(cleaned), key=str.lower)
                    self._projects = loaded
                    return
            except (OSError, ValueError):
                pass
        self._projects = {}

    def _save(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_name(f"{self.path.name}.{secrets.token_hex(4)}.tmp")
        tmp.write_text(json.dumps({"projects": self._projects}, indent=2) + "\n", encoding="utf-8")
        os.replace(tmp, self.path)
        self._mtime = self._file_mtime()

    @staticmethod
    def normalize_path(path: str) -> str:
        raw_parts = path.replace("\\", "/").split("/")
        parts: list[str] = []
        for seg in raw_parts:
            clean = " ".join(seg.split())
            if not clean:
                continue
            if clean in (".", ".."):
                raise ValueError("Invalid folder name")
            if len(clean) > 60:
                raise ValueError("Folder name must be 1 to 60 characters")
            parts.append(clean)
        if not parts:
            raise ValueError("Folder name must be 1 to 60 characters")
        joined = "/".join(parts)
        if len(joined) > 200:
            raise ValueError("Folder path is too long (max 200 characters)")
        return joined

    @staticmethod
    def normalize_name(name: str) -> str:
        return FolderStore.normalize_path(name)

    @staticmethod
    def _ancestors(path: str) -> list[str]:
        parts = path.split("/")
        return ["/".join(parts[: i + 1]) for i in range(len(parts))]

    @staticmethod
    def parent_of(path: str) -> str:
        if "/" not in path:
            return ""
        return path.rsplit("/", 1)[0]

    def _canonicalize_with_existing(self, existing: list[str], path: str) -> str:
        by_lower = {f.lower(): f for f in existing}
        parts = path.split("/")
        resolved: list[str] = []
        for i, part in enumerate(parts):
            prefix = "/".join([*resolved, part])
            match = by_lower.get(prefix.lower())
            if match:
                resolved = match.split("/")
            else:
                resolved.append(part)
        return "/".join(resolved)

    def list(self) -> dict[str, list[str]]:
        self._fresh()
        return {proj: list(folders) for proj, folders in self._projects.items() if folders}

    def list_project(self, project: str) -> list[str]:
        self._fresh()
        return list(self._projects.get(project, []))

    def create(self, project: str, name: str, parent: str = "") -> tuple[str, list[str]]:
        self._fresh()
        if parent and parent.strip():
            parent_clean = self.normalize_path(parent)
            leaf_clean = self.normalize_path(name)
            clean = self.normalize_path(f"{parent_clean}/{leaf_clean}")
        else:
            clean = self.normalize_path(name)
        existing = self._projects.get(project, [])
        if any(f.lower() == clean.lower() for f in existing):
            raise ValueError(f"Folder '{clean}' already exists")
        canonical = self._canonicalize_with_existing(existing, clean)
        updated = set(existing)
        for anc in self._ancestors(canonical):
            if not any(f.lower() == anc.lower() for f in updated):
                updated.add(anc)
        sorted_list = sorted(updated, key=str.lower)
        self._projects[project] = sorted_list
        self._save()
        return canonical, list(sorted_list)

    def ensure(self, project: str, name: str) -> str:
        self._fresh()
        clean = self.normalize_path(name)
        existing = self._projects.get(project, [])
        canonical = self._canonicalize_with_existing(existing, clean)
        updated = set(existing)
        changed = False
        for anc in self._ancestors(canonical):
            if not any(f.lower() == anc.lower() for f in updated):
                updated.add(anc)
                changed = True
        if changed:
            self._projects[project] = sorted(updated, key=str.lower)
            self._save()
        return canonical

    def rename(self, project: str, old_name: str, new_name: str) -> tuple[str, list[str]]:
        self._fresh()
        old_clean = self.normalize_path(old_name)
        new_clean = self.normalize_path(new_name)
        if new_clean.lower().startswith(old_clean.lower() + "/"):
            raise ValueError("Cannot move a folder inside itself")
        existing = list(self._projects.get(project, []))
        if not any(f.lower() == old_clean.lower() for f in existing):
            raise KeyError(f"Folder '{old_clean}' not found")
        old_prefix = old_clean.lower() + "/"
        kept = [f for f in existing if f.lower() != old_clean.lower() and not f.lower().startswith(old_prefix)]
        if any(f.lower() == new_clean.lower() for f in kept):
            raise ValueError(f"Folder '{new_clean}' already exists")
        moved_children = [f for f in existing if f.lower().startswith(old_prefix)]
        new_canonical = self._canonicalize_with_existing(kept, new_clean)
        updated = set(kept)
        for anc in self._ancestors(new_canonical):
            if not any(f.lower() == anc.lower() for f in updated):
                updated.add(anc)
        for child in moved_children:
            shifted = new_canonical + child[len(old_clean):]
            if any(f.lower() == shifted.lower() for f in kept):
                raise ValueError(f"Folder '{shifted}' already exists")
            updated.add(shifted)
        sorted_list = sorted(updated, key=str.lower)
        self._projects[project] = sorted_list
        self._save()
        return new_canonical, list(sorted_list)

    def delete(self, project: str, name: str) -> list[str]:
        self._fresh()
        clean = self.normalize_path(name)
        existing = self._projects.get(project, [])
        prefix = clean.lower() + "/"
        updated = [f for f in existing if f.lower() != clean.lower() and not f.lower().startswith(prefix)]
        if updated:
            self._projects[project] = updated
        else:
            self._projects.pop(project, None)
        self._save()
        return list(updated)
