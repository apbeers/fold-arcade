"""The sync protocol's server side (server/API.md, "Cloud saves"): push pieces (last writer wins, or
compare-and-set with `base`), pull what changed since a revision, quotas, archiving, and nudging the
player's other devices (and a world's members) over their sockets after each write."""

import json
import re
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import Sum
from django.http import HttpResponse
from django.utils import timezone

from fold.api import ApiError, bad, iso
from worlds import presence

from . import points
from .models import Piece, PieceRevision, Store

KEY_RE = re.compile(r"^[\x21-\x7e]{1,200}$")  # visible ASCII, no spaces


def player_store(player, game, create=False):
    if create:
        store, _ = Store.objects.get_or_create(player=player, game=game, world=None)
        return store
    return Store.objects.filter(player=player, game=game, world=None).first()


def world_store(world):
    store, _ = Store.objects.get_or_create(world=world, defaults={"game": world.game})
    return store


def store_json(store):
    return {"game": store.game, "seq": store.seq, "size": store.size, "updated": iso(store.updated_at)}


def _clean_items(items):
    if not isinstance(items, list) or not items:
        raise bad("pieces must be a non-empty list")
    if len(items) > settings.PUSH_MAX_PIECES:
        raise ApiError(413, "too_big", f"at most {settings.PUSH_MAX_PIECES} pieces per push")
    out, seen = [], set()
    for it in items:
        if not isinstance(it, dict) or not isinstance(it.get("key"), str) or not KEY_RE.match(it["key"]):
            raise bad("each piece needs a key: 1-200 visible ASCII characters, no spaces")
        key = it["key"]
        if key in seen:
            raise bad(f"key {key} appears twice")
        seen.add(key)
        base = it.get("base")
        if base is not None and (isinstance(base, bool) or not isinstance(base, int) or base < 0):
            raise bad("base must be a revision number")
        deleted = it.get("deleted") is True
        if not deleted and "data" not in it:
            raise bad(f"piece {key} needs data (or deleted: true)")
        text = "null" if deleted else json.dumps(it["data"], separators=(",", ":"), ensure_ascii=False)
        size = 0 if deleted else len(text.encode())
        if size > settings.PIECE_MAX_BYTES:
            raise ApiError(413, "too_big", f"piece {key} is over {settings.PIECE_MAX_BYTES} bytes", key=key)
        at = it["data"].get("at") if not deleted and isinstance(it["data"], dict) else None
        at = at if isinstance(at, (int, float)) and not isinstance(at, bool) else None
        out.append({"key": key, "base": base, "deleted": deleted, "text": text, "size": size, "at": at})
    return out


def _quota_left(store):
    if store.world_id:
        return settings.WORLD_QUOTA_BYTES - store.size
    used = Store.objects.filter(player_id=store.player_id, world=None).aggregate(n=Sum("size"))["n"] or 0
    return settings.PLAYER_QUOTA_BYTES - used


def _archive(piece, now):
    PieceRevision.objects.create(
        piece=piece, rev=piece.rev, data=piece.data, deleted=piece.deleted, size=piece.size,
        saved_at=piece.updated_at, archived_at=now, device_id=piece.device_id,
    )
    piece.archived_last = now


def _write(store, piece, key, text, deleted, size, device, now):
    """Write one version (store is locked by the caller). Returns the piece."""
    store.seq += 1
    if piece is None:
        return Piece.objects.create(store=store, key=key, data=text, deleted=deleted, rev=store.seq, size=size,
                                    updated_at=now, device=device)
    gap = timedelta(seconds=settings.ARCHIVE_EVERY_SECS)
    # (another device's version in a shared world is always kept: it may be another player's)
    theirs = store.world_id and piece.device_id != device.pk
    # (and one a restore point needs, a deleted one too: "not there" is what it was then)
    if piece.rev <= store.point_seq or not piece.deleted and (deleted or theirs or piece.archived_last is None or now - piece.archived_last >= gap):
        _archive(piece, now)
    piece.data, piece.deleted, piece.size, piece.rev, piece.updated_at, piece.device = (
        text, deleted, size, store.seq, now, device)
    piece.save()
    return piece


def piece_out(piece):
    """A piece as a JSON fragment, its data inserted as stored (no re-encoding)."""
    return (f'{{"key":{json.dumps(piece.key)},"rev":{piece.rev},"updated":"{iso(piece.updated_at)}",'
            f'"deleted":{"true" if piece.deleted else "false"},"data":{piece.data}}}')


def last_by(store, key, player):
    """The newest version of a piece this player's devices wrote, as JSON: {"piece": {...} | null}. A shared
    world's save used to hold whoever saved last; this is how each player finds their own part of it again."""
    piece = Piece.objects.filter(store=store, key=key).select_related("device").first()
    if piece and piece.device and piece.device.player_id == player.pk and not piece.deleted:
        return f'{{"piece":{piece_out(piece)}}}'
    rev = PieceRevision.objects.filter(piece=piece, device__player=player, deleted=False).order_by("-rev").first() if piece else None
    if rev is None:
        return '{"piece":null}'
    return f'{{"piece":{{"key":{json.dumps(key)},"rev":{rev.rev},"updated":"{iso(rev.saved_at)}","deleted":false,"data":{rev.data}}}}}'


def _there(piece, key):
    """What the server holds for a key, as JSON: its piece, or a deleted one at revision 0."""
    if piece:
        return piece_out(piece)
    return f'{{"key":{json.dumps(key)},"rev":0,"updated":null,"deleted":true,"data":null}}'


KEPT, HOSTED = "kept", "hosted"


def push(store, device, raw_items, refuse=None, since=None, update=False):
    """Apply a push. Returns a JSON string: {seq, saved: [{key, rev}], conflicts: [piece...], kept: [piece...],
    hosted, now}. `refuse(key, deleted)` (a world's rules, worlds.views.save_rules) may turn an item down:
    KEPT: nothing is written and the server's piece comes back in `kept` for the device to take; it is also in
    `saved`, so an app from before `kept` lets go of its change instead of sending it for ever.
    HOSTED: someone else is hosting the world now; the piece comes back as a conflict and `hosted` is true (the
    device keeps its change and tries again once nobody hosts).
    since, update: a world's restore points (points.py)."""
    items = _clean_items(raw_items)
    now = timezone.now()
    saved, conflicts, kept, hosted = [], [], [], False
    with transaction.atomic():
        store = Store.objects.select_for_update().get(pk=store.pk)
        points.seen(store, since)
        existing = {p.key: p for p in Piece.objects.filter(store=store, key__in=[i["key"] for i in items])}
        plan, delta = [], 0
        for it in items:
            p = existing.get(it["key"])
            cur = p.rev if p else 0
            no = refuse(it["key"], it["deleted"]) if refuse else None
            if no is None and points.too_old(store, it):
                no = KEPT
            if no == KEPT:
                saved.append({"key": it["key"], "rev": cur})
                kept.append(_there(p, it["key"]))
                continue
            if no == HOSTED or (it["base"] is not None and it["base"] != cur):
                hosted = hosted or no == HOSTED
                conflicts.append(_there(p, it["key"]))
                continue
            unchanged = (p is None or p.deleted) if it["deleted"] else (p is not None and not p.deleted and p.data == it["text"])
            if unchanged:
                saved.append({"key": it["key"], "rev": cur})
                continue
            delta += it["size"] - (p.size if p else 0)
            plan.append((p, it))
        if delta > 0 and delta > _quota_left(store):
            raise ApiError(413, "quota_full", "cloud storage is full")
        if plan and store.world_id:
            points.before_write(store, now, update)
        for p, it in plan:
            piece = _write(store, p, it["key"], it["text"], it["deleted"], it["size"], device, now)
            saved.append({"key": it["key"], "rev": piece.rev})
        if plan:
            store.size = max(0, store.size + delta)
            store.updated_at = now
            store.save(update_fields=["seq", "size", "updated_at"])
            transaction.on_commit(lambda: notify(store, device))
    return (f'{{"seq":{store.seq},"saved":{json.dumps(saved)},'
            f'"conflicts":[{",".join(conflicts)}],"kept":[{",".join(kept)}],'
            f'"hosted":{"true" if hosted else "false"},"now":"{iso(timezone.now())}"}}')


def pull(store, since):
    """Pieces written after revision `since`, oldest first, at most PULL_MAX_* per answer.
    Returns JSON text: {seq, until, more, reset, pieces}. The client keeps `until` as its next `since`."""
    seq, rewound = Store.objects.values_list("seq", "rewound").get(pk=store.pk)
    reset = since > seq  # the server's store is older than the client thinks: start over
    if reset:
        since = 0
    out, size, until, more = [], 0, seq, False
    for piece in Piece.objects.filter(store_id=store.pk, rev__gt=since, rev__lte=seq).order_by("rev").iterator(chunk_size=100):
        if out and (len(out) >= settings.PULL_MAX_PIECES or size + piece.size > settings.PULL_MAX_BYTES):
            more = True
            break
        out.append(piece_out(piece))
        size += piece.size
        until = piece.rev
    if not more:
        until = seq
    return (f'{{"seq":{seq},"until":{until},"more":{"true" if more else "false"},'
            f'"reset":{"true" if reset else "false"},"rewound":{rewound},"now":"{iso(timezone.now())}","pieces":[{",".join(out)}]}}')


def restore_revision(revision):
    """Staff: make an archived version current again, as a new revision (so every device pulls it)."""
    now = timezone.now()
    with transaction.atomic():
        piece = Piece.objects.select_related("store").get(pk=revision.piece_id)
        store = Store.objects.select_for_update().get(pk=piece.store_id)
        piece = Piece.objects.get(pk=piece.pk)
        delta = revision.size - piece.size
        piece.archived_last = None  # always keep the version being replaced
        _write(store, piece, piece.key, revision.data, revision.deleted, revision.size, None, now)
        store.size = max(0, store.size + delta)
        store.updated_at = now
        store.save(update_fields=["seq", "size", "updated_at"])
        transaction.on_commit(lambda: notify(store, None))
    return piece


def notify(store, device):
    """Tell the owner's (or the world's members') sockets that the store changed, so they pull."""
    by = str(device.id) if device else None
    if store.world_id:
        from worlds.models import Member

        msg = {"t": "changed", "world": str(store.world_id), "seq": store.seq, "by": by}
        for player_id in Member.objects.filter(world_id=store.world_id).values_list("player_id", flat=True):
            presence.to_player(player_id, msg)
    else:
        presence.to_player(store.player_id, {"t": "changed", "game": store.game, "seq": store.seq, "by": by})


def json_response(text, status=200):
    return HttpResponse(text, status=status, content_type="application/json")
