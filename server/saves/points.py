"""Restore points: a whole world as it was at one moment, so its owner can go back to an earlier day.

A point is only a number: "this store at seq N". Its pieces are, for each key, the newest version at or before N: the
piece itself while nobody changed it since, else the PieceRevision that services._write kept because a point needed it
(Store.point_seq). So a point costs only what changed after it. tidy.py never clears a version a point still needs.

Made by the server as saves come in: before the first save of a new day's play, when a phone says it converted the
world to a new version (`point: "update"`), and before going back, so that can be undone too. Kept POINT_DAYS.

Going back writes every piece again as a new version stamped now, all but the players' own records (`player.<id>`:
their bag and where they are stay as they are). So to every phone, an old app's too, the world of that day is the
newest save, and what a phone still had unsent loses to it. Store.rewound marks where that happened: a phone that says
it hasn't seen it yet has its push refused until it has (server/API.md, "Restore points")."""

import json
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import Max, Sum
from django.utils import timezone

from fold.api import ApiError

from .models import Piece, PieceRevision, RestorePoint, Store


def make(store, why):
    """A point of the store as it is (locked by the caller). None if the newest point is already that."""
    if not store.seq or RestorePoint.objects.filter(store=store, seq=store.seq).exists():
        return None
    point = RestorePoint.objects.create(store=store, seq=store.seq, at=store.updated_at, why=why)
    store.point_seq = store.seq
    store.save(update_fields=["point_seq"])
    return point


def before_write(store, now, update=False):
    """A push is about to change a world's store (locked): is it time for a point of what's there?"""
    if update:
        return make(store, RestorePoint.UPDATE)
    last = RestorePoint.objects.filter(store=store).aggregate(at=Max("made_at"))["at"] or store.world.created_at
    gap, quiet = now - last, now - store.updated_at
    if (gap >= timedelta(hours=20) and quiet >= timedelta(minutes=30)) or gap >= timedelta(hours=48):
        return make(store, RestorePoint.DAY)
    return None


def stamped(text, ms):
    """A piece written again now: the phones' own envelope ({v, at}) and a game's `savedAt` say so too, or a phone
    would take its older copy for the newer one."""
    d = json.loads(text)
    if not isinstance(d, dict) or "v" not in d or not isinstance(d.get("at"), (int, float)):
        return text
    d["at"] = ms
    if isinstance(d["v"], dict) and isinstance(d["v"].get("savedAt"), (int, float)):
        d["v"]["savedAt"] = ms
    return json.dumps(d, separators=(",", ":"), ensure_ascii=False)


def _as_of(pieces, seq):
    """{piece id: (text, deleted)} for each of `pieces` as it was at `seq` (missing: it wasn't there yet)."""
    out = {p.pk: (p.data, p.deleted) for p in pieces if p.rev <= seq}
    newest = {}
    rows = PieceRevision.objects.filter(piece__in=[p.pk for p in pieces if p.rev > seq], rev__lte=seq)
    for pk, piece, rev in rows.values_list("pk", "piece_id", "rev"):
        if rev > newest.get(piece, (0, 0))[0]:
            newest[piece] = (rev, pk)
    for r in PieceRevision.objects.filter(pk__in=[pk for _, pk in newest.values()]):
        out[r.piece_id] = (r.data, r.deleted)
    return out


class TooBig(Exception):
    """What would be written doesn't fit."""


def go_back(point, device):
    """The world is again as it was at `point`. Returns its store. (A player's own saves, staff only: as they were
    then, and what is newer stays beside them.)"""
    def then(pieces, ms):
        was = _as_of(pieces, point.seq)
        out = {p.key: was.get(p.pk, ("null", True)) for p in pieces}
        return {key: ("null", True) if deleted else (stamped(text, ms), False) for key, (text, deleted) in out.items()}

    return _write_all(point.store_id, then, device)


def rewrite(store_id, texts, room, exact=False):
    """Staff put a file back (files.py): `texts(ms)` is {key: (text, deleted)}. exact: what isn't in it goes. Not if it
    comes to more than `room` bytes."""
    new = texts(int(timezone.now().timestamp() * 1000))
    return _write_all(store_id, lambda pieces, ms: {
        p.key: new.get(p.key, ("null", True)) for p in pieces if exact or p.key in new}, None, new, room)


def _write_all(store_id, then, device, new=None, room=None):
    """Every piece of a store written again, after a point of how it is now. then(pieces, ms) is {key: (text, deleted)};
    `new`: pieces it may not have yet. A world's `player.*` that are there stay; a player's own store loses nothing."""
    from . import services

    with transaction.atomic():
        store = Store.objects.select_for_update().get(pk=store_id)
        make(store, RestorePoint.BACK)
        now = timezone.now()
        ms = int(now.timestamp() * 1000)
        rewound = store.seq + 1
        rows = Piece.objects.filter(store=store)
        have = set(rows.values_list("key", flat=True))
        if store.world_id:
            rows = rows.exclude(key__startswith="player.")
        ids = list(rows.order_by("rev").values_list("pk", flat=True))
        for i in range(0, len(ids), 50):
            pieces = list(Piece.objects.filter(pk__in=ids[i : i + 50]).order_by("rev"))
            to = then(pieces, ms)
            pieces = [p for p in pieces if p.key in to and (store.world_id or not to[p.key][1])]
            PieceRevision.objects.bulk_create([
                PieceRevision(piece=p, rev=p.rev, data=p.data, deleted=p.deleted, size=p.size, saved_at=p.updated_at,
                              archived_at=now, device_id=p.device_id) for p in pieces])
            for p in pieces:
                p.data, p.deleted = to[p.key]
                store.seq += 1
                p.size, p.rev = 0 if p.deleted else len(p.data.encode()), store.seq
                p.updated_at = p.archived_last = now
                p.device = device
            Piece.objects.bulk_update(pieces, ["data", "deleted", "size", "rev", "updated_at", "archived_last", "device"])
        for key, (text, _) in (new or {}).items():
            if key not in have:
                store.seq += 1
                Piece.objects.create(store=store, key=key, data=text, rev=store.seq, size=len(text.encode()), updated_at=now)
        store.size = Piece.objects.filter(store=store).aggregate(n=Sum("size"))["n"] or 0
        if room is not None and store.size > room:
            raise TooBig
        if store.world_id:
            store.rewound, store.rewound_at = rewound, now
        store.updated_at = now
        store.save(update_fields=["seq", "size", "rewound", "rewound_at", "updated_at"])
        transaction.on_commit(lambda: services.notify(store, None))
    return store


def seen(store, since):
    """A phone's push says up to where it has read the world: before a going back, it has to read that first."""
    if since is not None and since < store.rewound:
        raise ApiError(409, "rewound", "this world went back to an earlier day: get it first")


def too_old(store, item):
    """A change made before the world went back, by a phone that couldn't know (an older app says nothing)."""
    if not store.rewound or item["key"].startswith("player.") or (item["base"] or 0) >= store.rewound:
        return False
    return item["at"] is not None and item["at"] < store.rewound_at.timestamp() * 1000


def drop_old(now):
    """Points past POINT_DAYS go (never a store's newest KEEP_POINTS). They hold no saves: the versions they needed
    are ordinary old versions again."""
    n = 0
    for store in RestorePoint.objects.filter(made_at__lt=now - timedelta(days=settings.POINT_DAYS)).values_list("store", flat=True).distinct():
        keep = list(RestorePoint.objects.filter(store=store).values_list("pk", flat=True)[: settings.KEEP_POINTS])
        n += RestorePoint.objects.filter(store=store, made_at__lt=now - timedelta(days=settings.POINT_DAYS)).exclude(pk__in=keep).delete()[0]
    return n


def drop_oldest(store_id):
    """A world over its quota lets its oldest point go, never its newest KEEP_POINTS. False: none to spare."""
    rows = list(RestorePoint.objects.filter(store=store_id))[settings.KEEP_POINTS:]
    point = rows[-1] if rows else None
    if point:
        point.delete()
    return bool(point)
