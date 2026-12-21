"""The one realtime socket each signed-in app keeps open (/ws): hello with the device token, then enter a
world or room to be present there, exchange WebRTC signals with other present devices, relay small messages
when a direct link fails, and chat. Nothing sent here is stored. Server pushes (host changes, store changes,
world list changes, kicks) arrive on the same socket. Message reference: docs/online.md ("Socket")."""

import asyncio
import json
import logging
import time
import traceback

from channels.generic.websocket import AsyncWebsocketConsumer
from django.conf import settings
from django.utils import timezone

from diag.events import event, once
from diag.record import join_id
from fold.api import GAME_RE, authenticate, iso
from fold.cors import origin_allowed
from fold.pool import pooled

from . import presence
from .presence import group


class Bucket:
    """Token bucket: `count` messages, refilled over `per` seconds."""

    def __init__(self, limit):
        self.capacity, per = limit
        self.rate = self.capacity / per
        self.tokens, self.at = float(self.capacity), time.monotonic()

    def take(self):
        now = time.monotonic()
        self.tokens = min(self.capacity, self.tokens + (now - self.at) * self.rate)
        self.at = now
        if self.tokens >= 1:
            self.tokens -= 1
            return True
        return False


def header(scope, name):
    for k, v in scope.get("headers", []):
        if k.decode().lower() == name:
            return v.decode()
    return None


def size_of(value):
    return len(json.dumps(value, separators=(",", ":")).encode())


@pooled
def check_enter(world_id, player_id):
    """'ok' if the player may enter the world or room now, else an error code."""
    from .models import Member, World
    from .rooms import close_if_idle

    m = (Member.objects.select_related("world").filter(world_id=world_id, player_id=player_id,
                                                       world__archived_at__isnull=True).first())
    if m is None or close_if_idle(m.world):
        return "not_found"
    w = m.world
    if not w.open_without_owner and w.owner_id != m.player_id and not presence.player_in(w.id, w.owner_id):
        return "owner_away"
    World.objects.filter(pk=w.pk).update(updated_at=timezone.now())
    return "ok"


@pooled
def after_leave(world_id, leaving_player, leaving_device=None):
    """After someone leaves: a host that left keeps its lease only a few seconds more (HOST_GONE_SECS: time
    to come back after a blip), so another member can take over soon. If it was the owner, the world is
    owner-only and none of the owner's devices remain, close it for everyone and drop the host lease. A
    room's idle clock starts now."""
    from . import lease
    from .models import World

    World.objects.filter(id=world_id).update(updated_at=timezone.now())
    if leaving_device is not None:
        lease.host_left(world_id, leaving_device)
    w = World.objects.filter(id=world_id).first()
    if w is None or w.open_without_owner or str(w.owner_id) != leaving_player:
        return
    if presence.player_in(w.id, w.owner_id):
        return
    presence.kick_world(w.id, "owner_away")
    lease.clear(w)


@pooled
def host_now(world_id):
    from . import lease
    from .models import World

    w = World.objects.select_related("host_device__player").filter(id=world_id).first()
    return (lease.host_json(w), w.host_epoch) if w else (None, 0)


@pooled
def befriend_present(world_id, player_id):
    from friends.services import befriend_present as go

    go(world_id, player_id)


@pooled
def tell_friends(player_id):
    from friends.services import tell_friends as go

    go(player_id)


@pooled
def fresh_player(player_id):
    from accounts.models import Player

    return Player.objects.get(pk=player_id)


class Socket(AsyncWebsocketConsumer):
    device = None  # Device once hello succeeded
    world = None  # world/room id (str) this socket is present in
    hello_timer = None
    join = ""  # the join attempt this socket is part of (the app sends it with `enter`)
    device_id = player_id = None
    opened = 0.0

    def note(self, kind, level=logging.INFO, **detail):
        world = detail.pop("world", self.world)
        event(kind, level, player=self.player_id, device=self.device_id, world=world, join=self.join, **detail)

    async def dispatch(self, message):
        try:
            await super().dispatch(message)
        except Exception as e:
            if type(e).__name__ != "StopConsumer":
                # the frames only, never their values: a message being handled could hold chat or a token
                self.note("ws.exception", logging.ERROR, error=type(e).__name__, on=str(message.get("type")),
                          trace="".join(traceback.format_tb(e.__traceback__))[-1400:])
            raise

    async def connect(self):
        self.opened = time.monotonic()
        self.signals = {}  # ICE candidates passed, per device (counted, not logged one by one)
        self.relayed = {}  # relayed messages sent, per device ("all": to everyone)
        origin = header(self.scope, "origin")
        if origin and not origin_allowed(origin):
            self.note("ws.refused", logging.WARNING, reason="origin", close=4403, origin=origin[:80])
            await self.close(code=4403)
            return
        await self.accept()
        self.relay_bucket = Bucket(settings.WS_RELAY_RATE)
        self.signal_bucket = Bucket(settings.WS_SIGNAL_RATE)
        self.chat_bucket = Bucket(settings.WS_CHAT_RATE)
        self.status_bucket = Bucket(settings.WS_STATUS_RATE)
        self.hello_timer = asyncio.create_task(self.hello_timeout())

    async def hello_timeout(self):
        await asyncio.sleep(settings.WS_HELLO_SECS)
        if self.device is None:
            self.note("ws.hello_timeout", logging.WARNING)
            await self.fail("unauthorized", "say hello with your token first", close=4401)

    async def send_json(self, msg):
        await self.send(text_data=json.dumps(msg, separators=(",", ":")))

    async def fail(self, code, message, ref=None, close=None):
        msg = {"t": "error", "code": code, "message": message, **(ref or {})}
        of = str((ref or {}).get("for", ""))[:20]
        if once(("ws", self.channel_name, code, of), 5):
            self.note("ws.error", error=code, on=of)
        await self.send_json(msg)
        if close:
            await self.close(code=close)

    async def receive(self, text_data=None, bytes_data=None):
        if text_data is None or len(text_data) > settings.WS_MAX_BYTES:
            return await self.fail("too_big", "frames are JSON text up to 64 KB")
        try:
            msg = json.loads(text_data)
        except ValueError:
            return await self.fail("bad_request", "frames are JSON")
        if not isinstance(msg, dict) or not isinstance(msg.get("t"), str):
            return await self.fail("bad_request", "frames are objects with a type: {t: ...}")
        t = msg["t"]
        ref = {"for": t, **({"id": msg["id"]} if isinstance(msg.get("id"), str | int) else {})}
        if t == "ping":
            return await self.send_json({"t": "pong", "at": iso(timezone.now()), **ref})
        if t == "hello":
            return await self.hello(msg, ref)
        if self.device is None:
            return await self.fail("unauthorized", "say hello with your token first", ref)
        handler = {"enter": self.enter, "leave": self.on_leave, "signal": self.signal, "relay": self.relay,
                   "chat": self.chat, "status": self.status}.get(t)
        if handler is None:
            return await self.fail("bad_request", f"unknown message type {t}", ref)
        await handler(msg, ref)

    # ------------------------------------------------------------ messages from the app

    async def hello(self, msg, ref):
        if self.device is not None:
            return await self.fail("bad_request", "already said hello", ref)
        token = msg.get("token")
        device = await pooled(authenticate)(token if isinstance(token, str) else None)
        if device is None:
            return await self.fail("unauthorized", "sign in again: this device's token is unknown", ref, close=4401)
        self.device = device
        self.device_id, self.player_id = str(device.id), str(device.player_id)
        if self.hello_timer:
            self.hello_timer.cancel()
        await self.channel_layer.group_add(group("p", self.player_id), self.channel_name)
        await self.channel_layer.group_add(group("d", self.device_id), self.channel_name)
        was_online = presence.is_online(self.player_id)
        presence.online(self.channel_name, self.device_id, self.player_id)
        p = device.player
        self.note("ws.hello")
        await self.send_json({"t": "welcome", "player": {"id": self.player_id, "name": p.name, "color": p.color,
                                                         "icon": p.icon},
                              "device": self.device_id, "ice_servers": settings.ICE_SERVERS,
                              "lease_secs": settings.LEASE_SECS, **ref})
        if not was_online:
            await tell_friends(self.player_id)

    async def enter(self, msg, ref):
        world_id = str(msg.get("world", ""))[:40]
        self.join = join_id(msg.get("join")) or self.join
        status = await check_enter(world_id, self.player_id) if world_id else "not_found"
        if status != "ok":
            self.note("room.refused", world=world_id, reason=status)
        if status == "not_found":
            return await self.fail("not_found", "no such world or room, or you aren't a member", ref)
        if status == "owner_away":
            return await self.fail("owner_away", "the owner has to be here to play this world", ref)
        if self.world and self.world != world_id:
            await self.leave_world()
        p = await fresh_player(self.player_id)  # a rename on another device shows at once
        self.device.player = p
        presence.enter(world_id, {"device": self.device_id, "player": self.player_id, "name": p.name,
                                  "color": p.color, "icon": p.icon, "channel": self.channel_name})
        self.world = world_id
        await self.channel_layer.group_add(group("w", world_id), self.channel_name)
        await befriend_present(world_id, self.player_id)  # before "entered", so friends exist once it arrives
        host, epoch = await host_now(world_id)
        here = presence.here(world_id)
        self.note("room.enter", here=len(here), others=[e["device"][:8] for e in here if e["device"] != self.device_id],
                  host=host["device"] if host else None, epoch=epoch)
        await self.send_json({"t": "entered", "world": world_id, "here": presence.here(world_id), "host": host,
                              "epoch": epoch, **ref})
        await self.broadcast_presence(world_id)
        await tell_friends(self.player_id)

    async def on_leave(self, msg, ref):
        if self.world:
            await self.leave_world()
        await self.send_json({"t": "left", **ref})

    async def signal(self, msg, ref):
        """WebRTC offer/answer/candidate to one present device: {t:'signal', to, data}."""
        if not self.world:
            return await self.fail("not_present", "enter a world first", ref)
        to = str(msg.get("to", ""))
        if not presence.device_in(self.world, to):
            if once(("absent", self.channel_name, to, "signal"), 5):
                self.note("ws.target_absent", logging.WARNING, on="signal", to=to[:36])
            return await self.fail("not_present", "that device isn't here", ref)
        if size_of(msg.get("data")) > settings.WS_SIGNAL_MAX_BYTES:
            return await self.fail("too_big", "signals are at most 16 KB", ref)
        if not self.signal_bucket.take():
            return await self.fail("rate_limited", "too many signals", ref)
        self.note_signal(to, msg.get("data"))
        await self.channel_layer.group_send(group("d", to), {"type": "push", "msg": {
            "t": "signal", "world": self.world, "from": self.device_id, "data": msg.get("data")}})

    async def relay(self, msg, ref):
        """A small message to one present device ({to}) or everyone else present (no `to`)."""
        if not self.world:
            return await self.fail("not_present", "enter a world first", ref)
        size = size_of(msg.get("data"))
        if size > settings.WS_RELAY_MAX_BYTES:
            if once(("big", self.channel_name), 5):
                self.note("ws.relay_refused", logging.WARNING, reason="too_big", bytes=size)
            return await self.fail("too_big", "relayed messages are at most 8 KB", ref)
        if not self.relay_bucket.take():
            if once(("fast", self.channel_name), 5):
                self.note("ws.relay_refused", logging.WARNING, reason="rate_limited")
            return await self.fail("rate_limited", "too many relayed messages", ref)
        out = {"t": "relay", "world": self.world, "from": self.device_id, "data": msg.get("data")}
        to = msg.get("to")
        if to is not None:
            to = str(to)
            if not presence.device_in(self.world, to):
                if once(("absent", self.channel_name, to, "relay"), 5):
                    self.note("ws.target_absent", logging.WARNING, on="relay", to=to[:36])
                return await self.fail("not_present", "that device isn't here", ref)
            self.count_relay(to)
            await self.channel_layer.group_send(group("d", to), {"type": "push", "msg": out})
        else:
            self.count_relay("all")
            await self.channel_layer.group_send(group("w", self.world),
                                                {"type": "push_others", "msg": out, "skip": self.device_id})

    def note_signal(self, to, data):
        """The type of a signal only: never its SDP or candidate."""
        data = data if isinstance(data, dict) else {}
        if "c" in data:
            self.signals[to] = self.signals.get(to, 0) + 1
            if self.signals[to] != 1:
                return
            kind = "first candidate"
        elif "relay" in data:
            kind = "use relay"
        else:
            sdp = data.get("sdp")
            kind = sdp.get("type") if isinstance(sdp, dict) else None
            kind = kind if kind in ("offer", "answer") else "other"
        if once(("signal", self.channel_name, to, kind), 2):
            self.note("ws.signal", type=kind, to=to[:36])

    def count_relay(self, to):
        if to not in self.relayed:
            self.note("ws.relay_start", to=to[:36])
        self.relayed[to] = self.relayed.get(to, 0) + 1

    async def chat(self, msg, ref):
        """A chat line to everyone present (sender included). Passed along, never stored."""
        if not self.world:
            return await self.fail("not_present", "enter a world first", ref)
        text = msg.get("text")
        if isinstance(text, str):
            text = " ".join("".join(ch for ch in text if ch.isprintable()).split())[: settings.WS_CHAT_MAX_CHARS]
        if not text:
            return await self.fail("bad_request", "chat needs text", ref)
        if not self.chat_bucket.take():
            return await self.fail("rate_limited", "slow down a little", ref)
        await self.channel_layer.group_send(group("w", self.world), {"type": "push", "msg": {
            "t": "chat", "world": self.world, "from": self.device_id, "player": self.player_id,
            "name": self.device.player.name, "text": text, "at": iso(timezone.now())}})

    async def status(self, msg, ref):
        """What this app is doing, for friends: {t:'status', game, detail} (both may be null: the home screen)."""
        game, detail = msg.get("game"), msg.get("detail")
        if game is not None and not (isinstance(game, str) and GAME_RE.match(game)):
            return await self.fail("bad_request", "game must be a game id", ref)
        if detail is not None:
            if not isinstance(detail, str):
                return await self.fail("bad_request", "detail must be text", ref)
            detail = " ".join("".join(ch for ch in detail if ch.isprintable()).split())[:40] or None
        if not self.status_bucket.take():
            return await self.fail("rate_limited", "too many status updates", ref)
        presence.set_status(self.channel_name, game, detail)
        await tell_friends(self.player_id)

    # ------------------------------------------------------------ presence

    async def broadcast_presence(self, world_id):
        await self.channel_layer.group_send(group("w", world_id), {"type": "push", "msg": {
            "t": "presence", "world": world_id, "here": presence.here(world_id)}})

    async def leave_world(self):
        world_id, self.world = self.world, None
        if world_id is None:
            return
        self.note("room.leave", world=world_id, candidates=sum(self.signals.values()),
                  relayed=sum(self.relayed.values()))
        self.signals, self.relayed = {}, {}
        await self.channel_layer.group_discard(group("w", world_id), self.channel_name)
        if presence.leave(self.device_id, self.channel_name) is None:
            return
        await self.broadcast_presence(world_id)
        await after_leave(world_id, self.player_id, self.device_id)
        await tell_friends(self.player_id)

    async def disconnect(self, code):
        if self.hello_timer:
            self.hello_timer.cancel()
        self.note("ws.disconnect", close=code, secs=round(time.monotonic() - self.opened),
                  signed_in=self.device is not None)
        if self.device is not None:
            await self.leave_world()
            await self.channel_layer.group_discard(group("p", self.player_id), self.channel_name)
            if presence.offline(self.channel_name):
                await tell_friends(self.player_id)
            await self.channel_layer.group_discard(group("d", self.device_id), self.channel_name)

    # ------------------------------------------------------------ events from the server (channel layer)

    async def push(self, event):
        await self.send_json(event["msg"])

    async def push_others(self, event):
        if event.get("skip") != self.device_id:
            await self.send_json(event["msg"])

    async def kick(self, event):
        if self.world and self.world == event["world"]:
            self.note("room.closed", reason=event["reason"])
            await self.leave_world()
            await self.send_json({"t": "closed", "world": event["world"], "reason": event["reason"]})

    async def signed_out(self, event):
        await self.leave_world()
        await self.send_json({"t": "signed_out"})
        await self.close(code=4401)
