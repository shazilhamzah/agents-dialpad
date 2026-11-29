"""Subagent event summary helpers for chats and live runs."""
from __future__ import annotations

from .runs import RunManager
from .store import Store

SPAWN_TOOL_NAMES = frozenset({
    "agent",
    "task",
    "invoke_subagent",
    "spawn_agent",
    "run_workflow",
    "dispatch_agent",
    "subagent",
    "call_agent",
})


def is_subagent_tool(name: str | None, inp: dict | None) -> bool:
    """Return True if a tool_use event spawns a subagent or swarm worker."""
    low = (name or "").strip().lower()
    if low in SPAWN_TOOL_NAMES:
        return True
    if low == "swarm" and isinstance(inp, dict) and str(inp.get("action") or "").lower() == "add":
        return True
    return False


def _node_name(name: str | None, inp: dict | None, fallback: str) -> str:
    if not isinstance(inp, dict):
        return fallback
    for key in ("name", "Role", "role", "subagent_type", "TypeName", "type", "description", "Description"):
        val = inp.get(key)
        if isinstance(val, str) and val.strip():
            return val.strip()[:60]
    return fallback


def _iter_chat_events(chat: dict, active_run=None):
    for msg in chat.get("messages") or []:
        if msg.get("role") == "assistant":
            yield False, (msg.get("events") or [])
    if active_run is not None and not active_run.done:
        yield True, list(active_run.events)


def summarize_chat(chat: dict, active_run=None) -> dict:
    """Build a compact summary of all subagents and nested tool activity in a chat."""
    nodes: list[dict] = []
    node_by_id: dict[str, dict] = {}
    tool_counts: dict[str, int] = {}

    for is_live, events in _iter_chat_events(chat, active_run=active_run):
        saw_done = False
        was_stopped = False
        for ev in events:
            et = ev.get("type")
            if et == "tool_use":
                tid = str(ev.get("id") or "")
                tname = ev.get("name") or ""
                tinp = ev.get("input") if isinstance(ev.get("input"), dict) else {}
                if tid and is_subagent_tool(tname, tinp):
                    node = {
                        "id": tid,
                        "name": _node_name(tname, tinp, tname or "Subagent"),
                        "type": (
                            tinp.get("subagent_type")
                            or tinp.get("TypeName")
                            or ("swarm" if tname.lower() == "swarm" else tname)
                        ),
                        "status": "running" if is_live else "done",
                        "parent_id": "root",
                        "tool_count": 0,
                    }
                    node_by_id[tid] = node
                    nodes.append(node)
            elif et == "tool_result":
                tid = str(ev.get("id") or "")
                if tid in node_by_id:
                    node_by_id[tid]["status"] = "error" if ev.get("is_error") else "done"
            elif et == "subagent_tool_use":
                pid = str(ev.get("parent_id") or "")
                if pid:
                    tool_counts[pid] = tool_counts.get(pid, 0) + 1
                tid = str(ev.get("id") or "")
                tname = ev.get("name") or ""
                tinp = ev.get("input") if isinstance(ev.get("input"), dict) else {}
                if tid and is_subagent_tool(tname, tinp) and tid not in node_by_id:
                    node = {
                        "id": tid,
                        "name": _node_name(tname, tinp, tname or "Subagent"),
                        "type": tinp.get("subagent_type") or tinp.get("TypeName") or tname,
                        "status": "running" if is_live else "done",
                        "parent_id": pid or "root",
                        "tool_count": 0,
                    }
                    node_by_id[tid] = node
                    nodes.append(node)
            elif et == "subagent_tool_result":
                tid = str(ev.get("id") or "")
                if tid in node_by_id:
                    node_by_id[tid]["status"] = "error" if ev.get("is_error") else "done"
            elif et == "done":
                saw_done = True
                was_stopped = bool(ev.get("stopped"))

        if saw_done or not is_live:
            for node in nodes:
                if node["status"] == "running":
                    node["status"] = "stopped" if was_stopped else "done"

    for node in nodes:
        node["tool_count"] = tool_counts.get(node["id"], 0)

    running = sum(1 for n in nodes if n["status"] == "running")
    done = sum(1 for n in nodes if n["status"] == "done")
    errors = sum(1 for n in nodes if n["status"] == "error")
    stopped = sum(1 for n in nodes if n["status"] == "stopped")

    return {
        "chat_id": chat.get("id", ""),
        "title": chat.get("title", ""),
        "provider": chat.get("provider", ""),
        "project": chat.get("project", ""),
        "updated": chat.get("updated", 0),
        "running_chat": active_run is not None and not active_run.done,
        "total": len(nodes),
        "running": running,
        "done": done,
        "errors": errors,
        "stopped": stopped,
        "subagent_tools": sum(tool_counts.values()),
        "nodes": nodes,
    }


def summarize_all(store: Store, runs: RunManager, limit: int = 30) -> list[dict]:
    """Summarize recent and active chats that have spawned at least one subagent."""
    listed = store.list()
    out: list[dict] = []
    seen: set[str] = set()

    # Check active runs first, then recent chats up to `limit`
    candidate_ids: list[str] = []
    for cid, run in runs.runs.items():
        if not run.done and cid not in seen:
            seen.add(cid)
            candidate_ids.append(cid)
    for item in listed[:limit]:
        cid = item.get("id")
        if cid and cid not in seen:
            seen.add(cid)
            candidate_ids.append(cid)

    for cid in candidate_ids:
        try:
            chat = store.get(cid)
        except KeyError:
            continue
        summary = summarize_chat(chat, active_run=runs.active(cid))
        if summary["total"] > 0:
            out.append(summary)

    out.sort(key=lambda s: (not s["running_chat"], -(s["updated"] or 0)))
    return out
