"""Claude Code provider: drives the official `claude` CLI in headless stream-json mode.

The gateway never touches your login or tokens; the CLI authenticates itself exactly as it
does in your terminal.

Normalised events yielded to the UI:
  session      {session_id, model}
  text         {text}                       streamed assistant text
  tool_use     {id, name, input}
  tool_result  {id, text, is_error}
  usage        {info}                       subscription rate-limit info
  background   {tasks: [{id, description}], waiting}
                                            background tasks the agent started; `waiting` is true while the
                                            agent is idle between turns, kept alive only by those tasks
  done         {is_error, result, cost_usd, duration_ms, denials, stopped}
  error        {message}

One reply can hold several turns. `claude -p` does not exit while a background task it started (a test run,
a build) is still going: when the task finishes it runs another turn to report on it, with its own `result`.
So a `done` event is not the end of the reply; the agent's exit is. While the agent is idle and only waiting
on background tasks, the provider sets `run.inject` so a follow-up message from the phone can go into the same
live process instead of killing it (and the tasks with it).
"""
from __future__ import annotations

import asyncio
import json
import os
import shutil
from typing import AsyncIterator

from ._cmd import extra_args
from ..proc import new_group_kwargs
from ..approvals import approval_event

# UI mode -> `claude --permission-mode`
MODES = {"readonly": "plan", "edit": "acceptEdits", "ask": "default", "full": "bypassPermissions"}
MAX_RESULT_CHARS = 4000
EMPTY_TURN_GRACE = 5.0  # seconds an empty turn waits for the next one before the agent may exit


def _exe() -> str | None:
    return shutil.which(os.environ.get("AG_CLAUDE", "claude"))


def _result_text(content) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "\n".join(b.get("text", "") for b in content if isinstance(b, dict) and b.get("type") == "text")
    return ""


class _Parser:
    """Turns raw stream-json objects into normalised events."""

    def __init__(self) -> None:
        self.msg_id: str | None = None
        self.streamed: set[str | None] = set()

    def feed(self, o: dict) -> list[dict]:
        t = o.get("type")
        out: list[dict] = []
        if t == "system":
            if o.get("subtype") == "init":
                out.append({"type": "session", "session_id": o.get("session_id"), "model": o.get("model")})
            elif o.get("subtype") == "background_tasks_changed":
                tasks = [
                    {"id": str(x.get("task_id") or ""), "description": str(x.get("description") or "")}
                    for x in o.get("tasks") or [] if isinstance(x, dict)
                ]
                out.append({"type": "background", "tasks": tasks})
        elif t == "stream_event":
            if o.get("parent_tool_use_id"):  # sub-agent chatter: skip
                return out
            e = o.get("event") or {}
            et = e.get("type")
            if et == "message_start":
                self.msg_id = (e.get("message") or {}).get("id")
            elif et == "content_block_delta":
                d = e.get("delta") or {}
                if d.get("type") == "text_delta" and d.get("text"):
                    self.streamed.add(self.msg_id)
                    out.append({"type": "text", "text": d["text"]})
        elif t == "assistant":
            parent_id = o.get("parent_tool_use_id")
            m = o.get("message") or {}
            for b in m.get("content") or []:
                bt = b.get("type")
                if bt == "text" and b.get("text") and not parent_id and m.get("id") not in self.streamed:
                    out.append({"type": "text", "text": b["text"]})
                elif bt == "tool_use":
                    if parent_id:
                        out.append({
                            "type": "subagent_tool_use",
                            "parent_id": parent_id,
                            "id": b.get("id"),
                            "name": b.get("name"),
                            "input": b.get("input"),
                        })
                    else:
                        out.append({"type": "tool_use", "id": b.get("id"), "name": b.get("name"), "input": b.get("input")})
        elif t == "user":
            parent_id = o.get("parent_tool_use_id")
            content = (o.get("message") or {}).get("content")
            if isinstance(content, list):
                for b in content:
                    if isinstance(b, dict) and b.get("type") == "tool_result":
                        text = _result_text(b.get("content"))
                        if len(text) > MAX_RESULT_CHARS:
                            text = text[:MAX_RESULT_CHARS] + "\n… (truncated)"
                        if parent_id:
                            out.append({
                                "type": "subagent_tool_result",
                                "parent_id": parent_id,
                                "id": b.get("tool_use_id"),
                                "text": text,
                                "is_error": bool(b.get("is_error")),
                            })
                        else:
                            out.append(
                                {"type": "tool_result", "id": b.get("tool_use_id"), "text": text, "is_error": bool(b.get("is_error"))}
                            )
        elif t == "rate_limit_event":
            out.append({"type": "usage", "info": o.get("rate_limit_info")})
        elif t == "control_request":
            req = o.get("request") or {}
            if req.get("subtype") == "can_use_tool":
                desc = o.get("description") or req.get("description") or (req.get("input") or {}).get("description") or ""
                out.append(
                    approval_event(
                        req_id=o.get("request_id"),
                        tool=req.get("tool_name"),
                        raw_input=req.get("input"),
                        description=desc,
                    )
                )
        elif t == "result":
            denials = [d.get("tool_name") if isinstance(d, dict) else str(d) for d in o.get("permission_denials") or []]
            usage = o.get("usage") or {}
            if (not o.get("is_error") and not o.get("result") and not usage.get("output_tokens")
                    and not usage.get("input_tokens") and not denials):
                # A turn that did nothing (a resumed session settling a task its previous process left behind).
                # It still ends a turn, but shows no footer in the middle of the reply.
                out.append({"type": "turn_end"})
                return out
            in_tok = usage.get("input_tokens")
            if in_tok is not None:
                in_tok += (usage.get("cache_read_input_tokens") or 0) + (usage.get("cache_creation_input_tokens") or 0)
            out.append(
                {
                    "type": "done",
                    "is_error": bool(o.get("is_error")),
                    "result": o.get("result"),
                    "cost_usd": o.get("total_cost_usd"),
                    "duration_ms": o.get("duration_ms"),
                    "denials": denials,
                    "input_tokens": in_tok,
                    "output_tokens": usage.get("output_tokens"),
                }
            )
        return out


class ClaudeProvider:
    name = "claude"
    label = "Claude Code"
    supports_ask = True

    MODELS = [
        {"id": "", "label": "Default"},
        {"id": "claude-fable-5-1", "label": "Fable 5.1"},
        {"id": "claude-opus-5-5", "label": "Opus 5.5"},
        {"id": "claude-sonnet-5-5", "label": "Sonnet 5.5"},
        {"id": "claude-haiku-5-5", "label": "Haiku 5.5"},
    ]

    def available(self) -> bool:
        return _exe() is not None

    async def status(self) -> dict:
        if not self.available():
            return {"state": "not_installed", "note": "not installed"}
        return {"state": "ready", "note": ""}

    async def models(self) -> list[dict]:
        return self.MODELS

    async def stream(
        self,
        chat: dict,
        prompt: str,
        cwd: str,
        run,
        instructions: str = "",
        add_dirs: tuple[str, ...] | list[str] = (),
        approval_timeout: float = 600.0,
    ) -> AsyncIterator[dict]:
        exe = _exe()
        if not exe:
            raise RuntimeError("`claude` was not found on PATH (set AG_CLAUDE to its full path).")
        env_timeout = os.environ.get("AG_APPROVAL_TIMEOUT")
        timeout = float(env_timeout) if env_timeout else approval_timeout
        is_ask = chat.get("mode") == "ask"
        args = [
            exe, *extra_args("AG_CLAUDE_ARGS"), "-p",
            "--output-format", "stream-json",
            "--verbose",
            "--include-partial-messages",
            "--permission-mode", MODES.get(chat.get("mode"), "plan"),
        ]
        # stream-json input in every mode: stdin stays open while the agent waits on background tasks, so a
        # follow-up message can be delivered to the same live process.
        args += ["--input-format", "stream-json"]
        if is_ask:
            args += ["--permission-prompts", "host", "--permission-prompt-tool", "stdio"]
        for d in add_dirs:
            args += ["--add-dir", d]
        if chat.get("model"):
            args += ["--model", chat["model"]]
        if instructions:
            args += ["--append-system-prompt", instructions]
        if chat.get("session_id"):
            args += ["--resume", chat["session_id"]]

        proc = await asyncio.create_subprocess_exec(
            *args,
            cwd=cwd,
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            limit=1 << 25,  # stream-json lines can be very long
            **new_group_kwargs(),
        )
        run.proc = proc
        stderr = bytearray()

        async def drain_stderr() -> None:
            while chunk := await proc.stderr.read(4096):
                if len(stderr) < 8000:
                    stderr.extend(chunk)

        err_task = asyncio.create_task(drain_stderr())
        turn_open = True   # the agent is working on a turn (not idle between turns)
        tasks: list[dict] = []
        ended = False      # this generator is finished; a late settle() timer must do nothing

        def stdin_open() -> bool:
            return bool(proc.stdin) and not proc.stdin.is_closing()

        def write_user(text: str) -> None:
            msg = {"type": "user", "message": {"role": "user", "content": text}}
            proc.stdin.write((json.dumps(msg) + "\n").encode("utf-8"))

        def inject(text: str) -> bool:
            """Deliver a follow-up message to the idle agent. False if it can no longer take one."""
            nonlocal turn_open
            if turn_open or not tasks or not stdin_open() or proc.returncode is not None:
                return False
            try:
                write_user(text)
            except (OSError, RuntimeError):
                return False
            turn_open = True
            run.inject = None
            return True

        def settle() -> dict | None:
            """After a turn ends or the task list changes while idle: let the agent exit once nothing keeps it
            busy, or offer follow-ups while background tasks keep it alive. Returns the event for the phone."""
            if turn_open or ended:
                return None
            if tasks and stdin_open():
                run.inject = inject
                return {"type": "background", "tasks": list(tasks), "waiting": True}
            run.inject = None
            if stdin_open():
                try:
                    proc.stdin.close()  # the agent finishes any queued turn, then exits
                except (OSError, RuntimeError):
                    pass
            return {"type": "background", "tasks": list(tasks), "waiting": False}

        try:
            write_user(prompt)
            await proc.stdin.drain()

            parser = _Parser()
            saw_done = False
            async for raw in proc.stdout:
                raw = raw.strip()
                if not raw:
                    continue
                try:
                    obj = json.loads(raw)
                except ValueError:
                    continue
                for ev in parser.feed(obj):
                    if ev["type"] == "session":
                        if not turn_open:
                            turn_open = True
                            if run.inject is not None:  # it was waiting; now working again
                                run.inject = None
                                yield {"type": "background", "tasks": list(tasks), "waiting": False}
                    elif ev["type"] == "background":
                        tasks = ev["tasks"]
                        ev = settle() or {**ev, "waiting": False}
                    elif ev["type"] == "turn_end":
                        saw_done = True
                        turn_open = False
                        if tasks:
                            if (bg := settle()) and bg["waiting"]:
                                yield bg
                        else:
                            # An empty turn usually comes right before the real one (a resumed session): closing
                            # stdin now would leave no way to send follow-ups later, so give it a moment.
                            asyncio.get_running_loop().call_later(EMPTY_TURN_GRACE, settle)
                        continue
                    if ev["type"] == "approval":
                        req_id = ev["id"]
                        yield ev
                        allow, by = await run.wait_decision(req_id, timeout)
                        if allow:
                            resp = {
                                "type": "control_response",
                                "response": {
                                    "subtype": "success",
                                    "request_id": req_id,
                                    "response": {
                                        "behavior": "allow",
                                        "updatedInput": ev.get("input"),
                                    },
                                },
                            }
                        else:
                            resp = {
                                "type": "control_response",
                                "response": {
                                    "subtype": "success",
                                    "request_id": req_id,
                                    "response": {
                                        "behavior": "deny",
                                        "message": "The user denied this",
                                    },
                                },
                            }
                        if proc.stdin and not proc.stdin.is_closing():
                            try:
                                proc.stdin.write((json.dumps(resp) + "\n").encode("utf-8"))
                                await proc.stdin.drain()
                            except (OSError, RuntimeError):
                                pass
                        yield {"type": "approval_result", "id": req_id, "allow": allow, "by": by}
                        continue

                    yield ev
                    if ev["type"] == "done":
                        saw_done = True
                        turn_open = False
                        if (bg := settle()) and bg["waiting"]:
                            yield bg

            code = await proc.wait()
            await err_task
            if not saw_done:
                if run.stopped:
                    yield {"type": "done", "is_error": False, "stopped": True}
                else:
                    tail = stderr.decode("utf-8", "replace").strip()[-800:]
                    yield {"type": "error", "message": f"claude exited with code {code}. {tail}"}
        finally:
            ended = True
            run.inject = None
            if proc.returncode is None:
                run.kill()
