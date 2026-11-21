"""Know when agents-dialpad runs on a cloud VM, and let the phone deallocate that VM.

Only Azure is supported. Detection asks the Azure Instance Metadata Service (IMDS), which is reachable only from
inside an Azure VM, so on a laptop the probe simply times out and the cloud controls stay hidden.

Deallocating uses the VM's managed identity. Give it the "Virtual Machine Contributor" role on this VM only:

    az vm identity assign -g <rg> -n <vm>
    az role assignment create --assignee-object-id <principalId> --assignee-principal-type ServicePrincipal \
        --role "Virtual Machine Contributor" --scope <vm resource id>
"""
from __future__ import annotations

import json
import logging
import threading
import urllib.error
import urllib.request
from pathlib import Path

log = logging.getLogger(__name__)

IMDS = "http://169.254.169.254/metadata"
ARM = "https://management.azure.com"
IDLE_CONFIG = Path("/etc/default/vm-idle")

# IMDS must never go through a proxy.
_imds_opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

_lock = threading.Lock()
_cache: dict | None = None
_probed = False


class CloudError(Exception):
    pass


def _imds(path: str, timeout: float) -> bytes:
    req = urllib.request.Request(f"{IMDS}/{path}", headers={"Metadata": "true"})
    with _imds_opener.open(req, timeout=timeout) as r:
        return r.read()


def _token(timeout: float = 5.0) -> str:
    try:
        data = json.loads(_imds("identity/oauth2/token?api-version=2018-02-01&resource=https://management.azure.com/", timeout))
    except urllib.error.HTTPError as e:
        raise CloudError("This VM has no managed identity, so it cannot deallocate itself") from e
    except (OSError, ValueError) as e:
        raise CloudError(f"Could not get a token from Azure: {e}") from e
    tok = data.get("access_token")
    if not tok:
        raise CloudError("Azure returned no token")
    return tok


def _idle_minutes() -> int | None:
    """Minutes before the VM deallocates itself when idle, if the vm-idle timer is installed."""
    try:
        for line in IDLE_CONFIG.read_text(encoding="utf-8").splitlines():
            key, _, val = line.strip().partition("=")
            if key == "IDLE_MINUTES" and val.strip().isdigit():
                return int(val.strip())
    except OSError:
        pass
    return None


def detect(timeout: float = 1.0) -> dict | None:
    """Return a description of the cloud VM we run on, or None when not on a cloud VM."""
    try:
        meta = json.loads(_imds("instance?api-version=2021-02-01", timeout))
        compute = meta["compute"]
    except (OSError, ValueError, KeyError, TypeError):
        return None
    if not compute.get("resourceId"):
        return None
    try:
        _token()
        can_deallocate = True
    except CloudError:
        can_deallocate = False
    return {
        "provider": "azure",
        "name": compute.get("name", ""),
        "location": compute.get("location", ""),
        "size": compute.get("vmSize", ""),
        "resource_group": compute.get("resourceGroupName", ""),
        "resource_id": compute["resourceId"],
        "can_deallocate": can_deallocate,
        "idle_minutes": _idle_minutes(),
    }


def info() -> dict | None:
    """Cached detect(); the first call probes, later calls are free."""
    global _cache, _probed
    with _lock:
        if not _probed:
            _cache = detect()
            _probed = True
            if _cache:
                log.info("Running on Azure VM %s (%s)", _cache["name"], _cache["location"])
        return _cache


def probe_in_background() -> None:
    threading.Thread(target=info, name="cloud-probe", daemon=True).start()


def public(c: dict | None) -> dict | None:
    """What the phone sees: no resource ids."""
    if not c:
        return None
    return {k: c[k] for k in ("provider", "name", "location", "size", "can_deallocate", "idle_minutes")}


def deallocate(c: dict, timeout: float = 20.0) -> None:
    """Ask Azure to deallocate this VM. Returns once Azure accepted the request; the VM shuts down soon after."""
    tok = _token()
    url = f"{ARM}{c['resource_id']}/deallocate?api-version=2024-07-01"
    req = urllib.request.Request(url, data=b"", method="POST", headers={"Authorization": f"Bearer {tok}"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            if r.status not in (200, 202):
                raise CloudError(f"Azure answered {r.status}")
    except urllib.error.HTTPError as e:
        if e.code == 403:
            raise CloudError("The VM's identity is not allowed to deallocate it (needs Virtual Machine Contributor)") from e
        raise CloudError(f"Azure refused: HTTP {e.code}") from e
    except OSError as e:
        raise CloudError(f"Could not reach Azure: {e}") from e
