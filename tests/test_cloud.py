"""Cloud VM detection and the phone's deallocate button."""
from __future__ import annotations

import json
import urllib.error

import pytest
from fastapi.testclient import TestClient

from agents_dialpad import cloud, config
from agents_dialpad.app import create_app

VM = {
    "provider": "azure",
    "name": "dialtone-vm",
    "location": "uaenorth",
    "size": "Standard_B2as_v2",
    "resource_group": "rg",
    "resource_id": "/subscriptions/s/resourceGroups/rg/providers/Microsoft.Compute/virtualMachines/dialtone-vm",
    "can_deallocate": True,
    "idle_minutes": 45,
}


@pytest.fixture
def env(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DATA", tmp_path)
    monkeypatch.delenv("AG_TOKEN", raising=False)
    (tmp_path / "ws").mkdir()
    monkeypatch.setattr(cloud, "probe_in_background", lambda: None)

    def make(vm=None, **extra):
        monkeypatch.setattr(cloud, "info", lambda: vm)
        (tmp_path / "config.json").write_text(
            json.dumps({"projects": {"workspace": str(tmp_path / "ws")}, **extra}), encoding="utf-8"
        )
        cfg, token = config.load()
        return TestClient(create_app(cfg, token)), {"Authorization": "Bearer " + token}

    return make


def test_info_has_no_cloud_on_a_laptop(env):
    client, h = env(vm=None)
    assert client.get("/api/info", headers=h).json()["cloud"] is None
    assert client.post("/api/cloud/deallocate", headers=h).status_code == 404


def test_info_shows_cloud_without_resource_ids(env):
    client, h = env(vm=VM)
    c = client.get("/api/info", headers=h).json()["cloud"]
    assert c == {"provider": "azure", "name": "dialtone-vm", "location": "uaenorth",
                 "size": "Standard_B2as_v2", "can_deallocate": True, "idle_minutes": 45}


def test_cloud_controls_can_be_turned_off(env):
    client, h = env(vm=VM, cloud_controls=False)
    assert client.get("/api/info", headers=h).json()["cloud"] is None
    assert client.post("/api/cloud/deallocate", headers=h).status_code == 404


def test_deallocate_calls_azure(env, monkeypatch):
    called = []
    monkeypatch.setattr(cloud, "deallocate", lambda c: called.append(c["resource_id"]))
    client, h = env(vm=VM)
    r = client.post("/api/cloud/deallocate", headers=h)
    assert r.status_code == 200
    assert called == [VM["resource_id"]]


def test_deallocate_needs_token(env, monkeypatch):
    monkeypatch.setattr(cloud, "deallocate", lambda c: pytest.fail("must not deallocate"))
    client, h = env(vm=VM)
    assert client.post("/api/cloud/deallocate").status_code == 401


def test_deallocate_is_owner_only(env, monkeypatch):
    monkeypatch.setattr(cloud, "deallocate", lambda c: pytest.fail("must not deallocate"))
    client, h = env(vm=VM)
    dev = client.post("/api/devices", headers=h, json={"name": "Phone"}).json()
    h_dev = {"Authorization": "Bearer " + dev["url"].split("#token=")[1]}
    assert client.post("/api/cloud/deallocate", headers=h_dev).status_code == 403


def test_deallocate_without_identity_is_refused(env, monkeypatch):
    monkeypatch.setattr(cloud, "deallocate", lambda c: pytest.fail("must not deallocate"))
    client, h = env(vm={**VM, "can_deallocate": False})
    assert client.post("/api/cloud/deallocate", headers=h).status_code == 409


def test_deallocate_reports_azure_errors(env, monkeypatch):
    def boom(c):
        raise cloud.CloudError("The VM's identity is not allowed to deallocate it")
    monkeypatch.setattr(cloud, "deallocate", boom)
    client, h = env(vm=VM)
    r = client.post("/api/cloud/deallocate", headers=h)
    assert r.status_code == 502
    assert "not allowed" in r.json()["detail"]


def test_detect_returns_none_off_cloud(monkeypatch):
    def unreachable(path, timeout):
        raise urllib.error.URLError("no route")
    monkeypatch.setattr(cloud, "_imds", unreachable)
    assert cloud.detect() is None


def test_detect_reads_imds(monkeypatch, tmp_path):
    meta = {"compute": {"name": "vm1", "location": "uaenorth", "vmSize": "B2", "resourceGroupName": "rg",
                        "resourceId": "/subscriptions/s/resourceGroups/rg/providers/Microsoft.Compute/virtualMachines/vm1"}}

    def fake(path, timeout):
        if path.startswith("instance"):
            return json.dumps(meta).encode()
        return json.dumps({"access_token": "t"}).encode()
    monkeypatch.setattr(cloud, "_imds", fake)
    idle = tmp_path / "vm-idle"
    idle.write_text("# comment\nIDLE_MINUTES=30\n", encoding="utf-8")
    monkeypatch.setattr(cloud, "IDLE_CONFIG", idle)
    c = cloud.detect()
    assert c["name"] == "vm1" and c["can_deallocate"] is True and c["idle_minutes"] == 30


def test_detect_without_identity(monkeypatch, tmp_path):
    meta = {"compute": {"name": "vm1", "resourceId": "/x"}}

    def fake(path, timeout):
        if path.startswith("instance"):
            return json.dumps(meta).encode()
        raise urllib.error.HTTPError("u", 400, "no identity", {}, None)
    monkeypatch.setattr(cloud, "_imds", fake)
    monkeypatch.setattr(cloud, "IDLE_CONFIG", tmp_path / "missing")
    c = cloud.detect()
    assert c["can_deallocate"] is False and c["idle_minutes"] is None
