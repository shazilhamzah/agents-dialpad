"""A stand-in for the `claude` CLI that speaks its stream-json output. Used by the integration tests.

Behaviour is driven by words in the prompt: SLOW (emit for ~30s), TOOL (one tool call), DENY (report a blocked command),
BGJOB (leave a background process holding stdout open, like a dev server the agent started).
Every invocation is appended to $FAKE_LOG as JSON so tests can assert on the exact flags the gateway passed.
"""
import json
import os
import sys
import time

args = sys.argv[1:]


def flag(name):
    return args[args.index(name) + 1] if name in args and args.index(name) + 1 < len(args) else None


is_stream = flag("--input-format") == "stream-json"
if is_stream:
    line = sys.stdin.readline()
    try:
        data = json.loads(line)
        prompt = data.get("message", {}).get("content", "")
    except Exception:
        prompt = line
else:
    prompt = sys.stdin.buffer.read().decode("utf-8")


def out(obj):
    sys.stdout.buffer.write((json.dumps(obj) + "\n").encode("utf-8"))
    sys.stdout.buffer.flush()


def delta(text):
    return {"type": "stream_event", "event": {"type": "content_block_delta", "delta": {"type": "text_delta", "text": text}}}


if os.environ.get("FAKE_LOG"):
    with open(os.environ["FAKE_LOG"], "a", encoding="utf-8") as fh:
        fh.write(json.dumps({"agent": "claude", "argv": args, "prompt": prompt}) + "\n")

session = flag("--resume") or "claude-session-1"
out({"type": "system", "subtype": "init", "session_id": session, "model": flag("--model") or "default"})
out({"type": "stream_event", "event": {"type": "message_start", "message": {"id": "m1"}}})

if is_stream and "NEEDS_APPROVAL" in prompt:
    req_id = "req-1"
    tool_use_id = "toolu-1"
    cmd = "echo hi"
    if "LONG_COMMAND" in prompt:
        cmd = "\n".join([f"echo line_{i} && npm run build -- --target=web-{i}" for i in range(20)])
    out({
        "type": "control_request",
        "request_id": req_id,
        "request": {
            "subtype": "can_use_tool",
            "tool_name": "Bash",
            "display_name": "Bash",
            "input": {"command": cmd},
            "description": "Run echo hi",
            "decision_reason_type": "subcommandResults",
            "tool_use_id": tool_use_id,
        },
    })
    resp_line = sys.stdin.readline()
    allow = False
    if resp_line:
        try:
            resp = json.loads(resp_line)
            allow = (resp.get("response", {}).get("response", {}).get("behavior") == "allow")
        except Exception:
            pass

    if allow:
        out({"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": tool_use_id, "content": "hi\n", "is_error": False}]}})
        reply = "pong approved"
        out(delta(reply))
        out({"type": "assistant", "message": {"id": "m1", "content": [{"type": "text", "text": reply}]}})
        out({"type": "result", "is_error": False, "result": reply, "total_cost_usd": 0.01, "duration_ms": 5, "permission_denials": [], "session_id": session})
    else:
        out({"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": tool_use_id, "content": "The user denied this", "is_error": True}]}})
        reply = "pong denied"
        out(delta(reply))
        out({"type": "assistant", "message": {"id": "m1", "content": [{"type": "text", "text": reply}]}})
        out({"type": "result", "is_error": False, "result": reply, "total_cost_usd": 0.01, "duration_ms": 5, "permission_denials": [{"tool_name": "Bash", "tool_use_id": tool_use_id}], "session_id": session})
    sys.exit(0)

def leave_background_job():
    import subprocess
    # Inherits our stdout, so the gateway's pipe stays open after this process exits.
    subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"], stdout=sys.stdout, stderr=sys.stderr,
                     close_fds=False)


if "BGJOB" in prompt:
    leave_background_job()

if "EMPTYFIRST" in prompt:
    # What a resumed session can do first: an empty turn with no tokens, then the real turn.
    out({"type": "result", "is_error": False, "result": "", "total_cost_usd": 0.5, "duration_ms": 141,
         "permission_denials": [], "session_id": session, "usage": {"input_tokens": 0, "output_tokens": 0}})
    out({"type": "system", "subtype": "init", "session_id": session, "model": flag("--model") or "default"})
    time.sleep(float(os.environ.get("FAKE_QUIET_SECONDS", "0")))  # a long foreground tool call prints nothing

if "BGTASK" in prompt:
    # Like `claude -p` with a background task: end the turn, stay alive until the task finishes, answer
    # follow-up messages meanwhile, then run one more turn to report the task, and exit once stdin is closed.
    import queue
    import threading

    lines: queue.Queue = queue.Queue()

    def read_stdin():
        for ln in sys.stdin:
            lines.put(ln)
        lines.put(None)

    threading.Thread(target=read_stdin, daemon=True).start()
    task = {"task_id": "bg1", "description": "Run the tests", "task_type": "local_bash"}

    def turn(text):
        out({"type": "system", "subtype": "init", "session_id": session, "model": flag("--model") or "default"})
        out(delta(text))
        out({"type": "result", "is_error": False, "result": text, "total_cost_usd": 0.01, "duration_ms": 5,
             "permission_denials": [], "session_id": session, "usage": {"input_tokens": 10, "output_tokens": 2}})

    out({"type": "system", "subtype": "background_tasks_changed", "tasks": [task]})
    out({"type": "system", "subtype": "task_started", **task, "is_backgrounded": True})
    out(delta("started"))
    out({"type": "result", "is_error": False, "result": "started", "total_cost_usd": 0.01, "duration_ms": 5,
         "permission_denials": [], "session_id": session, "usage": {"input_tokens": 10, "output_tokens": 2}})
    deadline = time.time() + float(os.environ.get("FAKE_BG_SECONDS", "3"))
    finished = eof = False
    while not (finished and eof):
        try:
            ln = lines.get(timeout=None if finished else max(0.0, deadline - time.time()))
        except queue.Empty:
            finished = True
            out({"type": "system", "subtype": "task_notification", "task_id": "bg1", "status": "completed"})
            out({"type": "system", "subtype": "background_tasks_changed", "tasks": []})
            turn("notified")
            continue
        if ln is None:
            eof = True
            continue
        try:
            text = json.loads(ln).get("message", {}).get("content", "")
        except ValueError:
            continue
        if os.environ.get("FAKE_LOG"):
            with open(os.environ["FAKE_LOG"], "a", encoding="utf-8") as fh:
                fh.write(json.dumps({"agent": "claude", "follow_up": text}) + "\n")
        turn("followup: " + text)
    sys.exit(0)

if "SLOW" in prompt:
    for i in range(300):
        out(delta(f"tick{i} "))
        time.sleep(0.1)

if "TOOL" in prompt:
    out({"type": "assistant", "message": {"id": "m0", "content": [{"type": "tool_use", "id": "t1", "name": "Bash", "input": {"command": "echo hi"}}]}})
    out({"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": "t1", "content": "hi\n", "is_error": False}]}})

info = {"mode": flag("--permission-mode"), "model": flag("--model"), "resumed": "--resume" in args, "system": flag("--append-system-prompt")}
reply = "pong " + json.dumps(info, sort_keys=True)
out(delta(reply[:12]))
out(delta(reply[12:]))
out({"type": "assistant", "message": {"id": "m1", "content": [{"type": "text", "text": reply}]}})
soon = float(int(time.time() / 86400) * 86400 + 86400)
out({"type": "rate_limit_event", "rate_limit_info": {"status": "allowed", "unifiedWindows": {
    "five_hour": {"utilization": 0.25, "resetsAt": soon}, "seven_day": {"utilization": 0.5, "resetsAt": soon + 86400}}}})
out({"type": "result", "is_error": False, "result": reply, "total_cost_usd": 0.01, "duration_ms": 5,
     "permission_denials": [{"tool_name": "Bash"}] if "DENY" in prompt else [], "session_id": session,
     "usage": {"input_tokens": 150, "output_tokens": 30}})
