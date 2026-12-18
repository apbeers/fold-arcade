"""The websocket relay between players' phones and the world worker (docs/online.md, "Websockets").

Players connect to /ws/play/<server_id>/?device=<id>; the one world worker connects to /ws/host/?token=...
All relay state (which worlds are open, which player number each phone has) lives in the HostConsumer,
the worker's connection. PlayConsumers talk to it through the channel layer group HOST_GROUP, so this
works with one dyno (in-memory layer) or several (Redis).

Order of things for a room (one game server):
  first player arrives -> worker gets `open`; players get {sys:'waiting'}
  worker answers `ready` -> worker gets the waiting players' `join`s and messages, in order
  later players -> `join` at once; their {m} frames -> `msg`
  last player leaves -> after IDLE_SECS the worker gets `close` (unless someone came back)
"""

import asyncio
import hmac
import json
import logging
import uuid
from urllib.parse import parse_qs

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncWebsocketConsumer
from django.conf import settings
from django.core.cache import cache
from django.utils import timezone

import games
from fold.cors import origin_allowed

from .relay import HOST_GROUP, WORKER_KEY, WORKER_TTL, online_key

log = logging.getLogger("fold.relay")

JOIN_TIMEOUT = 10  # seconds a player waits for the worker's connection to take them
REASON_STARTING = "The server is starting, try again in a minute"
REASON_RESTARTED = "The server restarted, rejoin in a minute"
REASON_ARCHIVED = "This server was closed"


def query_param(scope, name):
    values = parse_qs(scope.get("query_string", b"").decode()).get(name)
    return values[0] if values else None


def as_uuid(value):
    try:
        return uuid.UUID(str(value))
    except (ValueError, TypeError):
        return None


def header(scope, name):
    for k, v in scope.get("headers", []):
        if k.decode().lower() == name:
            return v.decode()
    return None


# ---------------------------------------------------------------- database helpers


@database_sync_to_async
def player_arrives(server_id, device_id):
    """Check ids, record the visit. Returns (server, device) or an error reason."""
    from accounts.models import Device

    from .models import GameServer, Membership

    gs = GameServer.objects.filter(id=server_id).first() if server_id else None
    if gs is None:
        return "No server with that id"
    device = Device.objects.filter(id=device_id).first() if device_id else None
    if device is None:
        return "Unknown account: go online from Settings first"
    now = timezone.now()
    Membership.objects.update_or_create(server=gs, device=device, defaults={"last_joined": now})
    GameServer.objects.filter(id=gs.id).update(last_active=now)
    Device.objects.filter(id=device.id).update(last_seen=now)
    return gs, device


@database_sync_to_async
def touch_server(server_id):
    from .models import GameServer

    GameServer.objects.filter(id=server_id).update(last_active=timezone.now())


@database_sync_to_async
def world_db(room, act, key=None, value=None, prefix=None):
    """The worker's storage requests for one server's world (its k.db)."""
    from .models import GameServer, WorldEntry

    if not GameServer.all_objects.filter(id=room).exists():
        raise LookupError("unknown server")
    if act == "get":
        e = WorldEntry.objects.filter(server_id=room, key=str(key)).first()
        return e.value if e else None
    if act == "set":
        e = WorldEntry.all_objects.filter(server_id=room, key=str(key)).first()
        if e is None:
            WorldEntry.all_objects.create(server_id=room, key=str(key), value=value)
        else:
            e.value, e.archived_at = value, None
            e.save()
        return None
    if act == "del":
        WorldEntry.objects.filter(server_id=room, key=str(key)).update(archived_at=timezone.now())
        return None
    if act == "keys":
        q = WorldEntry.objects.filter(server_id=room)
        if prefix:
            q = q.filter(key__startswith=str(prefix))
        return list(q.order_by("key").values_list("key", flat=True))
    raise ValueError(f"unknown db act: {act}")


# ---------------------------------------------------------------- players


class PlayConsumer(AsyncWebsocketConsumer):
    """One phone connected to one game server."""

    room = None
    joined = False
    timer = None

    async def connect(self):
        origin = header(self.scope, "origin")
        if origin and not origin_allowed(origin):
            await self.close(code=4403)
            return
        await self.accept()
        server_id = as_uuid(self.scope["url_route"]["kwargs"].get("server_id"))
        device_id = as_uuid(query_param(self.scope, "device"))
        result = await player_arrives(server_id, device_id)
        if isinstance(result, str):
            await self.closed(result, 4404)
            return
        gs, device = result
        module = games.get(gs.game)
        if module is None or not getattr(module, "WORLD_HOST", False):
            await self.closed("This game has no online world", 4400)
            return
        if await cache.aget(WORKER_KEY) is None:
            await self.closed(REASON_STARTING, 4503)
            return
        self.room = str(gs.id)
        await self.channel_layer.group_send(
            HOST_GROUP,
            {
                "type": "player.join",
                "room": self.room,
                "reply": self.channel_name,
                "game": gs.game,
                "name": gs.name,
                "settings": gs.settings,
                "max": module.MAX_PLAYERS,
                "device": str(device.id),
                "player_name": device.name,
            },
        )
        self.timer = asyncio.create_task(self.join_timeout())

    async def join_timeout(self):
        await asyncio.sleep(JOIN_TIMEOUT)
        if not self.joined:
            await self.closed(REASON_STARTING, 4503)

    async def closed(self, reason, code=4000):
        await self.send(text_data=json.dumps({"sys": "closed", "reason": reason}))
        await self.close(code=code)

    async def receive(self, text_data=None, bytes_data=None):
        if not self.room or text_data is None:
            return
        try:
            frame = json.loads(text_data)
        except ValueError:
            return
        if isinstance(frame, dict) and "m" in frame:
            await self.channel_layer.group_send(
                HOST_GROUP, {"type": "player.msg", "room": self.room, "reply": self.channel_name, "m": frame["m"]}
            )

    async def disconnect(self, code):
        if self.timer:
            self.timer.cancel()
        if self.room:
            await self.channel_layer.group_send(
                HOST_GROUP, {"type": "player.leave", "room": self.room, "reply": self.channel_name}
            )
            self.room = None

    # messages from the HostConsumer
    async def relay_joined(self, event):
        self.joined = True
        if self.timer:
            self.timer.cancel()

    async def relay_send(self, event):
        await self.send(text_data=json.dumps(event["frame"]))

    async def relay_close(self, event):
        self.room = None  # the host already forgot this player: no `leave`
        await self.closed(event["reason"], event.get("code", 4000))


# ---------------------------------------------------------------- the world worker


class Room:
    def __init__(self, room, game, max_players):
        self.room = room
        self.game = game
        self.max = max_players
        self.ready = False
        self.players = {}  # player number -> {"channel", "device", "name"}
        self.pending = []  # ops for the worker held until `ready`
        self.idle = None  # asyncio task that closes the world after IDLE_SECS empty


class HostConsumer(AsyncWebsocketConsumer):
    """The world worker's connection: it runs every open server's world."""

    refresher = None

    async def connect(self):
        token = query_param(self.scope, "token") or ""
        expected = settings.WORLD_TOKEN or ""
        if not expected or not hmac.compare_digest(token.encode(), expected.encode()):
            await self.close(code=4403)
            return
        self.rooms = {}
        self.by_channel = {}  # player channel -> (room id, player number)
        self.active = True
        await cache.aset(WORKER_KEY, self.channel_name, WORKER_TTL)
        # Only one worker: an older connection (a restarted worker) closes itself.
        await self.channel_layer.group_send(HOST_GROUP, {"type": "host.replaced"})
        await self.channel_layer.group_add(HOST_GROUP, self.channel_name)
        await self.accept()
        self.refresher = asyncio.create_task(self.refresh())
        log.info("world worker connected")

    async def refresh(self):
        while True:
            await asyncio.sleep(30)
            await cache.aset(WORKER_KEY, self.channel_name, WORKER_TTL)

    async def disconnect(self, code):
        if not getattr(self, "active", False):
            return
        self.active = False
        if self.refresher:
            self.refresher.cancel()
        await self.channel_layer.group_discard(HOST_GROUP, self.channel_name)
        if await cache.aget(WORKER_KEY) == self.channel_name:
            await cache.adelete(WORKER_KEY)
        for room in list(self.rooms.values()):
            await self.drop_room(room, REASON_RESTARTED)
        log.info("world worker disconnected")

    async def to_worker(self, op):
        await self.send(text_data=json.dumps(op))

    async def to_player(self, channel, frame):
        await self.channel_layer.send(channel, {"type": "relay.send", "frame": frame})

    async def kick_player(self, channel, reason, code=4000):
        await self.channel_layer.send(channel, {"type": "relay.close", "reason": reason, "code": code})

    async def publish_online(self, room):
        names = [p["name"] for _, p in sorted(room.players.items())]
        await cache.aset(online_key(room.room), names, None)

    async def drop_room(self, room, reason):
        """Forget a room: its players' sockets close with `reason`."""
        self.rooms.pop(room.room, None)
        if room.idle:
            room.idle.cancel()
        for p in room.players.values():
            self.by_channel.pop(p["channel"], None)
            await self.kick_player(p["channel"], reason)
        await cache.adelete(online_key(room.room))

    async def send_or_hold(self, room, op):
        if room.ready:
            await self.to_worker(op)
        else:
            room.pending.append(op)

    # ---- from players (through the channel layer)

    async def player_join(self, event):
        rid = event["room"]
        room = self.rooms.get(rid)
        if room is None:
            room = self.rooms[rid] = Room(rid, event["game"], event["max"])
            await self.to_worker(
                {"op": "open", "room": rid, "game": event["game"], "name": event["name"], "settings": event["settings"]}
            )
        free = next((n for n in range(1, room.max + 1) if n not in room.players), None)
        if free is None:
            await self.kick_player(event["reply"], f"This server is full ({room.max} players)", 4429)
            return
        if room.idle:
            room.idle.cancel()
            room.idle = None
        room.players[free] = {"channel": event["reply"], "device": event["device"], "name": event["player_name"]}
        self.by_channel[event["reply"]] = (rid, free)
        await self.channel_layer.send(event["reply"], {"type": "relay.joined", "player": free})
        if not room.ready:
            await self.to_player(event["reply"], {"sys": "waiting"})
        await self.send_or_hold(
            room, {"op": "join", "room": rid, "player": free, "device": event["device"], "name": event["player_name"]}
        )
        await self.publish_online(room)

    async def player_msg(self, event):
        found = self.by_channel.get(event["reply"])
        room = found and self.rooms.get(found[0])
        if room:
            await self.send_or_hold(room, {"op": "msg", "room": room.room, "player": found[1], "m": event["m"]})

    async def player_leave(self, event):
        found = self.by_channel.pop(event["reply"], None)
        room = found and self.rooms.get(found[0])
        if not room:
            return
        player = found[1]
        room.players.pop(player, None)
        if room.ready:
            await self.to_worker({"op": "leave", "room": room.room, "player": player})
        else:  # the worker never heard of them
            room.pending = [op for op in room.pending if op.get("player") != player]
        await self.publish_online(room)
        if not room.players:
            room.idle = asyncio.create_task(self.close_when_idle(room))

    async def close_when_idle(self, room):
        await asyncio.sleep(settings.IDLE_SECS)
        if self.rooms.get(room.room) is room and not room.players:
            self.rooms.pop(room.room, None)
            await cache.adelete(online_key(room.room))
            await self.to_worker({"op": "close", "room": room.room})
            await touch_server(room.room)

    # ---- from the admin / API

    async def server_archived(self, event):
        room = self.rooms.get(event["room"])
        if room:
            await self.to_worker({"op": "close", "room": room.room})
            await self.drop_room(room, REASON_ARCHIVED)

    async def host_replaced(self, event):
        await self.close(code=4409)
        await self.disconnect(4409)

    # ---- from the worker

    async def receive(self, text_data=None, bytes_data=None):
        if text_data is None:
            return
        try:
            op = json.loads(text_data)
        except ValueError:
            return
        if not isinstance(op, dict):
            return
        kind = op.get("op")
        if kind == "db":
            await self.answer_db(op)
            return
        room = self.rooms.get(str(op.get("room")))
        if room is None:
            return
        if kind == "ready":
            room.ready = True
            pending, room.pending = room.pending, []
            for held in pending:
                await self.to_worker(held)
        elif kind == "msg":
            p = room.players.get(op.get("player"))
            if p:
                await self.to_player(p["channel"], {"m": op.get("m")})
        elif kind == "kick":
            p = room.players.pop(op.get("player"), None)
            if p:
                self.by_channel.pop(p["channel"], None)
                await self.kick_player(p["channel"], op.get("reason") or "Disconnected by the server")
                await self.publish_online(room)
                if not room.players and not room.idle:
                    room.idle = asyncio.create_task(self.close_when_idle(room))
        elif kind == "failed":
            await self.drop_room(room, op.get("reason") or "The world couldn't open")

    async def answer_db(self, op):
        rid = op.get("rid")
        try:
            value = await world_db(
                str(op.get("room")), op.get("act"), key=op.get("key"), value=op.get("value"), prefix=op.get("prefix")
            )
            await self.to_worker({"op": "dbr", "rid": rid, "value": value})
        except Exception as e:  # noqa: BLE001 - the worker gets the reason
            log.warning("world db %s failed: %s", op.get("act"), e)
            await self.to_worker({"op": "dbr", "rid": rid, "error": str(e)})
