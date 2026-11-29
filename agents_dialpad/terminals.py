"""Interactive multi-kind terminal registry and persistent session manager."""
from __future__ import annotations

import asyncio
import codecs
import json
import os
import re
import secrets
import shutil
import signal
import struct
import subprocess
import sys
import threading
import time
import uuid
from pathlib import Path

from .proc import kill_group, kill_tree
from .store import ID_RE

SHELL_ID_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,31}$")
IDEMPOTENCY_KEY_RE = re.compile(r"^[A-Za-z0-9._:-]{8,128}$")


class IdempotencyCache:
    """Short-lived TTL + in-flight coalescing cache keyed by (scope, Idempotency-Key)."""

    def __init__(self, ttl_seconds: float = 300.0, max_entries: int = 256) -> None:
        self.ttl_seconds = ttl_seconds
        self.max_entries = max_entries
        self._entries: dict[tuple[str, str], tuple[float, dict]] = {}
        self._inflight: dict[tuple[str, str], asyncio.Future] = {}

    def _prune(self, now: float) -> None:
        expired = [k for k, (exp, _) in self._entries.items() if exp <= now]
        for k in expired:
            self._entries.pop(k, None)
        while len(self._entries) > self.max_entries:
            oldest_key = min(self._entries, key=lambda k: self._entries[k][0])
            self._entries.pop(oldest_key, None)

    async def run(self, scope: str, key: str | None, fn, is_valid=None) -> dict:
        if not key or not isinstance(key, str):
            return await fn()
        clean_key = key.strip()
        if not IDEMPOTENCY_KEY_RE.fullmatch(clean_key):
            return await fn()

        cache_key = (scope, clean_key)
        now = time.monotonic()
        self._prune(now)

        cached = self._entries.get(cache_key)
        if cached is not None:
            exp, payload = cached
            if exp > now and (is_valid is None or is_valid(payload)):
                return dict(payload)
            self._entries.pop(cache_key, None)

        inflight = self._inflight.get(cache_key)
        if inflight is not None:
            res = await asyncio.shield(inflight)
            return dict(res)

        loop = asyncio.get_running_loop()
        fut: asyncio.Future = loop.create_future()
        self._inflight[cache_key] = fut
        try:
            result = await fn()
            self._prune(time.monotonic())
            self._entries[cache_key] = (time.monotonic() + self.ttl_seconds, dict(result))
            if not fut.done():
                fut.set_result(dict(result))
            return result
        except BaseException as exc:
            if not fut.done():
                fut.set_exception(exc)
            raise
        finally:
            if self._inflight.get(cache_key) is fut:
                self._inflight.pop(cache_key, None)


class FavoriteCommandsStore:
    """Atomic JSON store for user-saved terminal favorite commands."""

    MAX_FAVORITES = 100

    def __init__(self, path: Path) -> None:
        self.path = path

    def _read(self) -> list[dict]:
        if not self.path.exists():
            return []
        try:
            raw = json.loads(self.path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return []
        if not isinstance(raw, list):
            return []
        out: list[dict] = []
        for item in raw:
            if isinstance(item, dict) and isinstance(item.get("id"), str) and ID_RE.match(item["id"]):
                out.append(dict(item))
        return out

    def _write(self, items: list[dict]) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_name(f"{self.path.name}.{secrets.token_hex(4)}.tmp")
        tmp.write_text(json.dumps(items, indent=2) + "\n", encoding="utf-8")
        os.replace(tmp, self.path)

    @staticmethod
    def _validate_label(label: object) -> str:
        if not isinstance(label, str):
            raise ValueError("Label must be a string")
        clean = " ".join(label.split()).strip()
        if not (1 <= len(clean) <= 60):
            raise ValueError("Label must be 1-60 characters")
        return clean

    @staticmethod
    def _validate_command(command: object) -> str:
        if not isinstance(command, str):
            raise ValueError("Command must be a string")
        clean = command.strip()
        if not (1 <= len(clean) <= 2000):
            raise ValueError("Command must be 1-2000 characters")
        return clean

    @staticmethod
    def _validate_shell(shell: object) -> str:
        if shell is None or shell == "":
            return ""
        if not isinstance(shell, str):
            raise ValueError("Shell must be a string")
        clean = shell.strip()
        if clean and not SHELL_ID_RE.fullmatch(clean):
            raise ValueError("Invalid shell id")
        return clean

    @staticmethod
    def _validate_project(project: object) -> str:
        if project is None or project == "":
            return ""
        if not isinstance(project, str):
            raise ValueError("Project must be a string")
        clean = project.strip()
        if len(clean) > 80:
            raise ValueError("Project name must be at most 80 characters")
        return clean

    def list(self) -> list[dict]:
        items = self._read()
        items.sort(key=lambda item: (not bool(item.get("pinned", True)), float(item.get("created") or 0)))
        return [dict(item) for item in items]

    def add(
        self,
        label: str,
        command: str,
        shell: str = "",
        project: str = "",
        pinned: bool = True,
        fav_id: str = "",
    ) -> dict:
        clean_label = self._validate_label(label)
        clean_command = self._validate_command(command)
        clean_shell = self._validate_shell(shell)
        clean_project = self._validate_project(project)
        clean_pinned = bool(pinned)

        if fav_id:
            if not isinstance(fav_id, str) or not ID_RE.match(fav_id):
                raise ValueError("Invalid favorite id")
            target_id = fav_id
        else:
            target_id = uuid.uuid4().hex

        items = self._read()
        now = time.time()
        existing_idx = next((i for i, item in enumerate(items) if item.get("id") == target_id), None)
        if existing_idx is None and len(items) >= self.MAX_FAVORITES:
            raise ValueError(f"Maximum favorite commands reached ({self.MAX_FAVORITES})")

        record = {
            "id": target_id,
            "label": clean_label,
            "command": clean_command,
            "shell": clean_shell,
            "project": clean_project,
            "pinned": clean_pinned,
            "created": items[existing_idx].get("created", now) if existing_idx is not None else now,
            "updated": now,
        }
        if existing_idx is not None:
            items[existing_idx] = record
        else:
            items.append(record)
        self._write(items)
        return dict(record)

    def update(self, fav_id: str, **patch) -> dict | None:
        if not ID_RE.match(fav_id):
            return None
        items = self._read()
        idx = next((i for i, item in enumerate(items) if item.get("id") == fav_id), None)
        if idx is None:
            return None
        current = dict(items[idx])
        if "label" in patch and patch["label"] is not None:
            current["label"] = self._validate_label(patch["label"])
        if "command" in patch and patch["command"] is not None:
            current["command"] = self._validate_command(patch["command"])
        if "shell" in patch and patch["shell"] is not None:
            current["shell"] = self._validate_shell(patch["shell"])
        if "project" in patch and patch["project"] is not None:
            current["project"] = self._validate_project(patch["project"])
        if "pinned" in patch and patch["pinned"] is not None:
            current["pinned"] = bool(patch["pinned"])
        current["updated"] = time.time()
        items[idx] = current
        self._write(items)
        return dict(current)

    def delete(self, fav_id: str) -> bool:
        if not ID_RE.match(fav_id):
            return False
        items = self._read()
        kept = [item for item in items if item.get("id") != fav_id]
        if len(kept) == len(items):
            return False
        self._write(kept)
        return True


def normalize_custom_shells(raw) -> tuple[list[dict], list[str]]:
    """Validate config['terminal_shells']. Returns (clean list, human-readable problems). Never raises."""
    if raw is None:
        return [], []
    if not isinstance(raw, list):
        return [], ["terminal_shells must be a list of shell objects"]

    clean: list[dict] = []
    problems: list[str] = []
    seen: set[str] = set()

    for i, item in enumerate(raw):
        if not isinstance(item, dict):
            problems.append(f"terminal_shells[{i}] must be an object")
            continue
        sid = item.get("id")
        if not isinstance(sid, str) or not SHELL_ID_RE.fullmatch(sid):
            problems.append(f"terminal_shells[{i}] id must match ^[a-z0-9][a-z0-9_-]{{0,31}}$")
            continue
        if sid in seen:
            problems.append(f"terminal_shells[{i}] duplicate id '{sid}'")
            continue
        label = item.get("label")
        if not isinstance(label, str) or not (1 <= len(label.strip()) <= 40):
            problems.append(f"terminal_shells[{i}] ('{sid}') label must be 1-40 characters")
            continue
        argv = item.get("argv")
        if not isinstance(argv, list) or not argv or not all(isinstance(x, str) and x for x in argv):
            problems.append(f"terminal_shells[{i}] ('{sid}') argv must be a non-empty list of strings")
            continue
        prompt = item.get("prompt", ">")
        if not isinstance(prompt, str) or len(prompt) > 16:
            problems.append(f"terminal_shells[{i}] ('{sid}') prompt must be a string up to 16 characters")
            continue
        echoes_input = item.get("echoes_input", False)
        if not isinstance(echoes_input, bool):
            problems.append(f"terminal_shells[{i}] ('{sid}') echoes_input must be a boolean")
            continue

        seen.add(sid)
        clean.append({
            "id": sid,
            "label": label.strip(),
            "argv": list(argv),
            "prompt": prompt or ">",
            "echoes_input": echoes_input,
        })

    return clean, problems


def _find_git_bash() -> str | None:
    """Find Git Bash on Windows without ever picking legacy C:\\Windows\\system32\\bash.exe."""
    candidates: list[Path] = []
    git_exe = shutil.which("git")
    if git_exe:
        git_root = Path(git_exe).resolve().parent.parent
        candidates.append(git_root / "bin" / "bash.exe")
        candidates.append(git_root / "usr" / "bin" / "bash.exe")
    candidates.extend([
        Path(r"C:\Program Files\Git\bin\bash.exe"),
        Path(r"C:\Program Files (x86)\Git\bin\bash.exe"),
        Path.home() / "AppData" / "Local" / "Programs" / "Git" / "bin" / "bash.exe",
    ])
    for cand in candidates:
        try:
            if cand.is_file():
                return str(cand)
        except OSError:
            continue
    return None


def _resolve_exe(cmd: str) -> str | None:
    if not cmd:
        return None
    p = Path(cmd)
    if p.is_absolute():
        return str(p) if p.is_file() else None
    return shutil.which(cmd)


def detect_shells(custom_shells: list[dict] | None = None) -> list[dict]:
    """Detect available interactive shells and REPLs on this host."""
    shells: list[dict] = []
    seen: set[str] = set()

    def add(
        sid: str, label: str, argv: list[str], prompt: str, echoes_input: bool, category: str, path: str,
        pty_argv: list[str] | None = None,
    ) -> None:
        if sid in seen:
            return
        seen.add(sid)
        shells.append({
            "id": sid,
            "label": label,
            "argv": argv,
            "pty_argv": pty_argv or argv,
            "prompt": prompt,
            "echoes_input": echoes_input,
            "category": category,
            "path": path,
        })

    if os.name == "nt":
        if exe := shutil.which("pwsh"):
            add("pwsh", "PowerShell 7", [exe, "-NoLogo", "-NoProfile", "-NoExit", "-Command", "-"], "PS7>", False, "shell", exe, [exe, "-NoLogo", "-NoProfile"])
        if exe := shutil.which("powershell"):
            add("powershell", "PowerShell", [exe, "-NoLogo", "-NoProfile", "-NoExit", "-Command", "-"], "PS>", False, "shell", exe, [exe, "-NoLogo", "-NoProfile"])
        if exe := shutil.which("cmd"):
            add("cmd", "Command Prompt", [exe], "CMD>", True, "shell", exe)
        if exe := _find_git_bash():
            add("git-bash", "Git Bash", [exe], "bash$", False, "shell", exe, [exe, "--login", "-i"])
        if exe := shutil.which("wsl"):
            add("wsl", "WSL", [exe], "wsl$", False, "shell", exe)
        if exe := shutil.which("nu"):
            add("nu", "Nushell", [exe], "nu>", False, "shell", exe)
        py_exe = sys.executable or shutil.which("python")
        if py_exe:
            add("python", "Python REPL", [py_exe, "-i", "-u"], ">>>", False, "repl", py_exe, [py_exe, "-i"])
        if exe := shutil.which("node"):
            add("node", "Node.js REPL", [exe, "-i"], "node>", False, "repl", exe)
    else:
        if exe := shutil.which("zsh"):
            add("zsh", "Zsh", [exe], "zsh%", False, "shell", exe, [exe, "-l"])
        if exe := shutil.which("bash"):
            add("bash", "Bash", [exe], "bash$", False, "shell", exe, [exe, "-l"])
        if exe := shutil.which("fish"):
            add("fish", "Fish", [exe], "fish>", False, "shell", exe, [exe, "-l"])
        if exe := shutil.which("sh"):
            add("sh", "POSIX sh", [exe], "$", False, "shell", exe)
        if exe := shutil.which("pwsh"):
            add("pwsh", "PowerShell", [exe, "-NoLogo", "-NoProfile", "-NoExit", "-Command", "-"], "PS>", False, "shell", exe, [exe, "-NoLogo", "-NoProfile"])
        if exe := shutil.which("nu"):
            add("nu", "Nushell", [exe], "nu>", False, "shell", exe)
        py_exe = shutil.which("python3") or sys.executable
        if py_exe:
            add("python", "Python REPL", [py_exe, "-i", "-u"], ">>>", False, "repl", py_exe, [py_exe, "-i"])
        if exe := shutil.which("node"):
            add("node", "Node.js REPL", [exe, "-i"], "node>", False, "repl", exe)

    for custom in custom_shells or ():
        sid = custom.get("id")
        argv = custom.get("argv") or []
        if not sid or sid in seen or not argv:
            continue
        exe = _resolve_exe(argv[0])
        if not exe:
            continue
        add(
            sid,
            custom["label"],
            [exe, *argv[1:]],
            custom.get("prompt", ">"),
            bool(custom.get("echoes_input", False)),
            "custom",
            exe,
        )

    return shells


def public_shell(shell: dict) -> dict:
    """Return safe public shell metadata without exposing raw argv or host paths."""
    return {
        "id": shell["id"],
        "label": shell["label"],
        "prompt": shell["prompt"],
        "echoes_input": bool(shell["echoes_input"]),
        "category": shell["category"],
    }


def _posix_pty():
    try:
        import fcntl
        import pty
        import termios
    except ImportError:
        return None
    return fcntl, pty, termios


def _win_pty():
    try:
        from winpty import PtyProcess  # pywinpty: ConPTY on Windows 10+
    except Exception:
        return None
    return PtyProcess


def pty_available() -> bool:
    """True when terminals get a real pseudo-terminal (line editing, Tab completion, colours, full-screen apps)."""
    return _posix_pty() is not None if os.name != "nt" else _win_pty() is not None


def clamp_size(cols, rows) -> tuple[int, int]:
    try:
        c = int(cols)
    except (TypeError, ValueError):
        c = 80
    try:
        r = int(rows)
    except (TypeError, ValueError):
        r = 24
    return max(10, min(500, c)), max(4, min(200, r))


def _set_winsize(fd: int, cols: int, rows: int) -> None:
    import fcntl
    import termios
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))


class TerminalSession:
    """A persistent interactive shell/REPL with a replayable NDJSON event buffer.

    Runs inside a real pseudo-terminal when the host has one (POSIX `pty`, or ConPTY through pywinpty on
    Windows), so the shell does its own echo, line editing, history and Tab completion, and the browser
    is a plain terminal emulator. Without one it falls back to pipes, where the browser edits lines itself.
    """

    MAX_EVENTS = 4000
    MAX_BUFFER_CHARS = 1_000_000
    MAX_INPUT_BYTES = 65_536

    def __init__(
        self,
        shell: dict,
        project: str,
        cwd: str,
        title: str = "",
        cols: int = 80,
        rows: int = 24,
    ) -> None:
        now = time.time()
        self.id: str = uuid.uuid4().hex
        self.shell_id: str = shell["id"]
        self.label: str = shell["label"]
        self.prompt: str = shell["prompt"]
        self.echoes_input: bool = bool(shell["echoes_input"])
        self.argv: list[str] = list(shell["argv"])
        self.pty_argv: list[str] = list(shell.get("pty_argv") or shell["argv"])
        self.project: str = project
        self.cwd: str = cwd
        self.title: str = title.strip() or f"{self.label} · {project}"
        self.cols, self.rows = clamp_size(cols, rows)
        self.created: float = now
        self.last_activity: float = now
        self.alive: bool = False
        self.exit_code: int | None = None
        self.pid: int | None = None
        self.mode: str = "pipe"  # "pty" (POSIX), "winpty" (Windows ConPTY) or "pipe"
        self.proc: asyncio.subprocess.Process | None = None
        self._master: int | None = None   # POSIX pty master fd
        self._wp = None                   # pywinpty PtyProcess
        self.cond = asyncio.Condition()
        self.events: list[dict] = []
        self._next_seq: int = 0
        self._total_chars: int = 0
        self._reader_task: asyncio.Task | None = None
        self._deleted: bool = False

    @property
    def is_pty(self) -> bool:
        return self.mode in ("pty", "winpty")

    async def _append_event(self, ev: dict) -> None:
        async with self.cond:
            item = {**ev, "seq": self._next_seq}
            self._next_seq += 1
            text_len = len(item.get("data") or "")
            self.events.append(item)
            self._total_chars += text_len
            while len(self.events) > 1 and (len(self.events) > self.MAX_EVENTS or self._total_chars > self.MAX_BUFFER_CHARS):
                dropped = self.events.pop(0)
                self._total_chars = max(0, self._total_chars - len(dropped.get("data") or ""))
            self.last_activity = item.get("ts") or time.time()
            self.cond.notify_all()

    def _env(self) -> dict:
        env = os.environ.copy()
        env["PYTHONUNBUFFERED"] = "1"
        env["TERM"] = "xterm-256color"
        env["COLORTERM"] = "truecolor"
        if os.name != "nt":
            env.setdefault("LANG", "C.UTF-8")  # services often start without a locale; shells then mangle UTF-8
        return env

    async def start(self) -> None:
        env = self._env()
        if os.name != "nt" and _posix_pty() is not None:
            await self._start_posix_pty(env)
        elif os.name == "nt" and _win_pty() is not None:
            await self._start_winpty(env)
        else:
            await self._start_pipe(env)
        self.alive = True
        self.exit_code = None
        self.last_activity = time.time()
        await self._append_event({
            "type": "meta",
            "shell": self.shell_id,
            "label": self.label,
            "prompt": self.prompt,
            "echoes_input": self.echoes_input,
            "pty": self.is_pty,
            "cols": self.cols,
            "rows": self.rows,
            "project": self.project,
            "cwd": self.cwd,
            "pid": self.pid,
            "ts": self.last_activity,
        })

    # ------------------------------------------------------------------ POSIX pty
    async def _start_posix_pty(self, env: dict) -> None:
        fcntl, pty, termios = _posix_pty()
        master, slave = pty.openpty()
        _set_winsize(master, self.cols, self.rows)

        def _child_setup() -> None:  # runs in the child: own session, with the pty as controlling terminal
            os.setsid()
            fcntl.ioctl(0, termios.TIOCSCTTY, 0)

        try:
            proc = await asyncio.create_subprocess_exec(
                *self.pty_argv, cwd=self.cwd, env=env,
                stdin=slave, stdout=slave, stderr=slave,
                preexec_fn=_child_setup,
            )
        except BaseException:
            os.close(master)
            raise
        finally:
            os.close(slave)
        os.set_blocking(master, False)
        self.mode = "pty"
        self.proc = proc
        self.pid = proc.pid
        self._master = master
        self._reader_task = asyncio.create_task(self._posix_read_loop(proc, master))

    async def _posix_read_loop(self, proc: asyncio.subprocess.Process, master: int) -> None:
        loop = asyncio.get_running_loop()
        queue: asyncio.Queue = asyncio.Queue()
        dec = codecs.getincrementaldecoder("utf-8")("replace")

        def on_readable() -> None:
            try:
                data = os.read(master, 65536)
            except BlockingIOError:
                return
            except OSError:  # EIO: every process holding the pty slave is gone
                data = b""
            if not data:
                loop.remove_reader(master)
            queue.put_nowait(data)

        loop.add_reader(master, on_readable)
        exited = asyncio.ensure_future(proc.wait())
        code = None
        try:
            while True:
                getter = asyncio.ensure_future(queue.get())
                done, _ = await asyncio.wait({getter, exited}, return_when=asyncio.FIRST_COMPLETED)
                if getter not in done:
                    getter.cancel()
                    # The shell exited but something it started still holds the pty: take what is buffered and stop.
                    await asyncio.sleep(0.05)
                    while not queue.empty():
                        data = queue.get_nowait()
                        if data:
                            await self._emit_output(dec.decode(data))
                    break
                data = getter.result()
                if not data:
                    break
                await self._emit_output(dec.decode(data))
            code = await proc.wait()
        except asyncio.CancelledError:
            if proc.returncode is None:
                kill_tree(proc.pid)
            raise
        finally:
            loop.remove_reader(master)
            if not exited.done():
                exited.cancel()
            if self._master == master:
                self._master = None
            try:
                os.close(master)
            except OSError:
                pass
        await self._mark_exit(proc, code)

    # ------------------------------------------------------------------ Windows ConPTY
    async def _start_winpty(self, env: dict) -> None:
        PtyProcess = _win_pty()
        wp = await asyncio.to_thread(
            PtyProcess.spawn, list(self.pty_argv), cwd=self.cwd, env=env,
            dimensions=(self.rows, self.cols),
        )
        self.mode = "winpty"
        self._wp = wp
        self.proc = None
        self.pid = wp.pid
        self._reader_task = asyncio.create_task(self._winpty_read_loop(wp))

    async def _winpty_read_loop(self, wp) -> None:
        loop = asyncio.get_running_loop()
        queue: asyncio.Queue = asyncio.Queue()

        def pump() -> None:  # pywinpty reads block, so they run on a thread of their own
            while True:
                try:
                    data = wp.read(65536)
                except Exception:  # EOFError once the console closes
                    break
                if data:
                    try:
                        loop.call_soon_threadsafe(queue.put_nowait, data)
                    except RuntimeError:
                        break
                elif not wp.isalive():
                    break
                else:
                    time.sleep(0.01)
            try:
                loop.call_soon_threadsafe(queue.put_nowait, None)
            except RuntimeError:
                pass

        threading.Thread(target=pump, name=f"winpty-{self.id[:8]}", daemon=True).start()
        try:
            while True:
                data = await queue.get()
                if data is None:
                    break
                await self._emit_output(data if isinstance(data, str) else data.decode("utf-8", "replace"))
        except asyncio.CancelledError:
            self._winpty_terminate(wp)
            raise
        for _ in range(20):
            if not wp.isalive():
                break
            await asyncio.sleep(0.05)
        try:
            code = wp.exitstatus
        except Exception:
            code = None
        if self._wp is wp:
            self.alive = False
            self.exit_code = code
            await self._append_event({"type": "exit", "exit_code": code, "ts": time.time()})

    @staticmethod
    def _winpty_terminate(wp) -> None:
        try:
            if wp.isalive():
                kill_tree(wp.pid)
        except Exception:
            pass
        try:
            wp.terminate(force=True)
        except Exception:
            pass

    # ------------------------------------------------------------------ pipes (fallback)
    async def _start_pipe(self, env: dict) -> None:
        kwargs: dict = {
            "cwd": self.cwd,
            "env": env,
            "stdin": asyncio.subprocess.PIPE,
            "stdout": asyncio.subprocess.PIPE,
            "stderr": asyncio.subprocess.STDOUT,
        }
        if os.name == "nt":
            kwargs["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP
        proc = await asyncio.create_subprocess_exec(*self.argv, **kwargs)
        self.mode = "pipe"
        self.proc = proc
        self.pid = proc.pid
        self._reader_task = asyncio.create_task(self._pipe_read_loop(proc))

    async def _pipe_read_loop(self, proc: asyncio.subprocess.Process) -> None:
        dec = codecs.getincrementaldecoder("utf-8")("replace")
        code = None
        try:
            assert proc.stdout is not None
            while True:
                chunk = await proc.stdout.read(4096)
                if not chunk:
                    break
                await self._emit_output(dec.decode(chunk))
            code = await proc.wait()
        except asyncio.CancelledError:
            if proc.returncode is None:
                kill_tree(proc.pid)
                try:
                    await proc.wait()
                except Exception:
                    pass
            raise
        except Exception as exc:
            await self._append_event({"type": "output", "data": f"\n[terminal error: {exc}]\n", "ts": time.time()})
            code = proc.returncode
        await self._mark_exit(proc, code)

    # ------------------------------------------------------------------ shared
    async def _emit_output(self, text: str) -> None:
        if text:
            await self._append_event({"type": "output", "data": text, "ts": time.time()})

    async def _mark_exit(self, proc, code) -> None:
        if self.proc is proc:
            self.alive = False
            self.exit_code = code if code is not None else proc.returncode
            await self._append_event({"type": "exit", "exit_code": self.exit_code, "ts": time.time()})

    def _running(self) -> bool:
        if not self.alive:
            return False
        if self.mode == "winpty":
            return self._wp is not None
        if self.mode == "pty":
            return self._master is not None and self.proc is not None and self.proc.returncode is None
        return self.proc is not None and self.proc.returncode is None

    async def write(self, data: str) -> None:
        if not self._running():
            raise RuntimeError("Terminal is not running")
        encoded = data.encode("utf-8")
        if len(encoded) > self.MAX_INPUT_BYTES:
            raise ValueError("Input exceeds maximum size")
        if self.mode == "pty":
            view = memoryview(encoded)
            deadline = time.monotonic() + 5
            while view:
                try:
                    n = os.write(self._master, view)
                    view = view[n:]
                except BlockingIOError:
                    if time.monotonic() > deadline:
                        raise RuntimeError("Terminal is not reading input") from None
                    await asyncio.sleep(0.01)
                except (OSError, TypeError) as exc:
                    raise RuntimeError(f"Terminal input failed: {exc}") from None
            self.last_activity = time.time()
            return
        if self.mode == "winpty":
            try:
                await asyncio.to_thread(self._wp.write, data)
            except Exception as exc:
                raise RuntimeError(f"Terminal input failed: {exc}") from None
            self.last_activity = time.time()
            return
        if not self.proc.stdin or self.proc.stdin.is_closing():
            raise RuntimeError("Terminal stdin is closed")
        self.proc.stdin.write(encoded)
        await self.proc.stdin.drain()
        await self._append_event({"type": "input", "data": data, "ts": time.time()})

    async def interrupt(self) -> None:
        if not self._running():
            raise RuntimeError("Terminal is not running")
        if self.is_pty:
            await self.write("\x03")  # the terminal turns ^C into SIGINT for whatever runs in the foreground
            return
        if os.name == "nt":
            try:
                self.proc.send_signal(signal.CTRL_BREAK_EVENT)
            except (OSError, ValueError):
                pass
        else:
            try:
                os.kill(self.proc.pid, signal.SIGINT)
            except ProcessLookupError:
                pass
        await self._append_event({"type": "signal", "signal": "SIGINT", "ts": time.time()})

    def resize(self, cols, rows) -> None:
        self.cols, self.rows = clamp_size(cols, rows)
        if self.mode == "pty" and self._master is not None:
            try:
                _set_winsize(self._master, self.cols, self.rows)
            except OSError:
                pass
        elif self.mode == "winpty" and self._wp is not None:
            try:
                self._wp.setwinsize(self.rows, self.cols)
            except Exception:
                pass

    async def clear(self) -> None:
        async with self.cond:
            self.events.clear()
            self._total_chars = 0
            self.cond.notify_all()

    def rename(self, title: str) -> str:
        if not isinstance(title, str):
            raise ValueError("Title must be a string")
        clean = " ".join(title.split()).strip()
        if not (1 <= len(clean) <= 80):
            raise ValueError("Title must be 1-80 characters")
        self.title = clean
        self.last_activity = time.time()
        return self.title

    def kill(self) -> None:
        self.alive = False
        if self.mode == "winpty":
            wp, self._wp = self._wp, None
            if wp is not None:
                self._winpty_terminate(wp)
        else:
            proc = self.proc
            if self.mode == "pipe" and proc and proc.stdin and not proc.stdin.is_closing():
                try:
                    proc.stdin.close()
                except (OSError, RuntimeError):
                    pass
            if proc and proc.returncode is None:
                kill_tree(proc.pid)
            elif proc and self.mode == "pty":
                kill_group(proc.pid)  # background jobs left behind by a shell that already exited
        if self._reader_task and not self._reader_task.done():
            self._reader_task.cancel()

    async def close(self) -> None:
        self._deleted = True
        task = self._reader_task
        self.kill()
        if task and not task.done():
            try:
                await asyncio.wait_for(task, timeout=2.0)
            except (asyncio.CancelledError, asyncio.TimeoutError, Exception):
                pass
        async with self.cond:
            self.cond.notify_all()

    async def restart(self) -> None:
        task = self._reader_task
        self.kill()
        if task and not task.done():
            try:
                await asyncio.wait_for(task, timeout=2.0)
            except (asyncio.CancelledError, asyncio.TimeoutError, Exception):
                pass
        self.proc = None
        self._wp = None
        self._reader_task = None
        await self.start()

    def summary(self) -> dict:
        return {
            "id": self.id,
            "shell": self.shell_id,
            "label": self.label,
            "prompt": self.prompt,
            "echoes_input": self.echoes_input,
            "pty": self.is_pty,
            "cols": self.cols,
            "rows": self.rows,
            "project": self.project,
            "cwd": self.cwd,
            "title": self.title,
            "created": self.created,
            "last_activity": self.last_activity,
            "alive": self.alive,
            "exit_code": self.exit_code,
            "pid": self.pid,
            "seq": self._next_seq,
        }


class TerminalManager:
    """Manages active and recently exited interactive terminal sessions."""

    def __init__(
        self,
        projects: dict[str, str],
        custom_shells: list[dict] | None = None,
        max_sessions: int = 8,
    ) -> None:
        self.projects = projects
        self.custom_shells = list(custom_shells or [])
        self.max_sessions = max_sessions
        self.sessions: dict[str, TerminalSession] = {}

    def _shells_by_id(self) -> dict[str, dict]:
        return {s["id"]: s for s in detect_shells(self.custom_shells)}

    def available_shells(self) -> list[dict]:
        return [public_shell(s) for s in detect_shells(self.custom_shells)]

    def list_sessions(self) -> list[dict]:
        items = [s.summary() for s in self.sessions.values()]
        items.sort(key=lambda x: -x["last_activity"])
        return items

    def get(self, session_id: str) -> TerminalSession | None:
        if not ID_RE.match(session_id):
            return None
        return self.sessions.get(session_id)

    async def create(self, shell_id: str, project: str, title: str = "", cols: int = 80, rows: int = 24) -> TerminalSession:
        shells = self._shells_by_id()
        shell = shells.get(shell_id)
        if not shell:
            raise KeyError(f"Unknown or unavailable terminal kind '{shell_id}'")
        cwd = self.projects.get(project)
        if not cwd or not Path(cwd).is_dir():
            raise FileNotFoundError(f"Project folder for '{project}' is not available")
        live_count = sum(1 for s in self.sessions.values() if s.alive)
        if live_count >= self.max_sessions:
            raise RuntimeError(f"Maximum concurrent terminals reached ({self.max_sessions})")
        session = TerminalSession(shell=shell, project=project, cwd=str(Path(cwd).resolve()), title=title, cols=cols, rows=rows)
        await session.start()
        self.sessions[session.id] = session
        return session

    async def delete(self, session_id: str) -> bool:
        session = self.get(session_id)
        if not session:
            return False
        self.sessions.pop(session_id, None)
        await session.close()
        return True

    def kill_all(self) -> None:
        for session in list(self.sessions.values()):
            session._deleted = True
            session.kill()
        self.sessions.clear()
