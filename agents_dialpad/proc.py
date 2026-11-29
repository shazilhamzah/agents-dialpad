"""Subprocess utilities."""
from __future__ import annotations

import os
import signal
import subprocess
import threading

KILL_GRACE_SECONDS = 3.0


def new_group_kwargs() -> dict:
    """Spawn kwargs that put the child in its own process group (POSIX), so everything it starts,
    including background jobs that outlive it, can be stopped together with `kill_tree`."""
    if os.name == "nt":
        return {}
    return {"start_new_session": True}


def _killpg(pgid: int, sig: int) -> bool:
    try:
        os.killpg(pgid, sig)
        return True
    except (ProcessLookupError, PermissionError, OSError):
        return False


def _escalate(pgid: int) -> None:
    timer = threading.Timer(KILL_GRACE_SECONDS, _killpg, args=(pgid, signal.SIGKILL))
    timer.daemon = True
    timer.start()


def kill_group(pid: int) -> bool:
    """POSIX: stop the process group led by `pid` (SIGTERM, then SIGKILL after a grace period).

    Safe to call after the leader has exited: the group lives on while any member does, which is exactly
    the case of a background job still holding the agent's output pipe open. Returns False when there is
    no such group (the process was not started with `new_group_kwargs`, or everything already exited)."""
    if os.name == "nt":
        return False
    if _killpg(pid, signal.SIGTERM):
        _escalate(pid)
        return True
    return False


def kill_tree(pid: int) -> None:
    """Kill a process and all its children."""
    if os.name == "nt":
        subprocess.run(["taskkill", "/PID", str(pid), "/T", "/F"], capture_output=True)
        return
    if kill_group(pid):
        return
    try:
        os.kill(pid, signal.SIGTERM)
    except ProcessLookupError:
        pass
