"""Three players end to end, the way the apps will use the server: sign in, link a second device, make a
persistent world (Cragmoor-style) and a short-lived room (Kart-style race), invite, join,
presence, host lease claim/renew/lapse/hand-over, relay, chat (passed along, never
stored), cloud saves pushed and pulled incrementally with archiving, owner-away and removal."""

import asyncio
import json
from datetime import timedelta

import pytest
from channels.db import database_sync_to_async
from channels.testing import WebsocketCommunicator
from django.apps import apps
from django.utils import timezone

from fold.asgi import application
from saves.models import PieceRevision
from tests.conftest import AApp
from worlds.models import World

pytestmark = pytest.mark.django_db(transaction=True)
WAIT = 3


class Sock:
    """One app's socket: keeps every frame so a test can wait for the one it expects."""

    def __init__(self, app):
        self.app, self.inbox = app, []
        self.ws = WebsocketCommunicator(application, "/ws", headers=[(b"origin", b"https://andrewbeers.me")])

    async def open(self):
        connected, _ = await self.ws.connect(timeout=WAIT)
        assert connected
        await self.send(t="hello", token=self.app.token)
        return await self.expect("welcome")

    async def send(self, **msg):
        await self.ws.send_to(text_data=json.dumps(msg))

    async def expect(self, t, **match):
        def ok(m):
            return m["t"] == t and all(m.get(k) == v for k, v in match.items())

        for i, m in enumerate(self.inbox):
            if ok(m):
                return self.inbox.pop(i)
        deadline = asyncio.get_running_loop().time() + WAIT
        while True:
            left = deadline - asyncio.get_running_loop().time()
            assert left > 0, f"no {t} {match}; got {self.inbox}"
            m = json.loads(await self.ws.receive_from(timeout=left))
            if ok(m):
                return m
            self.inbox.append(m)

    async def nothing(self, t, secs=0.2, **match):
        """No frame of type t arrives (others are kept)."""
        while not await self.ws.receive_nothing(timeout=secs):
            self.inbox.append(json.loads(await self.ws.receive_from(timeout=WAIT)))
        assert not [m for m in self.inbox if m["t"] == t and all(m.get(k) == v for k, v in match.items())], self.inbox

    async def close(self):
        await self.ws.disconnect()


def here_names(msg):
    return sorted(e["name"] for e in msg["here"])


@database_sync_to_async
def nothing_stored_contains(text):
    for model in apps.get_models():
        for row in model._default_manager.all().values():
            assert text not in json.dumps(row, default=str), (model, row)


async def claim(app, wid):
    return await app.post(f"/api/worlds/{wid}/host/claim")


async def test_three_players_world_and_race(settings):
    settings.LEASE_SECS = 1
    # ------------------------------------------------------------ players and devices
    ann = await AApp.new_player("Ann")
    bob = await AApp.new_player("Bob", ip="10.0.0.2")
    cat = await AApp.new_player("Cat", ip="10.0.0.3")
    status, body = await AApp().post("/api/signin", {"code": ann.code, "label": "Ann's PC"})
    assert status == 200
    ann_pc = AApp().adopt(body)
    assert ann_pc.player == ann.player and ann_pc.device != ann.device

    # ------------------------------------------------------------ a world, invites, joining
    status, body = await ann.post("/api/worlds", {"game": "cragmoor", "name": "Riverside"})
    wid = body["world"]["id"]
    always = (await ann.get(f"/api/worlds/{wid}/invite"))[1]["invite"]["code"]
    assert (await bob.post("/api/join", {"code": always}))[0] == 200
    assert (await cat.post("/api/join", {"code": always}))[0] == 200
    late = await AApp.new_player(ip="10.0.0.9")
    assert (await bob.get(f"/api/worlds/{wid}/invite"))[1]["invite"]["code"] == always  # (anyone in it can invite)

    # ------------------------------------------------------------ sockets and presence
    s_ann, s_pc, s_bob, s_cat = Sock(ann), Sock(ann_pc), Sock(bob), Sock(cat)
    welcome = await s_ann.open()
    assert welcome["player"]["name"] == "Ann" and welcome["lease_secs"]
    for s in (s_pc, s_bob, s_cat):
        await s.open()
    await s_ann.send(t="enter", world=wid, id=1)
    entered = await s_ann.expect("entered", id=1)
    assert here_names(entered) == ["Ann"] and entered["host"] is None
    await s_bob.send(t="enter", world=wid)
    await s_bob.expect("entered")
    assert here_names(await s_ann.expect("presence", world=wid)) == ["Ann"]
    assert here_names(await s_ann.expect("presence", world=wid)) == ["Ann", "Bob"]
    await s_cat.send(t="enter", world=wid)
    await s_cat.expect("entered")
    assert here_names((await bob.get(f"/api/worlds/{wid}"))[1]["world"]) == ["Ann", "Bob", "Cat"]

    # ------------------------------------------------------------ host lease: claim, renew
    status, lease = await claim(ann, wid)
    assert status == 200 and lease["host"]["device"] == ann.device and lease["epoch"] == 1
    for s in (s_bob, s_cat):
        assert (await s.expect("host", world=wid))["host"]["player"] == ann.player
    status, taken = await claim(bob, wid)
    assert status == 409 and taken["error"] == "host_taken" and taken["retry_after"] <= 1
    assert (await ann.post(f"/api/worlds/{wid}/host/renew", {"epoch": 1}))[0] == 200
    assert (await bob.post(f"/api/worlds/{wid}/host/renew", {"epoch": 1}))[1]["error"] == "not_host"
    assert (await ann_pc.post(f"/api/worlds/{wid}/host/claim"))[1]["error"] == "not_present"

    # ------------------------------------------------------------ a relayed message to someone who isn't here
    await s_cat.send(t="relay", to=ann_pc.device, data={})
    assert (await s_cat.expect("error", **{"for": "relay"}))["code"] == "not_present"

    # ------------------------------------------------------------ relay: to one device, never to everyone
    await s_cat.send(t="relay", data={"move": [1, 2]})
    assert (await s_cat.expect("error", **{"for": "relay"}))["code"] == "not_present"
    await s_bob.send(t="relay", to=ann.device, data="just-ann")
    assert (await s_ann.expect("relay"))["data"] == "just-ann"
    await s_cat.nothing("relay")
    await s_bob.send(t="relay", data="x" * 9000)
    assert (await s_bob.expect("error"))["code"] == "too_big"

    # ------------------------------------------------------------ chat: everyone present, never stored
    await s_bob.send(t="chat", text="  hello   friends  ")
    for s in (s_ann, s_bob, s_cat):
        line = await s.expect("chat")
        assert line["text"] == "hello friends" and line["name"] == "Bob"
    await s_pc.nothing("chat")
    await nothing_stored_contains("hello friends")

    # ------------------------------------------------------------ cloud saves: the world's pieces
    status, pushed = await ann.post(f"/api/worlds/{wid}/saves", {"pieces": [
        {"key": "meta", "data": {"seed": 42}}, {"key": "chunk:0:0", "data": "AAA"}]})
    assert status == 200 and pushed["seq"] == 2
    for s in (s_bob, s_cat, s_pc):
        assert (await s.expect("changed", world=wid))["seq"] == 2
    pulled = (await bob.get(f"/api/worlds/{wid}/saves?since=0"))[1]
    assert {p["key"] for p in pulled["pieces"]} == {"meta", "chunk:0:0"}
    await ann.post(f"/api/worlds/{wid}/saves", {"pieces": [{"key": "chunk:0:0", "data": "BBB"}]})
    pulled = (await bob.get(f"/api/worlds/{wid}/saves?since={pulled['until']}"))[1]
    assert [(p["key"], p["data"]) for p in pulled["pieces"]] == [("chunk:0:0", "BBB")]
    assert await database_sync_to_async(PieceRevision.objects.filter(data='"AAA"').count)() == 1

    # ------------------------------------------------------------ cloud saves: one player's two devices
    await ann.post("/api/me/saves/platform", {"pieces": [{"key": "settings", "data": {"sound": False}}]})
    nudge = await s_pc.expect("changed", game="platform")
    assert nudge["by"] == ann.device
    pc_pull = (await ann_pc.get("/api/me/saves/platform?since=0"))[1]
    assert pc_pull["pieces"][0]["data"] == {"sound": False}
    await ann_pc.post("/api/me/saves/platform", {"pieces": [{"key": "settings", "data": {"sound": True},
                                                            "base": pc_pull["pieces"][0]["rev"]}]})
    await s_ann.expect("changed", game="platform")
    phone_pull = (await ann.get(f"/api/me/saves/platform?since={pc_pull['until']}"))[1]
    assert [p["data"] for p in phone_pull["pieces"]] == [{"sound": True}]
    await s_bob.nothing("changed", game="platform")  # Bob doesn't hear about Ann's own saves

    # ------------------------------------------------------------ the host's phone drops: lapse, one new host
    await asyncio.sleep(1.1)  # Ann stops renewing
    results = await asyncio.gather(claim(bob, wid), claim(cat, wid))
    winners = [r for r in results if r[0] == 200]
    assert len(winners) == 1 and winners[0][1]["epoch"] == 2
    new_host = winners[0][1]["host"]["device"]
    host_app, other = (bob, cat) if new_host == bob.device else (cat, bob)
    assert (await ann.post(f"/api/worlds/{wid}/host/renew", {"epoch": 1}))[1]["error"] == "not_host"
    assert (await s_ann.expect("host", epoch=2))["host"]["device"] == new_host
    # graceful hand-over when the host leaves
    status, handed = await host_app.post(f"/api/worlds/{wid}/host/release", {"epoch": 2, "to": other.device})
    assert status == 200 and handed["host"]["device"] == other.device and handed["epoch"] == 3
    assert (await s_ann.expect("host", epoch=3))["host"]["device"] == other.device
    status, freed = await other.post(f"/api/worlds/{wid}/host/release", {"epoch": 3})
    assert status == 200 and freed["host"] is None
    assert (await claim(ann, wid))[1]["epoch"] == 4

    # ------------------------------------------------------------ "friends can play without me" off
    assert (await ann.patch(f"/api/worlds/{wid}", {"open_without_owner": False}))[0] == 200
    settings.OWNER_GONE_SECS = 0.5
    await s_ann.close()  # the owner's connection blinks: the world waits
    s_ann = Sock(ann)
    await s_ann.open()
    await s_ann.send(t="enter", world=wid)
    await s_ann.expect("entered")
    await s_bob.nothing("closed", secs=0.7)
    await s_ann.close()  # the owner is gone: the world closes for everyone
    for s in (s_bob, s_cat):
        assert (await s.expect("closed", world=wid))["reason"] == "owner_away"
    await s_bob.send(t="enter", world=wid)
    assert (await s_bob.expect("error", **{"for": "enter"}))["code"] == "owner_away"
    s_ann = Sock(ann)
    await s_ann.open()
    await s_ann.send(t="enter", world=wid)
    await s_ann.expect("entered")
    await s_bob.send(t="enter", world=wid)
    await s_bob.expect("entered")
    # the owner removes Cat; Cat's list empties on every device
    await s_cat.send(t="enter", world=wid)
    await s_cat.expect("entered")
    assert (await ann.delete(f"/api/worlds/{wid}/members/{cat.player}"))[0] == 200
    assert (await s_cat.expect("closed", world=wid))["reason"] == "removed"
    assert (await cat.get("/api/worlds"))[1]["worlds"] == []

    # ------------------------------------------------------------ a Kart-style race: a room, no saves
    assert (await cat.post("/api/join", {"code": always}))[1]["error"] == "code_invalid"  # the old code
    status, body = await bob.post("/api/worlds", {"game": "karts", "name": "Bob's race", "persistent": False,
                                                  "max_members": 4})
    rid = body["world"]["id"]
    race_code = (await bob.get(f"/api/worlds/{rid}/invite"))[1]["invite"]["code"]
    peek = (await cat.post("/api/invites/peek", {"code": race_code}))[1]
    assert peek["world"]["persistent"] is False and peek["world"]["game"] == "karts"
    for racer in (ann, cat):
        assert (await racer.post("/api/join", {"code": race_code}))[0] == 200
    for s in (s_bob, s_ann, s_cat):  # entering the race leaves the world
        await s.send(t="enter", world=rid)
        await s.expect("entered", world=rid)
    assert (await bob.get(f"/api/worlds/{wid}"))[1]["world"]["here"] == []
    assert (await claim(bob, rid))[0] == 200
    await s_cat.send(t="relay", to=bob.device, data={"steer": -1})
    assert (await s_bob.expect("relay", world=rid))["data"] == {"steer": -1}
    await s_ann.send(t="chat", text="gg")
    assert (await s_cat.expect("chat", world=rid))["text"] == "gg"
    assert (await bob.post(f"/api/worlds/{rid}/saves", {"pieces": [{"key": "x", "data": 1}]}))[1]["error"] == \
        "not_persistent"
    # everyone leaves; once the room has been empty long enough it's gone, its code too
    for s in (s_bob, s_ann, s_cat, s_pc):
        await s.close()
    await database_sync_to_async(
        World.objects.filter(id=rid).update)(updated_at=timezone.now() - timedelta(seconds=121))
    assert (await late.post("/api/join", {"code": race_code}))[1]["error"] == "code_invalid"
    assert [w["id"] for w in (await bob.get("/api/worlds"))[1]["worlds"]] == [wid]
    await nothing_stored_contains("gg\"")


async def test_socket_needs_hello_and_known_origin(settings):
    settings.WS_HELLO_SECS = 0.2
    bad = WebsocketCommunicator(application, "/ws", headers=[(b"origin", b"https://evil.example")])
    connected, code = await bad.connect(timeout=WAIT)
    assert not connected and code == 4403
    ws = WebsocketCommunicator(application, "/ws")
    assert (await ws.connect(timeout=WAIT))[0]
    await ws.send_to(text_data=json.dumps({"t": "enter", "world": "x"}))
    assert json.loads(await ws.receive_from(timeout=WAIT))["code"] == "unauthorized"
    assert json.loads(await ws.receive_from(timeout=WAIT))["code"] == "unauthorized"  # hello timeout
    assert (await ws.receive_output(timeout=WAIT))["type"] == "websocket.close"
    ws2 = WebsocketCommunicator(application, "/ws")
    await ws2.connect(timeout=WAIT)
    await ws2.send_to(text_data=json.dumps({"t": "hello", "token": "wrong"}))
    assert json.loads(await ws2.receive_from(timeout=WAIT))["code"] == "unauthorized"


async def test_host_that_leaves_keeps_the_lease_only_briefly(settings):
    """A host whose socket closes (the phone dropped off) keeps its lease HOST_GONE_SECS, not LEASE_SECS: a
    member takes over soon; a host back within that time keeps hosting."""
    settings.LEASE_SECS, settings.HOST_GONE_SECS = 30, 1
    ann = await AApp.new_player("Ann")
    bob = await AApp.new_player("Bob", ip="10.0.0.2")
    wid = (await ann.post("/api/worlds", {"game": "karts", "name": "Race", "persistent": False}))[1]["world"]["id"]
    code = (await ann.get(f"/api/worlds/{wid}/invite"))[1]["invite"]["code"]
    assert (await bob.post("/api/join", {"code": code}))[0] == 200
    s_ann, s_bob = Sock(ann), Sock(bob)
    for s in (s_ann, s_bob):
        await s.open()
        await s.send(t="enter", world=wid)
        await s.expect("entered")
    assert (await claim(ann, wid))[0] == 200
    # a blip: Ann leaves and comes back at once, and still hosts
    await s_ann.send(t="leave")
    await s_ann.expect("left")
    await s_ann.send(t="enter", world=wid)
    await s_ann.expect("entered")
    assert (await ann.post(f"/api/worlds/{wid}/host/renew", {"epoch": 1}))[0] == 200
    status, taken = await claim(bob, wid)
    assert status == 409 and taken["retry_after"] > 20
    # gone for good: Bob can claim within about a second, not thirty
    await s_ann.close()
    status, taken = await claim(bob, wid)
    assert status == 409 and taken["retry_after"] <= 1
    await asyncio.sleep(taken["retry_after"] + 0.05)
    status, won = await claim(bob, wid)
    assert status == 200 and won["host"]["device"] == bob.device and won["epoch"] == 2
    await s_bob.close()


async def test_a_phone_that_drops_as_something_is_sent_to_it_is_gone():
    """Its connection went, and the server only finds out by sending to it (the web server raises OSError then,
    before it says the socket closed): the phone is out of the world all the same, not there for ever."""
    ann = await AApp.new_player("Ann")
    bob = await AApp.new_player("Bob", ip="10.0.0.2")
    wid = (await ann.post("/api/worlds", {"game": "karts", "name": "Race", "persistent": False}))[1]["world"]["id"]
    code = (await ann.get(f"/api/worlds/{wid}/invite"))[1]["invite"]["code"]
    assert (await bob.post("/api/join", {"code": code}))[0] == 200
    dead = []

    async def drops(scope, receive, send):
        async def out(m):
            if dead:
                raise OSError("client disconnected")
            await send(m)

        await application(scope, receive, out)

    s_ann, s_bob = Sock(ann), Sock(bob)
    s_ann.ws = WebsocketCommunicator(drops, "/ws", headers=[(b"origin", b"https://andrewbeers.me")])
    for s in (s_ann, s_bob):
        await s.open()
        await s.send(t="enter", world=wid)
        await s.expect("entered")
    assert here_names(await s_bob.expect("presence")) == ["Ann", "Bob"]
    dead.append(True)
    await s_bob.send(t="chat", text="anyone there?")  # (to everyone here, the dropped phone too)
    await s_bob.expect("chat")
    await asyncio.sleep(0.05)
    await s_ann.ws.send_input({"type": "websocket.disconnect", "code": 1006})
    assert here_names(await s_bob.expect("presence")) == ["Bob"]
    await s_bob.close()
