"""Who is in which world right now, and pushing events to sockets. In memory: the server runs as one process
on one dyno (docs/online.md, "Realtime"), so a dict behind a lock is the whole presence system; it empties
on restart and the apps simply enter again when their socket reconnects.

Socket groups (channel layer): p_<player> every socket of a player, d_<device> one device's sockets,
w_<world> the sockets present in a world. Event types handled by sockets.consumers.Socket."""

import threading
import time

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer

_lock = threading.Lock()
started = time.monotonic()  # until ROOM_IDLE_SECS after this, an empty world may only look empty: phones are coming back
_worlds = {}  # world id -> {device id -> entry}
_where = {}  # device id -> world id
_sockets = {}  # channel -> {"device", "player", "game", "detail", "at"}: who is online and doing what

# An entry: {"device", "player", "name", "color", "icon", "channel"} (ids as strings)


def reset():
    with _lock:
        _worlds.clear()
        _where.clear()
        _sockets.clear()


def enter(world_id, entry):
    """Put a device in a world (leaving any other). Returns the world it left, or None."""
    world_id, device = str(world_id), entry["device"]
    with _lock:
        left = _where.get(device)
        if left and left != world_id:
            _worlds.get(left, {}).pop(device, None)
            if not _worlds.get(left):
                _worlds.pop(left, None)
        else:
            left = None
        _worlds.setdefault(world_id, {})[device] = dict(entry)
        _where[device] = world_id
    return left


def leave(device_id, channel=None):
    """Take a device out of its world (only if `channel` still owns the entry). Returns the world id or None."""
    device_id = str(device_id)
    with _lock:
        world_id = _where.get(device_id)
        if world_id is None:
            return None
        entry = _worlds.get(world_id, {}).get(device_id)
        if channel is not None and entry and entry["channel"] != channel:
            return None
        _where.pop(device_id, None)
        _worlds.get(world_id, {}).pop(device_id, None)
        if not _worlds.get(world_id):
            _worlds.pop(world_id, None)
        return world_id


def here(world_id):
    """Public view of who is present: [{device, player, name, color, icon}] in arrival order."""
    with _lock:
        entries = list(_worlds.get(str(world_id), {}).values())
    return [{k: e[k] for k in ("device", "player", "name", "color", "icon")} for e in entries]


def world_of(device_id):
    with _lock:
        return _where.get(str(device_id))


def device_in(world_id, device_id):
    with _lock:
        return str(device_id) in _worlds.get(str(world_id), {})


def player_in(world_id, player_id):
    player_id = str(player_id)
    with _lock:
        return any(e["player"] == player_id for e in _worlds.get(str(world_id), {}).values())


def update_player(player_id, **fields):
    """A renamed or recoloured player: refresh their entries."""
    player_id = str(player_id)
    with _lock:
        for entries in _worlds.values():
            for e in entries.values():
                if e["player"] == player_id:
                    e.update(fields)


# ---------------------------------------------------------------- online, and what each player is doing
# Every signed-in socket is "online". An app says what it's doing ({t:"status", game, detail}): the game open
# (none on the arcade's home screen) and a place in it (a world or map's name). Friends see the newest.


def online(channel, device_id, player_id):
    with _lock:
        _sockets[channel] = {"device": str(device_id), "player": str(player_id), "game": None, "detail": None,
                             "at": _tick()}


def offline(channel):
    """A socket closed. Returns its player id if that player has no other socket left, else None."""
    with _lock:
        e = _sockets.pop(channel, None)
        if e is None:
            return None
        return None if any(x["player"] == e["player"] for x in _sockets.values()) else e["player"]


def set_status(channel, game, detail):
    with _lock:
        e = _sockets.get(channel)
        if e is not None:
            e.update(game=game, detail=detail, at=_tick())


def is_online(player_id):
    player_id = str(player_id)
    with _lock:
        return any(e["player"] == player_id for e in _sockets.values())


def status_of(player_id):
    """None when offline, else {"game", "detail", "world"} of the player's most recently active socket
    (world: the world or room id that device is present in, if any)."""
    player_id = str(player_id)
    with _lock:
        mine = [e for e in _sockets.values() if e["player"] == player_id]
        if not mine:
            return None
        e = max(mine, key=lambda x: (x["game"] is not None or x["device"] in _where, x["at"]))
        return {"game": e["game"], "detail": e["detail"], "world": _where.get(e["device"])}


_count = [0]


def _tick():
    _count[0] += 1
    return _count[0]


# ---------------------------------------------------------------- pushing events (from sync code)


def group(kind, ident):
    return f"{kind}_{str(ident).replace('-', '')}"


def send(group_name, event):
    """Send an event to a socket group from synchronous code (views, admin)."""
    layer = get_channel_layer()
    if layer is not None:
        async_to_sync(layer.group_send)(group_name, event)


def to_player(player_id, msg):
    """A message frame to every socket of a player."""
    send(group("p", player_id), {"type": "push", "msg": msg})


def to_world(world_id, msg):
    send(group("w", world_id), {"type": "push", "msg": msg})


def kick_device(device_id, world_id, reason):
    send(group("d", device_id), {"type": "kick", "world": str(world_id), "reason": reason})


def kick_player(player_id, world_id, reason):
    send(group("p", player_id), {"type": "kick", "world": str(world_id), "reason": reason})


def kick_world(world_id, reason, keep_player=None):
    """Close a world for everyone present (but the devices of keep_player)."""
    for e in here(world_id):
        if e["player"] != str(keep_player):
            kick_device(e["device"], world_id, reason)


def sign_out(device_id):
    send(group("d", device_id), {"type": "signed_out"})
