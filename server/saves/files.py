"""Saves as a file, both ways, for the admin: the app's own backup format (kit/backup.js), so Settings, Restore on a
phone opens what Django exports, and Django takes a phone's backup.

  {kind, version: 2, at, small: [[name, value]], big: [[name, value]], archived: [[cursor, what's known of it]]}
  name: "<game>/<store>/<key>"; a shared world is the store "world.<its id>"; archived worlds are in `archived`.

A file never holds a token or a code: those aren't in the saves, and what is a phone's own ("device") is left out.
Putting one back only adds versions, after a restore point (points.py): a world becomes what the file holds, by the
same way as going back a day; a player's own saves are written over or added, and nothing of theirs is taken away."""

import json
import re
import tempfile
from urllib.parse import quote, unquote

from django.conf import settings
from django.db import transaction
from django.db.models import Sum
from django.utils import timezone

from fold.api import iso

from . import points
from .models import Store

KIND = "fold-arcade-backup"
SMALL = {"settings", "store", "scores", "stats"}
SPACE_RE = re.compile(r"[a-z0-9][a-z0-9-]{0,39}")  # (as kit/vault.js names them; `device` and `keep` are a phone's own)
STORE_RE = re.compile(r"settings|store|scores|stats|save|db|archive\.[a-z0-9]{1,24}|world\.[A-Za-z0-9_-]{1,64}")
PLAIN_KEY = re.compile(r"[\x21-\x7e]{1,200}")


class BadFile(Exception):
    """Why a file can't be put back, for the person who chose it."""


def world_uuid(game, world_id):
    """The id online of a world a phone has under an older id of its own (kit/vault.js: worldUUID)."""
    if re.fullmatch(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}", world_id, re.IGNORECASE):
        return world_id.lower()

    def part(seed):
        a = 0x811C9DC5 ^ seed
        for ch in f"{game}/{world_id}":
            a = ((a ^ ord(ch)) * 0x01000193) & 0xFFFFFFFF
        a ^= a >> 13
        a = (a * 0x5BD1E995) & 0xFFFFFFFF
        return f"{a ^ (a >> 15):08x}"

    x = part(1) + part(2) + part(3) + part(4)
    return f"{x[:8]}-{x[8:12]}-5{x[13:16]}-{'89ab'[int(x[16], 16) & 3]}{x[17:20]}-{x[20:32]}"


def _key_of(piece_key):  # (kit/vault-cloud.js: fromPieceKey, pieceKey)
    return unquote(piece_key[1:]) if piece_key.startswith("~") else piece_key


def _piece_key(key):
    if PLAIN_KEY.fullmatch(key) and not key.startswith("~"):
        return key
    return "~" + quote(key, safe="-_.!~*'()")


def export(stores=(), worlds=(), player=None):
    """A temporary file (read from its start) with these stores of a player and these worlds."""
    out = tempfile.SpooledTemporaryFile(max_size=4 * 1024 * 1024)  # noqa: SIM115 (whoever sends it closes it)

    def rows(small):
        for store in [*stores, *(w.store for w in worlds if hasattr(w, "store"))]:
            world = f"world.{store.world_id}/" if store.world_id else ""
            for key, data in store.pieces.filter(deleted=False).order_by("key").values_list("key", "data").iterator(chunk_size=50):
                name = world + _key_of(key)
                kind = name.split("/", 1)[0]
                if (kind in SMALL) is not small or not STORE_RE.fullmatch(kind):
                    continue
                d = json.loads(data)
                yield [f"{store.game}/{name}", d["v"] if isinstance(d, dict) and "v" in d and "at" in d else d]

    def put(part):
        out.write(json.dumps(part, separators=(",", ":"), ensure_ascii=False).encode())

    def put_list(items):
        out.write(b"[")
        for i, x in enumerate(items):
            out.write(b"," if i else b"")
            put(x)
        out.write(b"]")

    out.write(f'{{"kind":"{KIND}","version":2,"at":"{iso(timezone.now())}","small":'.encode())
    put_list(rows(True))
    out.write(b',"big":')
    put_list(rows(False))
    out.write(b',"archived":')
    put_list(filter(None, (_archived(w, player) for w in worlds)))
    out.write(b"}")
    out.seek(0)
    return out


def _archived(w, player):
    """What a phone remembers of a world out of use: deleted, or left by this player."""
    left = player and w.members.filter(player=player, archived_at__isnull=False).values_list("archived_at", flat=True).first()
    when = w.archived_at or left
    if not when:
        return None
    owner = w.owner
    return [f"w:{w.game}/world.{w.id}", {
        "uuid": str(w.id), "name": w.name, "role": "owner" if player is None or owner == player else "member",
        "owner": {"id": str(owner.id), "name": owner.name, "color": owner.color, "icon": owner.icon},
        **({"gone": True} if w.archived_at else {}), "archived": int(when.timestamp() * 1000)}]


def read(upload):
    """{game or (game, world id): {piece key: value}} of a backup file."""
    if upload.size > settings.IMPORT_MAX_BYTES:
        raise BadFile(f"That file is too big: at most {settings.IMPORT_MAX_BYTES // 1024 // 1024} MB.")

    def no(_):
        raise ValueError("not JSON")

    try:
        d = json.loads(upload.read().decode(), parse_constant=no)
    except (ValueError, RecursionError):
        d = None
    if not isinstance(d, dict) or d.get("kind") != KIND:
        raise BadFile("That isn't a Fold Arcade backup.")
    if d.get("version") != 2 or not isinstance(d.get("small"), list) or not isinstance(d.get("big"), list):
        raise BadFile("That backup is from an older version of the arcade and can't be put back.")
    out = {}
    for item in [*d["small"], *d["big"]]:
        name = item[0] if isinstance(item, list) and len(item) >= 2 else None
        game, store, key = (name.split("/", 2) + ["", ""])[:3] if isinstance(name, str) else ("", "", "")
        if not SPACE_RE.fullmatch(game) or not key:
            raise BadFile("Something in that file isn't a save. Nothing was changed.")
        if not STORE_RE.fullmatch(store):
            continue  # (a phone's own things)
        if store.startswith("world."):
            out.setdefault((game, world_uuid(game, store[6:])), {})[_checked(key)] = item[1]
        else:
            out.setdefault(game, {})[_checked(f"{store}/{key}")] = item[1]
    return out


def _checked(key):
    try:
        key = _piece_key(key)
    except UnicodeEncodeError:
        key = ""
    if not PLAIN_KEY.fullmatch(key):
        raise BadFile("Something in that file isn't a save. Nothing was changed.")
    return key


def _texts(items, ms):
    out = {}
    for key, v in items.items():
        try:
            text = points.stamped(json.dumps({"v": v, "at": 0}, separators=(",", ":"), ensure_ascii=False), ms)
            size = len(text.encode())
        except UnicodeEncodeError:
            raise BadFile("Something in that file isn't a save. Nothing was changed.") from None
        if size > settings.PIECE_MAX_BYTES:
            raise BadFile("Something in that file is too big to be a save. Nothing was changed.")
        out[key] = (text, False)
    return out


def import_world(world, data, other=False):
    """The world becomes what the file holds of it. `other`: the file's only world is taken for it, whatever its id (a
    copy). The bags of players who have one stay as they are, as when going back a day."""
    from .services import world_store

    mine = {i: x for (g, i), x in ((k, x) for k, x in data.items() if isinstance(k, tuple)) if g == world.game}
    items = mine.get(str(world.id))
    if items is None:
        if not mine:
            raise BadFile(f"There is no {world.game} world in that file.")
        if len(mine) > 1:
            raise BadFile(f"There are {len(mine)} worlds in that file, and none is this one.")
        if not other:
            raise BadFile("The world in that file isn't this one. If you're sure it is, tick the box.")
        items = next(iter(mine.values()))
    if "meta" not in items:
        raise BadFile("The world in that file isn't whole. Nothing was changed.")
    return points.rewrite(world_store(world).pk, lambda ms: _texts(items, ms), settings.WORLD_QUOTA_BYTES, exact=True)


def import_player(player, data):
    """Each game's saves in the file, written over the player's. Returns the games. (A world is put back on its own page.)"""
    games = {g: items for g, items in data.items() if isinstance(g, str)}
    if not games:
        raise BadFile("There are no games' saves in that file. A world is put back on the world's own page.")
    with transaction.atomic():
        for game, items in games.items():
            store, _ = Store.objects.get_or_create(player=player, game=game, world=None)
            others = Store.objects.filter(player=player, world=None).exclude(pk=store.pk).aggregate(n=Sum("size"))["n"] or 0
            points.rewrite(store.pk, lambda ms, items=items: _texts(items, ms), settings.PLAYER_QUOTA_BYTES - others)
    return sorted(games)

