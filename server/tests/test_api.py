import json
import uuid

import pytest
from django.test import Client

from accounts.models import Device
from accounts.names import NAME_MAX, random_name
from saves.models import CloudSave, SaveRevision
from servers.models import GameServer, Membership

pytestmark = pytest.mark.django_db


def call(client, method, path, body=None, **headers):
    kwargs = {"content_type": "application/json", **headers}
    if body is not None:
        kwargs["data"] = json.dumps(body)
    return getattr(client, method)(path, **kwargs)


@pytest.fixture
def client():
    return Client()


def test_random_names_fit():
    for _ in range(200):
        name = random_name()
        assert 1 <= len(name) <= NAME_MAX and " " in name


def test_create_and_get_device(client):
    r = call(client, "post", "/api/devices", {})
    assert r.status_code == 201
    d = r.json()
    assert uuid.UUID(d["id"]) and d["name"] and d["prefs"] == {} and d["created"]
    r = client.get(f"/api/devices/{d['id']}")
    assert r.status_code == 200 and r.json()["name"] == d["name"]
    assert Device.objects.get(id=d["id"]).last_seen is not None


def test_unknown_and_bad_ids_404(client):
    assert client.get(f"/api/devices/{uuid.uuid4()}").status_code == 404
    assert client.get("/api/devices/not-a-uuid").status_code == 404
    assert client.get(f"/api/servers/{uuid.uuid4()}").status_code == 404


def test_rename_rules(client, device):
    url = f"/api/devices/{device.id}"
    r = call(client, "patch", url, {"name": "  Captain   Pebble  "})
    assert r.status_code == 200 and r.json()["name"] == "Captain Pebble"
    assert call(client, "patch", url, {"name": ""}).status_code == 400
    assert call(client, "patch", url, {"name": "   "}).status_code == 400
    assert call(client, "patch", url, {"name": "x" * 25}).status_code == 400
    assert call(client, "patch", url, {"name": 5}).status_code == 400
    assert call(client, "patch", url, {"name": "x" * 24}).status_code == 200


def test_prefs(client, device):
    url = f"/api/devices/{device.id}"
    r = call(client, "patch", url, {"prefs": {"sound": False, "layout": "duo"}})
    assert r.json()["prefs"] == {"sound": False, "layout": "duo"}
    assert client.get(url).json()["prefs"] == {"sound": False, "layout": "duo"}
    assert call(client, "patch", url, {"prefs": [1]}).status_code == 400
    assert call(client, "patch", url, {"prefs": {"x": "y" * 70000}}).status_code == 413


def test_archived_device_404(client, device):
    device.archive()
    assert client.get(f"/api/devices/{device.id}").status_code == 404
    assert client.get(f"/api/devices/{device.id}/saves").status_code == 404


def test_saves_put_get_and_revisions(client, device):
    base = f"/api/devices/{device.id}/saves/cragmoor/save"
    assert client.get(base).status_code == 404
    data1 = {"seed": 1, "inv": [1, 2], "chunk": {"$ta": "Uint8Array", "d": "AAEC"}}
    r = call(client, "put", base, {"data": data1, "version": 3})
    assert r.status_code == 200 and r.json()["updated"]
    got = client.get(base).json()
    assert got["data"] == data1 and got["version"] == 3 and got["updated"]
    call(client, "put", base, {"data": {"seed": 2}, "version": 4})
    call(client, "put", base, {"data": {"seed": 3}, "version": 4})
    assert client.get(base).json()["data"] == {"seed": 3}
    save = CloudSave.objects.get(device=device, game="cragmoor", slot="save")
    assert [r.data for r in SaveRevision.objects.filter(save_ref=save).order_by("id")] == [data1, {"seed": 2}]
    listing = client.get(f"/api/devices/{device.id}/saves").json()
    assert len(listing) == 1
    assert {k: v for k, v in listing[0].items() if k != "updated"} == {
        "game": "cragmoor", "slot": "save", "version": 4, "size": save.size}
    assert listing[0]["updated"]
    assert save.size == len('{"seed":3}')


def test_save_world_slot_names(client, device):
    r = call(client, "put", f"/api/devices/{device.id}/saves/cragmoor/world:abc-12", {"data": [1], "version": 1})
    assert r.status_code == 200
    assert call(client, "put", f"/api/devices/{device.id}/saves/cragmoor/a b", {"data": 1}).status_code in (400, 404)


def test_save_bad_bodies(client, device):
    base = f"/api/devices/{device.id}/saves/cragmoor/save"
    assert call(client, "put", base, {"version": 1}).status_code == 400
    assert call(client, "put", base, {"data": 1, "version": "x"}).status_code == 400
    assert client.put(base, data="not json", content_type="application/json").status_code == 400


def test_save_size_limit(client, device):
    base = f"/api/devices/{device.id}/saves/cragmoor/save"
    big = "x" * (5 * 1024 * 1024 + 10)
    assert call(client, "put", base, {"data": big, "version": 1}).status_code == 413
    ok = "x" * (4 * 1024 * 1024)
    assert call(client, "put", base, {"data": ok, "version": 1}).status_code == 200


def test_archived_save_hidden(client, device):
    base = f"/api/devices/{device.id}/saves/cragmoor/save"
    call(client, "put", base, {"data": {"a": 1}, "version": 1})
    CloudSave.objects.get().archive()
    assert client.get(base).status_code == 404
    assert client.get(f"/api/devices/{device.id}/saves").json() == []
    # writing again brings it back, the archived data kept as a revision
    call(client, "put", base, {"data": {"a": 2}, "version": 1})
    assert client.get(base).json()["data"] == {"a": 2}
    assert SaveRevision.objects.count() == 1


def test_create_and_get_server(client, device):
    r = call(client, "post", "/api/servers", {"device": str(device.id), "game": "cragmoor", "name": "Cliffside"})
    assert r.status_code == 201
    s = r.json()
    assert s["game"] == "cragmoor" and s["name"] == "Cliffside" and s["owner"] == str(device.id)
    assert s["ws"] == f"/ws/play/{s['id']}/" and s["created"]
    gs = GameServer.objects.get(id=s["id"])
    assert gs.settings["mode"] == "survival" and isinstance(gs.settings["seed"], int)
    info = client.get(f"/api/servers/{s['id']}").json()
    assert info == {"id": s["id"], "game": "cragmoor", "name": "Cliffside", "owner_name": "Mossy Wren",
                    "online": [], "created": s["created"]}
    # the owner's list has it
    mine = client.get(f"/api/devices/{device.id}/servers").json()
    assert [m["id"] for m in mine] == [s["id"]] and mine[0]["owner_name"] == "Mossy Wren"
    assert mine[0]["last_joined"]


def test_server_default_name_and_settings(client, device):
    r = call(client, "post", "/api/servers",
             {"device": str(device.id), "game": "cragmoor", "settings": {"seed": 42, "mode": "creative"}})
    assert r.status_code == 201 and r.json()["name"] == "Mossy Wren's world"
    assert GameServer.objects.get(id=r.json()["id"]).settings == {"seed": 42, "mode": "creative"}
    # a world recipe (games/cragmoor/recipe.js) is kept as it came, for the world host to make the world from
    recipe = {"name": "Frozen Isles", "land": {"ocean": 1.7}, "story": "none"}
    r = call(client, "post", "/api/servers",
             {"device": str(device.id), "game": "cragmoor", "settings": {"seed": 7, "mode": "survival", "recipe": recipe}})
    assert r.status_code == 201
    assert GameServer.objects.get(id=r.json()["id"]).settings == {"seed": 7, "mode": "survival", "recipe": recipe}
    for bad in ({"seed": -1}, {"seed": "x"}, {"mode": "hard"}, {"cheats": True}, [1], {"recipe": [1]}, {"recipe": "x"},
                {"recipe": {"about": "x" * 70000}}):
        r = call(client, "post", "/api/servers", {"device": str(device.id), "game": "cragmoor", "settings": bad})
        assert r.status_code == 400, bad


def test_server_unknown_game_or_device(client, device):
    assert call(client, "post", "/api/servers", {"device": str(device.id), "game": "nope"}).status_code == 400
    assert call(client, "post", "/api/servers", {"device": str(uuid.uuid4()), "game": "cragmoor"}).status_code == 404
    assert call(client, "post", "/api/servers", {"device": "zzz", "game": "cragmoor"}).status_code == 404
    assert call(client, "post", "/api/servers", {"device": str(device.id), "game": "cragmoor",
                                                 "name": "x" * 41}).status_code == 400


def test_archived_server_404_and_left_out(client, device):
    gs = GameServer.objects.create(game="cragmoor", name="Old", owner=device)
    from django.utils import timezone

    Membership.objects.create(server=gs, device=device, last_joined=timezone.now())
    gs.archive()
    assert client.get(f"/api/servers/{gs.id}").status_code == 404
    assert client.get(f"/api/devices/{device.id}/servers").json() == []


def test_health(client):
    r = client.get("/api/health")
    assert r.json() == {"ok": True, "worker": False}


def test_wrong_method(client):
    assert client.delete("/api/devices").status_code == 405


@pytest.mark.parametrize(
    "origin,allowed",
    [
        ("https://andrewbeers.me", True),
        ("http://localhost:8765", True),
        ("http://127.0.0.1:8080", True),
        ("http://localhost", True),
        ("https://evil.example", False),
        ("http://localhost.evil.example", False),
    ],
)
def test_cors(client, origin, allowed):
    r = client.get("/api/health", headers={"Origin": origin})
    assert (r.headers.get("Access-Control-Allow-Origin") == origin) is allowed
    pre = client.options(
        "/api/devices", headers={"Origin": origin, "Access-Control-Request-Method": "PUT",
                                 "Access-Control-Request-Headers": "content-type"}
    )
    assert pre.status_code == 204
    if allowed:
        assert "PUT" in pre.headers["Access-Control-Allow-Methods"]
        assert pre.headers["Access-Control-Allow-Headers"] == "Content-Type"
    else:
        assert "Access-Control-Allow-Origin" not in pre.headers


def test_cors_post_without_csrf(device):
    c = Client(enforce_csrf_checks=True)
    r = c.post("/api/devices", data="{}", content_type="application/json", headers={"Origin": "https://andrewbeers.me"})
    assert r.status_code == 201


def test_world_backup_parts_and_listing_by_prefix(client, device):
    # a Cragmoor world backed up in parts: an index and a slot per region, listed by prefix
    base = f"/api/devices/{device.id}/saves/cragmoor"
    for part in ("wb:w1:r0,0.0", "wb:w1:r-1,2.0", "wb:w1:meta"):
        assert call(client, "put", f"{base}/{part}", {"data": {"entries": [[part, 1]]}, "version": 1}).status_code == 200
    call(client, "put", f"{base}/wb:w1", {"data": {"groups": ["meta", "r0,0.0", "r-1,2.0"]}, "version": 1})
    call(client, "put", f"{base}/save", {"data": {"x": 1}, "version": 1})
    call(client, "put", f"/api/devices/{device.id}/saves/snake/save", {"data": {"x": 1}, "version": 1})
    got = client.get(f"/api/devices/{device.id}/saves?game=cragmoor&prefix=wb:w1").json()
    assert sorted(r["slot"] for r in got) == ["wb:w1", "wb:w1:meta", "wb:w1:r-1,2.0", "wb:w1:r0,0.0"]
    assert len(client.get(f"/api/devices/{device.id}/saves").json()) == 6
    assert len(client.get(f"/api/devices/{device.id}/saves?game=snake").json()) == 1
    # a part sent again keeps the one before as a revision (never deleted)
    call(client, "put", f"{base}/wb:w1:r0,0.0", {"data": {"entries": []}, "version": 1})
    s = CloudSave.objects.get(device=device, slot="wb:w1:r0,0.0")
    assert SaveRevision.objects.filter(save_ref=s).count() == 1


def test_cloud_storage_full(client, device, settings):
    settings.DEVICE_SAVES_MAX_BYTES = 1000
    base = f"/api/devices/{device.id}/saves/cragmoor"
    assert call(client, "put", f"{base}/wb:w1:a", {"data": "x" * 600, "version": 1}).status_code == 200
    r = call(client, "put", f"{base}/wb:w1:b", {"data": "x" * 600, "version": 1})
    assert r.status_code == 413 and "full" in r.json()["error"]
    assert not CloudSave.objects.filter(slot="wb:w1:b").exists()
    # replacing a slot with something no bigger still works
    assert call(client, "put", f"{base}/wb:w1:a", {"data": "y" * 500, "version": 1}).status_code == 200
