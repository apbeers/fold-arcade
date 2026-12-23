"""Worlds and rooms over HTTP (one model: a room is a world with persistent=false): the player's list,
create/rename/settings/delete, members, invite codes ("New code" revokes the old one), joining, a
world's cloud-save store and the host lease (server/API.md, "Worlds and rooms" and "Hosting")."""

import uuid

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone

from accounts import codes
from accounts.models import Device
from accounts.views import player_json
from diag.events import event
from fold.api import ApiError, api, bad, check_game, clean_text, client_ip, iso, not_found, rate_limit
from friends import services as friends
from saves import points
from saves import services as saves
from saves.models import RestorePoint

from . import lease, presence
from .members import add_member, is_removed, remove_member
from .rooms import close_idle_rooms, close_if_idle
from .models import Invite, Member, World, new_invite_code


def world_json(w, player, now=None):
    store = getattr(w, "store", None)
    return {
        "id": str(w.id),
        "game": w.game,
        "name": w.name,
        "owner": player_json(w.owner),
        "role": "owner" if w.owner_id == player.pk else "member",
        "persistent": w.persistent,
        "max_members": w.max_members,
        "members": Member.objects.filter(world=w).count(),
        "open_without_owner": w.open_without_owner,
        "created": iso(w.created_at),
        "updated": iso(w.updated_at),
        "seq": store.seq if store else 0,
        "here": presence.here(w.id),
        "host": lease.host_json(w, now),
        "epoch": w.host_epoch,
        "restores": w.restores,
    }


def worlds_of(player):
    return (World.objects.filter(members__player=player, members__archived_at__isnull=True)
            .select_related("owner", "store", "host_device__player"))


def gone_worlds(player):
    """Ids of the worlds this player was in and isn't any more (deleted, left, removed): their devices let go of
    their copies. Said outright, so a world merely missing from an answer is never taken for deleted."""
    rows = Member.all_objects.filter(player=player, world__persistent=True).filter(
        Q(archived_at__isnull=False) | Q(world__archived_at__isnull=False))
    return [str(i) for i in rows.values_list("world_id", flat=True)[:1000]]


def member_world(request, world_id):
    """The world if the caller is a (current) member, else 404."""
    w = worlds_of(request.player).filter(id=world_id).first()
    if w is None or close_if_idle(w):
        raise not_found()
    return w


def owned_world(request, world_id):
    w = member_world(request, world_id)
    if w.owner_id != request.player.pk:
        raise ApiError(403, "owner_only", "only the world's owner can do that")
    return w


def touch(w):
    World.objects.filter(pk=w.pk).update(updated_at=timezone.now())


def note(request, kind, w=None, **detail):
    event(kind, player=request.player.pk, device=request.device.pk, world=w.pk if w else None,
          join=request.GET.get("j"), **detail)


def nudge_members(w):
    for pid in Member.objects.filter(world=w).values_list("player_id", flat=True):
        presence.to_player(pid, {"t": "worlds"})


@api("GET", "POST")
def worlds(request):
    if request.method == "GET":
        close_idle_rooms(request.player)
        rows = worlds_of(request.player)
        if request.GET.get("game"):
            rows = rows.filter(game=request.GET["game"])
        now = timezone.now()
        return {"worlds": [world_json(w, request.player, now) for w in rows], "gone": gone_worlds(request.player)}
    d = request.data
    game = check_game(d.get("game"))
    name = clean_text(d.get("name", ""), "name", 40)
    open_ = d.get("open_without_owner", True)
    if not isinstance(open_, bool):
        raise bad("open_without_owner must be true or false")
    persistent = d.get("persistent", True)
    if not isinstance(persistent, bool):
        raise bad("persistent must be true or false")
    max_members = d.get("max_members", settings.MAX_MEMBERS)
    if isinstance(max_members, bool) or not isinstance(max_members, int) or not 1 <= max_members <= settings.MAX_MEMBERS:
        raise bad(f"max_members must be 1 to {settings.MAX_MEMBERS}")
    wid = d.get("id")
    if wid is not None:
        try:
            wid = uuid.UUID(str(wid))
        except ValueError:
            raise bad("id must be a UUID") from None
        existing = World.all_objects.filter(id=wid).first()
        if existing is not None:
            if existing.owner_id == request.player.pk and not existing.archived:
                return {"world": world_json(member_world(request, wid), request.player)}  # already registered
            raise ApiError(409, "id_taken", "a world with that id already exists")
    if World.objects.filter(owner=request.player).count() >= settings.MAX_WORLDS_OWNED:
        raise ApiError(409, "too_many_worlds", f"a player can own {settings.MAX_WORLDS_OWNED} worlds")
    try:
        with transaction.atomic():
            w = World.objects.create(id=wid or uuid.uuid4(), game=game, name=name, owner=request.player,
                                     open_without_owner=open_, persistent=persistent, max_members=max_members)
            Member.objects.create(world=w, player=request.player)
            if persistent:
                saves.world_store(w)
    except IntegrityError:
        # the same player registering it twice at once (a phone's sync and its online play): theirs already
        existing = World.objects.filter(id=wid).first() if wid else None
        if existing is not None and existing.owner_id == request.player.pk:
            return {"world": world_json(member_world(request, wid), request.player)}
        raise ApiError(409, "id_taken", "a world with that id already exists") from None
    note(request, "world.created", w, game=game, persistent=persistent, max_members=max_members)
    presence.to_player(request.player.pk, {"t": "worlds"})
    return {"world": world_json(member_world(request, w.id), request.player)}, 201


@api("GET", "PATCH", "DELETE")
def world(request, world_id):
    w = member_world(request, world_id)
    if request.method == "GET":
        return {"world": world_json(w, request.player)}
    w = owned_world(request, world_id)
    if request.method == "DELETE":
        # Never deleted, only archived. Not even that when the phone decided it before the world was last restored
        # (it was offline since, or its app is from before restoring), or meant it only if nobody else is in it.
        others = Member.objects.filter(world=w).exclude(player=request.player).exists()
        if number_of(request, "restores") < w.restores or (request.GET.get("alone") and others):
            note(request, "world.delete_ignored", w)
            return {"ok": True, "kept": True}
        w.archive()
        presence.kick_world(w.id, "deleted")
        lease.clear(w)
        nudge_members(w)
        return {"ok": True}
    d, fields = request.data, ["updated_at"]
    if "name" in d:
        w.name = clean_text(d["name"], "name", 40)
        fields.append("name")
    if "open_without_owner" in d:
        if not isinstance(d["open_without_owner"], bool):
            raise bad("open_without_owner must be true or false")
        w.open_without_owner = d["open_without_owner"]
        fields.append("open_without_owner")
    w.updated_at = timezone.now()
    w.save(update_fields=fields)
    if not w.open_without_owner and not presence.player_in(w.id, w.owner_id):
        presence.kick_world(w.id, "owner_away")
        lease.clear(w)
    presence.to_world(w.id, {"t": "world", "world": world_json(w, request.player) | {"role": None}})
    nudge_members(w)
    return {"world": world_json(w, request.player)}


@api("GET")
def archived(request):
    """The player's own deleted worlds, newest first: any of them can be restored, at any time."""
    rows = (World.all_objects.filter(owner=request.player, persistent=True, archived_at__isnull=False)
            .select_related("owner", "store", "host_device__player").order_by("-archived_at")[:200])
    return {"worlds": [world_json(w, request.player) | {"archived": iso(w.archived_at)} for w in rows]}


@api("POST")
def restore(request, world_id):
    """The owner brings a deleted world back, for everyone who was in it."""
    w = World.all_objects.filter(id=world_id, owner=request.player, persistent=True).first()
    if w is None:
        raise not_found()
    if w.archived:
        if World.objects.filter(owner=request.player).count() >= settings.MAX_WORLDS_OWNED:
            raise ApiError(409, "too_many_worlds", f"a player can own {settings.MAX_WORLDS_OWNED} worlds")
        w.restore()
        note(request, "world.restored", w)
        nudge_members(w)
    return {"world": world_json(member_world(request, w.id), request.player)}


@api("GET")
def members(request, world_id):
    w = member_world(request, world_id)
    rows = Member.objects.filter(world=w).select_related("player")
    return {"members": [player_json(m.player) | {"role": "owner" if m.player_id == w.owner_id else "member",
                                                 "joined": iso(m.joined_at),
                                                 "here": presence.player_in(w.id, m.player_id)} for m in rows]}


@api("DELETE")
def member(request, world_id, player_id):
    w = member_world(request, world_id)
    is_self = str(player_id) == str(request.player.pk)
    if not is_self and w.owner_id != request.player.pk:
        raise ApiError(403, "owner_only", "only the owner can remove players")
    if str(player_id) == str(w.owner_id):
        raise ApiError(409, "owner_stays", "the owner can't leave their own world: delete it instead")
    m = Member.objects.filter(world=w, player_id=player_id).first()
    if m is None:
        raise not_found()
    remove_member(m, by_owner=not is_self)
    presence.kick_player(player_id, w.id, "left" if is_self else "removed")
    presence.to_player(player_id, {"t": "worlds"})
    return {"ok": True}


# ---------------------------------------------------------------- invites


def invite_json(inv):
    return {"code": inv.code, "mode": "always", "created": iso(inv.created_at)}  # (mode: apps from before Dec 2026)


def invite_of(w, player):
    """The world's code, the same for everyone in it. Once the owner has removed someone, members have a code of their
    own: it lets friends in, but not whoever was removed (the owner's does: a code made since is their say)."""
    by_owner = w.owner_id == player.pk
    live = Invite.objects.filter(world=w, revoked_at__isnull=True)
    if Member.all_objects.filter(world=w, removed=True, archived_at__isnull=False).exists():
        inv = live.filter(by_owner=by_owner).first()
    else:
        inv = live.first()
        if inv is not None and by_owner and not inv.by_owner:
            inv.by_owner = True
            inv.save(update_fields=["by_owner"])
    return inv or Invite.objects.create(world=w, code=new_invite_code(), by_owner=by_owner)


@api("GET")
def invite(request, world_id):
    w = member_world(request, world_id)
    note(request, "invite.shown", w, here=len(presence.here(w.id)))
    return {"invite": invite_json(invite_of(w, request.player))}


@api("POST")
def invites(request, world_id):
    """An older app's Always / Once choice. Once is gone, and it isn't given an Always code in its place: its
    player would hand that out thinking it works a single time."""
    w = member_world(request, world_id)
    if request.data.get("mode") == "once":
        raise ApiError(410, "retired", "one-time codes are gone: use the invite code, and New code to stop it working")
    return {"invite": invite_json(invite_of(w, request.player))}


@api("POST")
def invites_reset(request, world_id):
    w = owned_world(request, world_id)
    Invite.objects.filter(world=w, revoked_at__isnull=True).update(revoked_at=timezone.now())
    note(request, "invite.reset", w)
    return {"invite": invite_json(invite_of(w, request.player))}


def find_invite(request):
    rate_limit("code", client_ip(request), settings.RATE_CODES)
    rate_limit("codedev", request.device.pk, settings.RATE_CODES)
    code = codes.normalize(request.data.get("code"), codes.INVITE_WORDS)
    inv = (Invite.objects.select_related("world__owner").filter(code=code, world__archived_at__isnull=True).first()
           if code else None)
    why = ("not a code" if not code else "no such code" if inv is None else
           "replaced" if not inv.usable else
           "room closed" if close_if_idle(inv.world) else
           "removed" if not inv.by_owner and is_removed(inv.world, request.player) else None)
    if why:
        note(request, "invite.refused", inv.world if inv else None, reason=why)
        if why == "removed":
            raise ApiError(403, "removed", "the owner took you out of this one: only they can invite you back")
        raise not_found("code_invalid", "that invite code isn't right, or a newer one replaced it")
    return inv


@api("POST")
def invite_peek(request):
    inv = find_invite(request)
    w = inv.world
    note(request, "invite.peek", w, game=w.game, here=len(presence.here(w.id)),
         member=Member.objects.filter(world=w, player=request.player).exists())
    return {"world": {"id": str(w.id), "game": w.game, "name": w.name, "owner": player_json(w.owner),
                      "persistent": w.persistent, "max_members": w.max_members,
                      "members": Member.objects.filter(world=w).count(),
                      "member": Member.objects.filter(world=w, player=request.player).exists()},
            "mode": "always"}


@api("POST")
def join(request):
    inv = find_invite(request)
    w = inv.world
    with transaction.atomic():
        inv = Invite.objects.select_for_update().get(pk=inv.pk)
        if not inv.usable:
            raise not_found("code_invalid", "that code was just replaced")
        if add_member(w, request.player):
            inv.uses += 1
            inv.used_at, inv.used_by = timezone.now(), request.player
            inv.save(update_fields=["uses", "used_at", "used_by"])
    note(request, "invite.redeemed", w, game=w.game, here=len(presence.here(w.id)),
         host=bool(w.lease_valid()))
    touch(w)
    nudge_members(w)
    # the owner's code, given and used: they know each other (the owner's say as of when the code was made). Whoever
    # else invited them becomes a friend by playing: both are in it
    added = inv.by_owner and friends.befriend(request.player, w.owner, inviter=w.owner, at=inv.created_at)
    return {"world": world_json(member_world(request, w.id), request.player), "added": w.owner.name if added else None}


# ---------------------------------------------------------------- the world's saves


def save_rules(w, request):
    """Who may write what in a world's store. A player's own record (`player.<their id>`) is theirs alone, any
    time. The rest: while someone hosts, only the hosting device (with its current epoch, when it says one);
    while nobody does, any member (playing alone, or offline earlier). Only the owner or the current host may
    delete: a member clearing their phone must never empty the world for everyone."""
    epoch, now = request.data.get("epoch"), timezone.now()
    hosted = bool(w.lease_valid(now))
    hosting = hosted and w.host_device_id == request.device.pk and (epoch is None or epoch == w.host_epoch)
    mine = f"player.{request.player.pk}"
    may_delete = hosting or w.owner_id == request.player.pk

    def refuse(key, deleted):
        if key.startswith("player."):
            return None if key == mine else saves.KEPT
        if hosted and not hosting:
            return saves.HOSTED
        return saves.KEPT if deleted and not may_delete else None

    return refuse


@api("GET", "POST")
def world_saves(request, world_id):
    w = member_world(request, world_id)
    if not w.persistent:
        raise ApiError(409, "not_persistent", "rooms have no saves")
    store = saves.world_store(w)
    if request.method == "GET":
        if request.GET.get("mine"):
            return saves.json_response(saves.last_by(store, request.GET["mine"], request.player))
        return saves.json_response(saves.pull(store, since_of(request)))
    since = request.data.get("since")
    since = since if isinstance(since, int) and not isinstance(since, bool) else None
    text = saves.push(store, request.device, request.data.get("pieces"), save_rules(w, request), since, request.data.get("point") == "update")
    if '"conflicts":[]' not in text:
        note(request, "save.conflict", w)
    touch(w)
    return saves.json_response(text)


@api("GET")
def points_list(request, world_id):
    """The days a world's owner can go back to, newest first (saves/points.py)."""
    store = saves.world_store(owned_world(request, world_id))
    return {"points": [{"id": p.pk, "at": iso(p.at), "why": p.why} for p in RestorePoint.objects.filter(store=store)]}


@api("POST")
def point_restore(request, world_id, point_id):
    """The world as it was then, for everyone in it. Not while anyone is in it: their phone holds today's."""
    w = owned_world(request, world_id)
    point = RestorePoint.objects.filter(pk=point_id, store=saves.world_store(w)).first()
    if point is None:
        raise not_found("that day")
    names = sorted({h["name"] for h in presence.here(w.id)})
    if names or w.lease_valid():
        raise ApiError(409, "playing", f"{' and '.join(names) or 'someone'} is in this world now", names=names)
    store = points.go_back(point, request.device)
    note(request, "world.back", w)
    touch(w)
    return {"ok": True, "seq": store.seq}


def number_of(request, name):
    try:
        n = int(request.GET.get(name, "0"))
    except ValueError:
        raise bad(f"{name} must be a whole number") from None
    if n < 0:
        raise bad(f"{name} must be 0 or more")
    return n


def since_of(request):
    return number_of(request, "since")


# ---------------------------------------------------------------- hosting


def lease_answer(w, now=None):
    return {"host": lease.host_json(w, now), "epoch": w.host_epoch, "lease_secs": settings.LEASE_SECS}


def epoch_of(request):
    epoch = request.data.get("epoch")
    if isinstance(epoch, bool) or not isinstance(epoch, int):
        raise bad("epoch must be the number your claim returned")
    return epoch


@api("POST")
def host_claim(request, world_id):
    w = member_world(request, world_id)
    if not presence.device_in(w.id, request.device.pk):
        raise ApiError(409, "not_present", "enter the world on your socket first")
    if not w.open_without_owner and w.owner_id != request.player.pk and not presence.player_in(w.id, w.owner_id):
        raise ApiError(409, "owner_away", "the owner has to be here to play this world")
    won, w = lease.claim(w, request.device)
    if not won:
        now = timezone.now()
        raise ApiError(409, "host_taken", "another device is hosting", **lease_answer(w, now),
                       retry_after=max(0.0, round((w.lease_until - now).total_seconds(), 3)))
    return lease_answer(w)


@api("POST")
def host_renew(request, world_id):
    w = member_world(request, world_id)
    if not presence.device_in(w.id, request.device.pk):  # nobody can reach a host whose socket is gone
        raise ApiError(409, "not_present", "enter the world on your socket first")
    fresh = lease.renew(w, request.device, epoch_of(request))
    if fresh is None:
        raise ApiError(409, "not_host", "you are no longer the host", **lease_answer(lease.reload(w)))
    return lease_answer(fresh)


@api("POST")
def host_release(request, world_id):
    w = member_world(request, world_id)
    to = request.data.get("to")
    target = None
    if to is not None:
        target = Device.objects.filter(id=to if isinstance(to, str) else None).first() if _is_uuid(to) else None
        if target is None or not presence.device_in(w.id, target.pk) or \
                not Member.objects.filter(world=w, player_id=target.player_id).exists():
            raise ApiError(409, "not_present", "hand over only to a device in the world")
    fresh = lease.release(w, request.device, epoch_of(request), target)
    if fresh is None:
        raise ApiError(409, "not_host", "you are no longer the host", **lease_answer(lease.reload(w)))
    return lease_answer(fresh)


def _is_uuid(value):
    try:
        uuid.UUID(str(value))
        return True
    except ValueError:
        return False
