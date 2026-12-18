"""The websocket relay: a fake world worker on /ws/host/ and phones on /ws/play/."""

import asyncio
import json
import uuid

import pytest
from channels.db import database_sync_to_async
from channels.testing import WebsocketCommunicator
from django.core.cache import cache
from datetime import timedelta

from django.utils import timezone

from accounts.models import Device
from fold.asgi import application
from servers.models import GameServer, Membership, WorldEntry
from servers.relay import WORKER_KEY, notify_archived, online_key

pytestmark = [pytest.mark.django_db(transaction=True)]

TIMEOUT = 2


@database_sync_to_async
def make_world(players=2, game="cragmoor"):
    owner = Device.objects.create(name="Owner Owl")
    gs = GameServer.objects.create(game=game, name="Test world", owner=owner, settings={"seed": 7, "mode": "survival"})
    devices = [Device.objects.create(name=f"Player {i + 1}") for i in range(players)]
    return gs, devices


async def host(token="test-token"):
    ws = WebsocketCommunicator(application, f"/ws/host/?token={token}")
    connected, _ = await ws.connect(timeout=TIMEOUT)
    assert connected
    return ws


async def player(gs, device, origin=None):
    headers = [(b"origin", origin.encode())] if origin else []
    ws = WebsocketCommunicator(application, f"/ws/play/{gs.id}/?device={device.id}", headers=headers)
    connected, _ = await ws.connect(timeout=TIMEOUT)
    assert connected
    return ws


async def recv(ws):
    return json.loads(await ws.receive_from(timeout=TIMEOUT))


async def send(ws, obj):
    await ws.send_to(text_data=json.dumps(obj))


async def expect_closed(ws, reason_part):
    frame = await recv(ws)
    assert frame["sys"] == "closed" and reason_part in frame["reason"], frame
    out = await ws.receive_output(timeout=TIMEOUT)
    assert out["type"] == "websocket.close"


async def open_room(w, gs, devices):
    """Players connect, the worker opens and readies the world; returns the player sockets."""
    p1 = await player(gs, devices[0])
    op = await recv(w)
    assert op == {"op": "open", "room": str(gs.id), "game": "cragmoor", "name": "Test world",
                  "settings": {"seed": 7, "mode": "survival"}}
    assert await recv(p1) == {"sys": "waiting"}
    await send(p1, {"m": {"t": "hello"}})  # held until ready
    await send(w, {"op": "ready", "room": str(gs.id)})
    assert await recv(w) == {"op": "join", "room": str(gs.id), "player": 1, "device": str(devices[0].id),
                             "name": "Player 1"}
    assert await recv(w) == {"op": "msg", "room": str(gs.id), "player": 1, "m": {"t": "hello"}}
    socks = [p1]
    for i, d in enumerate(devices[1:], start=2):
        p = await player(gs, d)
        assert await recv(w) == {"op": "join", "room": str(gs.id), "player": i, "device": str(d.id),
                                 "name": f"Player {i}"}
        socks.append(p)
    return socks


async def test_bad_token_rejected():
    for token in ("wrong", ""):
        ws = WebsocketCommunicator(application, f"/ws/host/?token={token}")
        connected, code = await ws.connect(timeout=TIMEOUT)
        assert not connected and code == 4403


async def test_no_token_configured_rejects(settings):
    settings.WORLD_TOKEN = ""
    ws = WebsocketCommunicator(application, "/ws/host/?token=")
    connected, _ = await ws.connect(timeout=TIMEOUT)
    assert not connected


async def test_no_worker_tells_players():
    gs, (d1, _) = await make_world()
    p = await player(gs, d1)
    await expect_closed(p, "starting")


async def test_unknown_server_and_device():
    gs, (d1, _) = await make_world()
    p = WebsocketCommunicator(application, f"/ws/play/{uuid.uuid4()}/?device={d1.id}")
    assert (await p.connect(timeout=TIMEOUT))[0]
    await expect_closed(p, "No server")
    p = WebsocketCommunicator(application, f"/ws/play/not-a-uuid/?device={d1.id}")
    assert (await p.connect(timeout=TIMEOUT))[0]
    await expect_closed(p, "No server")
    p = WebsocketCommunicator(application, f"/ws/play/{gs.id}/?device={uuid.uuid4()}")
    assert (await p.connect(timeout=TIMEOUT))[0]
    await expect_closed(p, "Unknown account")


async def test_archived_server_rejected():
    gs, (d1, _) = await make_world()
    await database_sync_to_async(gs.archive)()
    w = await host()
    p = WebsocketCommunicator(application, f"/ws/play/{gs.id}/?device={d1.id}")
    assert (await p.connect(timeout=TIMEOUT))[0]
    await expect_closed(p, "No server")
    await w.disconnect()


async def test_foreign_origin_rejected():
    gs, (d1, _) = await make_world()
    ws = WebsocketCommunicator(application, f"/ws/play/{gs.id}/?device={d1.id}",
                               headers=[(b"origin", b"https://evil.example")])
    connected, _ = await ws.connect(timeout=TIMEOUT)
    assert not connected


async def test_relay_both_ways_and_membership():
    gs, devices = await make_world()
    w = await host()
    assert await cache.aget(WORKER_KEY)
    p1, p2 = await open_room(w, gs, devices)
    # phone -> worker
    await send(p2, {"m": {"t": "move", "x": 3}})
    assert await recv(w) == {"op": "msg", "room": str(gs.id), "player": 2, "m": {"t": "move", "x": 3}}
    await send(p1, {"not": "a link message"})  # ignored
    await p1.send_to(text_data="garbage")  # ignored
    # worker -> one phone
    await send(w, {"op": "msg", "room": str(gs.id), "player": 1, "m": {"t": "chunk", "d": [1, 2]}})
    assert await recv(p1) == {"m": {"t": "chunk", "d": [1, 2]}}
    await send(w, {"op": "msg", "room": str(gs.id), "player": 2, "m": "hi 2"})
    assert await recv(p2) == {"m": "hi 2"}
    assert await p1.receive_nothing(timeout=0.1)
    # who's online
    assert await cache.aget(online_key(gs.id)) == ["Player 1", "Player 2"]
    # memberships and activity were recorded
    joined = await database_sync_to_async(
        lambda: sorted(Membership.objects.filter(server=gs).values_list("device__name", flat=True)))()
    assert joined == ["Player 1", "Player 2"]
    gs2 = await database_sync_to_async(GameServer.objects.get)(id=gs.id)
    assert gs2.last_active is not None
    # leaving
    await p2.disconnect()
    assert await recv(w) == {"op": "leave", "room": str(gs.id), "player": 2}
    assert await cache.aget(online_key(gs.id)) == ["Player 1"]
    # a newcomer reuses the free number
    d3 = await database_sync_to_async(Device.objects.create)(name="Player 3")
    p3 = await player(gs, d3)
    assert (await recv(w))["player"] == 2
    await p1.disconnect()
    await p3.disconnect()
    await w.disconnect()


async def test_idle_close_and_rejoin():
    gs, devices = await make_world(players=1)
    w = await host()
    (p1,) = await open_room(w, gs, devices)
    await p1.disconnect()
    assert await recv(w) == {"op": "leave", "room": str(gs.id), "player": 1}
    assert await recv(w) == {"op": "close", "room": str(gs.id)}  # IDLE_SECS is 0.2 in tests
    # the next visitor opens it again
    p1 = await player(gs, devices[0])
    assert (await recv(w))["op"] == "open"
    await p1.disconnect()
    await w.disconnect()


async def test_rejoin_before_idle_keeps_world(settings):
    settings.IDLE_SECS = 1
    gs, devices = await make_world(players=1)
    w = await host()
    (p1,) = await open_room(w, gs, devices)
    await p1.disconnect()
    assert (await recv(w))["op"] == "leave"
    p1 = await player(gs, devices[0])
    assert (await recv(w))["op"] == "join"  # no new open: the world is still running
    await asyncio.sleep(1.2)
    assert await w.receive_nothing(timeout=0.1)  # and no close
    await p1.disconnect()
    await w.disconnect()


async def test_leave_before_ready_is_forgotten():
    gs, (d1, d2) = await make_world()
    w = await host()
    p1 = await player(gs, d1)
    assert (await recv(w))["op"] == "open"
    p2 = await player(gs, d2)
    await recv(p2)  # waiting
    await p2.disconnect()
    await asyncio.sleep(0.05)
    await send(w, {"op": "ready", "room": str(gs.id)})
    assert (await recv(w))["player"] == 1
    assert await w.receive_nothing(timeout=0.1)
    await p1.disconnect()
    await w.disconnect()


async def test_kick():
    gs, devices = await make_world()
    w = await host()
    p1, p2 = await open_room(w, gs, devices)
    await send(w, {"op": "kick", "room": str(gs.id), "player": 2, "reason": "Too far away"})
    await expect_closed(p2, "Too far away")
    assert await w.receive_nothing(timeout=0.1)  # no leave for a kicked player
    await p1.disconnect()
    await w.disconnect()


async def test_failed_world():
    gs, (d1, d2) = await make_world()
    w = await host()
    p1 = await player(gs, d1)
    await recv(w)
    p2 = await player(gs, d2)
    await recv(p1)
    await recv(p2)
    await send(w, {"op": "failed", "room": str(gs.id), "reason": "World is broken"})
    await expect_closed(p1, "World is broken")
    await expect_closed(p2, "World is broken")
    await w.disconnect()


async def test_full_server(monkeypatch):
    monkeypatch.setattr("games.cragmoor.MAX_PLAYERS", 2)
    gs, devices = await make_world(players=3)
    w = await host()
    p1, p2 = await open_room(w, gs, devices[:2])
    p3 = await player(gs, devices[2])
    await expect_closed(p3, "full")
    for p in (p1, p2):
        await p.disconnect()
    await w.disconnect()


async def test_archived_by_staff_closes_world():
    gs, devices = await make_world(players=1)
    w = await host()
    (p1,) = await open_room(w, gs, devices)
    await database_sync_to_async(notify_archived)([gs.id])
    assert await recv(w) == {"op": "close", "room": str(gs.id)}
    await expect_closed(p1, "closed")
    await w.disconnect()


async def test_worker_restart_disconnects_players():
    gs, devices = await make_world(players=1)
    w = await host()
    (p1,) = await open_room(w, gs, devices)
    await w.disconnect()
    await expect_closed(p1, "restarted")
    assert await cache.aget(WORKER_KEY) is None


async def test_second_worker_replaces_first():
    gs, devices = await make_world(players=1)
    w1 = await host()
    (p1,) = await open_room(w1, gs, devices)
    w2 = await host()
    out = await w1.receive_output(timeout=TIMEOUT)
    assert out["type"] == "websocket.close"
    await expect_closed(p1, "restarted")
    assert await cache.aget(WORKER_KEY)
    p1 = await player(gs, devices[0])
    assert (await recv(w2))["op"] == "open"
    await p1.disconnect()
    await w2.disconnect()


async def test_world_db():
    gs, devices = await make_world(players=1)
    w = await host()
    room = str(gs.id)

    async def db(rid, **kw):
        await send(w, {"op": "db", "rid": rid, "room": room, **kw})
        reply = await recv(w)
        assert reply["op"] == "dbr" and reply["rid"] == rid
        return reply

    assert (await db(1, act="get", key="w1:0,0"))["value"] is None
    chunk = {"$ta": "Uint8Array", "d": "AAECAw=="}
    assert "error" not in await db(2, act="set", key="w1:0,0", value=chunk)
    await db(3, act="set", key="w1:0,1", value=[1, 2])
    await db(4, act="set", key="meta", value={"seed": 7})
    assert (await db(5, act="get", key="w1:0,0"))["value"] == chunk
    assert (await db(6, act="keys", prefix="w1:"))["value"] == ["w1:0,0", "w1:0,1"]
    assert (await db(7, act="keys"))["value"] == ["meta", "w1:0,0", "w1:0,1"]
    await db(8, act="set", key="w1:0,1", value=[3])
    assert (await db(9, act="get", key="w1:0,1"))["value"] == [3]
    # del hides the key (archived, not deleted)
    await db(10, act="del", key="w1:0,1")
    assert (await db(11, act="get", key="w1:0,1"))["value"] is None
    assert (await db(12, act="keys", prefix="w1:"))["value"] == ["w1:0,0"]
    entry = await database_sync_to_async(WorldEntry.all_objects.get)(server=gs, key="w1:0,1")
    assert entry.archived_at is not None and entry.value == [3]
    # a later set brings it back
    await db(13, act="set", key="w1:0,1", value=[4])
    assert (await db(14, act="keys", prefix="w1:"))["value"] == ["w1:0,0", "w1:0,1"]
    # errors come back as errors
    assert "error" in await db(15, act="explode", key="x")
    await send(w, {"op": "db", "rid": 16, "room": str(uuid.uuid4()), "act": "get", "key": "x"})
    assert "error" in await recv(w)
    await w.disconnect()


async def test_health_reports_worker(async_client):
    r = await async_client.get("/api/health")
    assert r.json()["worker"] is False
    w = await host()
    r = await async_client.get("/api/health")
    assert r.json()["worker"] is True
    await w.disconnect()
    r = await async_client.get("/api/health")
    assert r.json()["worker"] is False


async def test_server_info_lists_online(async_client):
    gs, devices = await make_world()
    w = await host()
    p1, p2 = await open_room(w, gs, devices)
    r = await async_client.get(f"/api/servers/{gs.id}")
    assert r.json()["online"] == ["Player 1", "Player 2"]
    await p1.disconnect()
    await p2.disconnect()
    await w.disconnect()


async def test_allowed_origin_ok():
    gs, (d1, _) = await make_world()
    w = await host()
    p = await player(gs, d1, origin="https://andrewbeers.me")
    assert (await recv(w))["op"] == "open"
    await p.disconnect()
    await w.disconnect()


async def test_membership_updates_last_joined():
    gs, (d1, _) = await make_world()
    old = timezone.now() - timedelta(days=3)
    await database_sync_to_async(Membership.objects.create)(server=gs, device=d1, last_joined=old)
    w = await host()
    p = await player(gs, d1)
    await recv(w)
    m = await database_sync_to_async(Membership.objects.get)(server=gs, device=d1)
    assert m.last_joined > old and m.first_joined
    await p.disconnect()
    await w.disconnect()
