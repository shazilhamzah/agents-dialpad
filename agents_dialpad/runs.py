"""Background runs.

A turn runs as a background task that records its events, so the phone can lock, lose signal,
and reconnect later and still see (or replay) everything the agent did.
"""
from __future__ import annotations

import asyncio
import json
import os
import signal
import subprocess
import time
import uuid

from .keepawake import KeepAwake
from .proc import kill_group, kill_tree
from .alerts import AlertState, check_alerts
from .providers import PROVIDERS
from pathlib import Path
from . import uploads
from .store import Store
from .usage import UsageLog


class Run:
    def __init__(self, chat_id: str, project: str = ""):
        self.project = project
        self.id = uuid.uuid4().hex
        self.chat_id = chat_id
        self.events: list[dict] = []
        self.done = False
        self.stopped = False
        self.proc: asyncio.subprocess.Process | None = None
        self.task: asyncio.Task | None = None
        self.cond = asyncio.Condition()
        self.pending: dict[str, asyncio.Future] = {}
        self.decided: set[str] = set()
        self.action_tokens: dict[str, str] = {}
        # Set by the provider while the agent is idle between turns but kept alive by background tasks:
        # inject(text) -> bool delivers a follow-up message to that same live process.
        self.inject = None
        self.add_dirs: tuple[str, ...] = ()
        self.spec: tuple = ()  # (provider, mode, model) the agent process was started with
        self.handle = None     # the RunHandle the provider writes through, while this is its current reply
        self.stopped_waiting = False  # Stop came while the agent waited on background tasks

    async def wait_decision(self, req_id: str, timeout: float) -> tuple[bool, str]:
        loop = asyncio.get_running_loop()
        fut: asyncio.Future[tuple[bool, str]] = loop.create_future()
        self.pending[req_id] = fut
        try:
            return await asyncio.wait_for(fut, timeout=timeout)
        except asyncio.TimeoutError:
            self.action_tokens.pop(req_id, None)
            self.decided.add(req_id)
            return (False, "timeout")
        finally:
            self.pending.pop(req_id, None)

    def decide(self, req_id: str, allow: bool, by: str = "user") -> bool:
        self.action_tokens.pop(req_id, None)
        if req_id in self.decided:
            return False
        fut = self.pending.get(req_id)
        if not fut or fut.done():
            return False
        self.decided.add(req_id)
        fut.set_result((allow, by))
        return True

    async def emit(self, ev: dict) -> None:
        async with self.cond:
            self.events.append(ev)
            self.cond.notify_all()

    async def finish(self) -> None:
        self.action_tokens.clear()
        async with self.cond:
            self.done = True
            self.cond.notify_all()

    def kill(self) -> None:
        self.action_tokens.clear()
        if self.inject is not None:
            self.stopped_waiting = True
        self.stopped = True
        for req_id, fut in list(self.pending.items()):
            self.decided.add(req_id)
            if not fut.done():
                fut.set_result((False, "stopped"))
        self.pending.clear()
        self.kill_procs()

    def kill_procs(self) -> None:
        """Kill the agent and anything it started, without marking the reply as stopped by the user."""
        proc = self.proc
        if not proc:
            return
        if proc.returncode is None:
            kill_tree(proc.pid)
        else:
            # The agent already exited, but a background job it started can still hold the output pipe open.
            kill_group(proc.pid)


class RunHandle:
    """The provider's view of the reply it is producing.

    A follow-up message sent while the agent waits on background tasks goes into the same live process, but it
    starts a new reply (a new Run). The handle then points at that new Run, so the agent's later output,
    approvals and Stop all land there, while the provider keeps reading the same process."""

    __slots__ = ("run",)

    def __init__(self, run: Run) -> None:
        object.__setattr__(self, "run", run)

    def switch(self, run: Run) -> None:
        object.__setattr__(self, "run", run)

    def __getattr__(self, name):
        return getattr(self.run, name)

    def __setattr__(self, name, value) -> None:
        setattr(self.run, name, value)


def _compact(events: list[dict]) -> list[dict]:
    """Merge consecutive text deltas so saved chats stay small."""
    out: list[dict] = []
    for ev in events:
        if ev["type"] in ("ping", "background"):
            continue
        if ev["type"] == "text" and out and out[-1]["type"] == "text":
            out[-1] = {"type": "text", "text": out[-1]["text"] + ev["text"]}
        else:
            out.append(ev)
    return out


class RunManager:
    def __init__(
        self,
        store: Store,
        projects: dict[str, str],
        get_instructions=lambda project=None: "",
        allow_full=lambda: False,
        keep_awake: KeepAwake | None = None,
        on_finish=None,
        on_event=None,
        approval_timeout=lambda: 600.0,
        limit_alert_percent: int = 20,
        get_limits=None,
        notify=None,
    ):
        self.store = store
        self.projects = projects
        self.get_instructions = get_instructions
        self.allow_full = allow_full
        self.keep_awake = keep_awake or KeepAwake(enabled=False)
        self.on_finish = on_finish
        self.on_event = on_event
        self.approval_timeout = approval_timeout
        self.limit_alert_percent = limit_alert_percent
        self.get_limits = get_limits
        self.notify = notify
        self.runs: dict[str, Run] = {}  # latest run per chat
        self.done_grace = 10.0  # seconds to wait for the agent to exit after its final event
        self.stop_grace = 6.0   # seconds to wait for the agent to exit after Stop
        self.usage_path = store.dir.parent / "usage.json"  # last subscription usage, survives restarts
        self.usage_log = UsageLog(store.dir.parent / "usage-log.jsonl")
        self.alert_state = AlertState(store.dir.parent / "alerts.json")
        self.usage: dict | None = None
        try:
            self.usage = json.loads(self.usage_path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            pass

    def active(self, chat_id: str) -> Run | None:
        run = self.runs.get(chat_id)
        return run if run and not run.done else None

    def active_in_project(self, project: str) -> bool:
        return any(r.project == project for r in self.runs.values() if not r.done)

    async def _bounded(self, run: Run, events):
        """Yield the provider's events, but never let a finished or stopped reply hang.

        A provider reads the agent's output until the pipe closes. A background job the agent started (a dev
        server, a watcher) inherits that pipe, so it can stay open long after the agent printed its final
        result or was told to stop, and the chat would show "running" forever with a Stop button that does
        nothing. Once the reply is done or stopped, wait a short grace period, then kill what is left and end.

        A `done` only ends one turn: an agent that is still waiting on its own background tasks (`run.inject`
        set) runs another turn when they finish, so the grace period does not count while it waits, and any
        later output (a new turn) cancels it."""
        agen = events.__aiter__()
        linger_since: float | None = None
        step: asyncio.Future | None = None
        try:
            while True:
                step = asyncio.ensure_future(agen.__anext__())
                while True:
                    finished, _ = await asyncio.wait({step}, timeout=0.5)
                    if finished:
                        break
                    if run.stopped and linger_since is None:
                        linger_since = time.monotonic()
                    elif not run.stopped and run.inject is not None:
                        linger_since = None  # idle on purpose: waiting for its background tasks
                    grace = self.stop_grace if run.stopped else self.done_grace
                    if linger_since is not None and time.monotonic() - linger_since >= grace:
                        step.cancel()
                        try:
                            await step
                        except BaseException:  # noqa: BLE001 - the generator is being torn down
                            pass
                        run.kill_procs()
                        return
                try:
                    ev = step.result()
                except StopAsyncIteration:
                    return
                if ev.get("type") == "done":
                    if linger_since is None:
                        linger_since = time.monotonic()
                elif not run.stopped and ev.get("type") not in ("ping", "usage", "background"):
                    linger_since = None  # the agent started another turn
                yield ev
        finally:
            if step is not None and not step.done():
                step.cancel()
            try:
                await agen.aclose()
            except BaseException:  # noqa: BLE001
                pass

    @staticmethod
    def _add_user_message(chat: dict, text: str, attachments) -> None:
        user_msg = {"role": "user", "text": text, "ts": time.time()}
        if attachments:
            user_msg["attachments"] = [p.name for p in attachments]
        chat["messages"].append(user_msg)
        if chat["title"] == "New chat":
            chat["title"] = " ".join(text.split())[:48] or "New chat"
        chat["updated"] = time.time()

    @staticmethod
    def _prompt_text(text: str, attachments) -> str:
        if not attachments:
            return text
        return text + "\n\nAttached files (read them from these paths):\n" + "\n".join(f"- {p}" for p in attachments)

    @staticmethod
    def _spec(chat: dict) -> tuple:
        return (chat.get("provider"), chat.get("mode"), chat.get("model") or "")

    def start(self, chat: dict, text: str, attachments: list[Path] = ()) -> Run:
        run = Run(chat["id"], project=chat.get("project", ""))
        self.runs[chat["id"]] = run
        self._add_user_message(chat, text, attachments)
        self.store.save(chat)
        self.keep_awake.acquire()
        udir = uploads.upload_dir(chat["id"])
        add_dirs = [str(udir)] if (attachments or udir.exists()) else []
        run.add_dirs = tuple(add_dirs)
        run.spec = self._spec(chat)
        run.task = asyncio.create_task(self._drive(chat, run, self._prompt_text(text, attachments), add_dirs=add_dirs))
        return run

    async def follow_up(self, chat: dict, text: str, attachments: list[Path] = ()) -> Run | None:
        """Send a message to an agent that finished its turn but is still alive, waiting on background tasks it
        started. The message goes into that same process, so the tasks keep running and the agent still hears
        when they finish. Returns the new reply, or None when the agent cannot take a message (it is mid-turn,
        already exiting, or the chat's agent, mode or model changed since it started)."""
        old = self.active(chat["id"])
        if not old or old.inject is None or old.stopped:
            return None
        handle = getattr(old, "handle", None)
        if handle is None or old.spec != self._spec(chat):
            return None
        if attachments:
            udir = str(uploads.upload_dir(chat["id"]))
            if udir not in old.add_dirs:
                return None  # the live agent was not given the uploads folder
        if not old.inject(self._prompt_text(text, attachments)):
            return None
        # No await between delivering the message and switching the handle, so every event of the new turn
        # lands in the new reply.
        new = Run(chat["id"], project=old.project)
        new.proc, new.add_dirs, new.spec, new.handle = old.proc, old.add_dirs, old.spec, handle
        handle.switch(new)
        old.inject = None
        old.handle = None
        self.runs[chat["id"]] = new
        session_id = chat.get("session_id")
        fresh = self._persist(chat["id"], old, session_id)
        if fresh is not None:
            self._add_user_message(fresh, text, attachments)
            self.store.save(fresh)
        await old.finish()
        self._log_usage(chat, old)
        return new

    def _persist(self, chat_id: str, run: Run, session_id: str | None) -> dict | None:
        """Save a finished reply into its chat (re-read from disk, so edits made meanwhile are kept)."""
        try:
            fresh = self.store.get(chat_id)
        except KeyError:
            return None  # deleted while the reply was running: do not bring it back
        fresh["messages"].append(
            {"role": "assistant", "run_id": run.id, "events": _compact(run.events), "ts": time.time()}
        )
        if session_id:
            fresh["session_id"] = session_id
        fresh["updated"] = time.time()
        self.store.save(fresh)
        return fresh

    def _log_usage(self, chat: dict, run: Run) -> None:
        try:
            dones = [e for e in run.events if e.get("type") == "done"]
            done_ev = dones[-1] if dones else {}
            entry = {
                "ts": time.time(),
                "provider": chat.get("provider", ""),
                "model": chat.get("model", ""),
                "chat_id": chat.get("id", ""),
                "duration_ms": done_ev.get("duration_ms"),
                "input_tokens": done_ev.get("input_tokens"),
                "output_tokens": done_ev.get("output_tokens"),
                "cost_usd": done_ev.get("cost_usd"),
                "is_error": bool(done_ev.get("is_error", False)),
            }
            if run.stopped:
                entry["stopped"] = True
            self.usage_log.append(entry)
        except Exception as e:
            print(f"usage log failed: {type(e).__name__}: {e}")

    async def _drive(self, chat: dict, run: Run, text: str, add_dirs: list[str] = ()) -> None:
        provider = PROVIDERS[chat["provider"]]
        handle = RunHandle(run)
        run.handle = handle
        try:
            cwd = self.projects.get(chat["project"])
            if not cwd or not Path(cwd).is_dir():
                raise FileNotFoundError(f"Project folder for '{chat['project']}' is not available")
            # If full access was switched off in config.json, old "full" chats quietly drop to "can edit".
            effective = chat if (chat.get("mode") != "full" or self.allow_full()) else {**chat, "mode": "edit"}
            async for ev in self._bounded(handle, provider.stream(
                effective, text, cwd, handle, self.get_instructions(chat.get("project")),
                add_dirs=add_dirs, approval_timeout=self.approval_timeout(),
            )):
                run = handle.run  # a follow-up message may have started a new reply
                if ev["type"] == "session" and ev.get("session_id"):
                    chat["session_id"] = ev["session_id"]
                if ev["type"] == "usage" and ev.get("info"):
                    self.usage = ev["info"]
                    try:
                        self.usage_path.write_text(json.dumps(self.usage), encoding="utf-8")
                    except OSError:
                        pass
                if ev["type"] == "approval" and self.on_event and not run.stopped:
                    try:
                        res = self.on_event(chat["id"], run, ev)
                        if asyncio.iscoroutine(res):
                            await res
                    except Exception as e:
                        print(f"on_event failed: {type(e).__name__}: {e}")
                await run.emit(ev)
        except Exception as e:  # noqa: BLE001 - surface everything to the phone
            await handle.run.emit({"type": "error", "message": f"{type(e).__name__}: {e}"})
        finally:
            run = handle.run
            run.inject = None
            if run.stopped and (run.stopped_waiting or not any(e.get("type") == "done" for e in run.events)):
                run.events.append({"type": "done", "is_error": False, "stopped": True})
            self.keep_awake.release()
            self._persist(chat["id"], run, chat.get("session_id"))
            await run.finish()  # after persisting, so readers never miss the saved message
            if self.on_finish and not run.stopped:
                try:
                    await self.on_finish(chat["id"], run)
                except Exception as e:
                    print(f"on_finish failed: {type(e).__name__}: {e}")
            # Usage history and low-limit alerts run last: reading Antigravity's limits can take seconds,
            # and the phone must never wait for that before it sees the reply as done.
            self._log_usage(chat, run)
            if self.limit_alert_percent > 0 and self.get_limits:
                try:
                    limits_data = await self.get_limits()
                    check_alerts(self.alert_state, limits_data, self.limit_alert_percent, notify=self.notify)
                except Exception as e:
                    print(f"limit alert check failed: {type(e).__name__}: {e}")
