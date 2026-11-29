"""Tests for subagent event parsing, summary aggregation, and API endpoints."""
from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient

from agents_dialpad import config, subagents
from agents_dialpad.app import create_app
from agents_dialpad.providers import antigravity, claude, codex
from agents_dialpad.store import Store


def test_claude_parser_captures_subagent_tools_but_skips_text_chatter():
    p = claude._Parser()
    # Subagent text and stream_event must still return []
    assert p.feed({
        "type": "assistant",
        "parent_tool_use_id": "agent_1",
        "message": {"id": "m1", "content": [{"type": "text", "text": "thinking..."}]},
    }) == []
    assert p.feed({
        "type": "stream_event",
        "parent_tool_use_id": "agent_1",
        "event": {"type": "content_block_delta", "delta": {"type": "text_delta", "text": "delta"}},
    }) == []

    # Subagent tool_use and tool_result must emit subagent_tool_use / subagent_tool_result
    tu = p.feed({
        "type": "assistant",
        "parent_tool_use_id": "agent_1",
        "message": {"id": "m2", "content": [{"type": "tool_use", "id": "sub_t1", "name": "Read", "input": {"file_path": "a.py"}}]},
    })
    assert tu == [{
        "type": "subagent_tool_use",
        "parent_id": "agent_1",
        "id": "sub_t1",
        "name": "Read",
        "input": {"file_path": "a.py"},
    }]

    tr = p.feed({
        "type": "user",
        "parent_tool_use_id": "agent_1",
        "message": {"content": [{"type": "tool_result", "tool_use_id": "sub_t1", "content": [{"type": "text", "text": "ok"}], "is_error": False}]},
    })
    assert tr == [{
        "type": "subagent_tool_result",
        "parent_id": "agent_1",
        "id": "sub_t1",
        "text": "ok",
        "is_error": False,
    }]


def test_codex_parser_handles_collab_and_mcp_tool_calls():
    p = codex._Parser(model="gpt-5")
    start = p.feed({
        "type": "item.started",
        "item": {"id": "c1", "type": "collab_tool_call", "tool": "spawn_agent", "arguments": {"name": "helper"}},
    })
    assert start == [{"type": "tool_use", "id": "c1", "name": "spawn_agent", "input": {"name": "helper"}}]

    done = p.feed({
        "type": "item.completed",
        "item": {"id": "c1", "type": "collab_tool_call", "tool": "spawn_agent", "status": "completed", "output": {"ok": True}},
    })
    assert done == [{"type": "tool_result", "id": "c1", "text": '{"ok": true}', "is_error": False}]


def test_antigravity_parser_handles_subagent_step_updates():
    p = antigravity._Parser()
    active = p.feed({
        "event": "step_update",
        "step_update": {
            "step_index": 2,
            "state": "ACTIVE",
            "step_type": "subagent",
            "tool_name": "invoke_subagent",
            "subagent_info": {
                "subagents": [
                    {"type_name": "self", "role": "Hydrogen Subagent 1", "initial_prompt": "Say hi."},
                ]
            },
        },
    })
    assert active == [{
        "type": "tool_use",
        "id": "2",
        "name": "invoke_subagent",
        "input": {"TypeName": "self", "Role": "Hydrogen Subagent 1", "Prompt": "Say hi."},
    }]

    done = p.feed({
        "event": "step_update",
        "step_update": {
            "step_index": 2,
            "state": "DONE",
            "step_type": "subagent",
            "tool_name": "invoke_subagent",
            "subagent_info": {
                "subagents": [
                    {
                        "type_name": "self",
                        "role": "Hydrogen Subagent 1",
                        "initial_prompt": "Say hi.",
                        "conversation_id": "2bfa3b4b-3ca1-41ca-90be-1631a2178f8d",
                    },
                ]
            },
        },
    })
    assert len(done) == 1
    assert done[0]["type"] == "tool_result"
    assert done[0]["id"] == "2"
    assert done[0]["is_error"] is False
    assert "2bfa3b4b-3ca1-41ca-90be-1631a2178f8d" in done[0]["text"]

    summary = subagents.summarize_chat({
        "id": "chat1",
        "title": "Test",
        "provider": "antigravity",
        "project": "ws",
        "messages": [{"role": "assistant", "events": [*active, *done, {"type": "done", "is_error": False}]}],
    })
    assert summary["total"] == 1
    assert summary["done"] == 1
    assert summary["nodes"][0]["name"] == "Hydrogen Subagent 1"
    assert summary["nodes"][0]["type"] == "self"


def test_subagents_endpoints_and_summary(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DATA", tmp_path)
    monkeypatch.delenv("AG_TOKEN", raising=False)
    ws = tmp_path / "ws"
    ws.mkdir()
    (tmp_path / "config.json").write_text(json.dumps({"projects": {"workspace": str(ws)}}), encoding="utf-8")
    cfg, token = config.load()
    h = {"Authorization": "Bearer " + token}

    store = Store(tmp_path / "chats")
    chat = store.create("claude", "workspace", "readonly")
    chat["title"] = "Swarm investigation"
    chat["messages"] = [
        {"role": "user", "text": "inspect repo"},
        {
            "role": "assistant",
            "events": [
                {"type": "tool_use", "id": "ag1", "name": "Agent", "input": {"description": "Repo scanner", "subagent_type": "Explore"}},
                {"type": "subagent_tool_use", "parent_id": "ag1", "id": "st1", "name": "Grep", "input": {"pattern": "TODO"}},
                {"type": "subagent_tool_result", "parent_id": "ag1", "id": "st1", "text": "found", "is_error": False},
                {"type": "tool_result", "id": "ag1", "text": "scan complete", "is_error": False},
                {"type": "tool_use", "id": "sw1", "name": "swarm", "input": {"action": "add", "name": "fixer", "brief": "fix bug"}},
                {"type": "tool_result", "id": "sw1", "text": "failed", "is_error": True},
                {"type": "done", "is_error": False},
            ],
        },
    ]
    store.save(chat)

    summary = subagents.summarize_chat(chat)
    assert summary["total"] == 2
    assert summary["done"] == 1
    assert summary["errors"] == 1
    assert summary["subagent_tools"] == 1

    with TestClient(create_app(cfg, token)) as client:
        assert client.get("/api/subagents").status_code == 401
        all_res = client.get("/api/subagents", headers=h)
        assert all_res.status_code == 200
        chats = all_res.json()["chats"]
        assert len(chats) == 1
        assert chats[0]["chat_id"] == chat["id"]
        assert chats[0]["total"] == 2

        one_res = client.get(f"/api/chats/{chat['id']}/subagents", headers=h)
        assert one_res.status_code == 200
        assert one_res.json()["subagent_tools"] == 1
        assert client.get("/api/chats/00000000000000000000000000000000/subagents", headers=h).status_code == 404
