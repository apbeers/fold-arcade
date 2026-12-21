"""Friends and ask-to-join over HTTP (docs/online.md, "Friends"): the friends list with what each is doing,
removing a friend, joining a friend's world or room directly where allowed, and asks: a player asks a world's
owner to let them in, the owner (on any of their devices) says yes or no."""

from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from accounts import codes
from accounts.models import Player
from accounts.views import player_json
from diag.events import event
from fold.api import ApiError, api, bad, client_ip, iso, not_found, rate_limit
from worlds import presence

from . import services
from .models import Ask, Friend


def settings_json(p):
    return {"auto_friends": p.auto_friends, "show_presence": p.show_presence}


def world_brief(w):
    return {"id": str(w.id), "name": w.name, "game": w.game, "persistent": w.persistent,
            "owner": player_json(w.owner)}


def ask_json(a):
    return {"id": a.pk, "world": world_brief(a.world), "from": player_json(a.player), "created": iso(a.created_at),
            "answer": a.answer or None, "answered": iso(a.answered_at)}


def live_asks():
    cutoff = timezone.now() - timedelta(seconds=settings.ASK_SECS)
    return Ask.objects.select_related("world__owner", "player").filter(world__archived_at__isnull=True,
                                                                       created_at__gt=cutoff)


def note(request, kind, world=None, **detail):
    event(kind, player=request.player.pk, device=request.device.pk, world=world, join=request.GET.get("j"), **detail)


@api("GET")
def friends(request):
    rows = (Friend.objects.select_related("friend").filter(player=request.player, removed_at__isnull=True,
                                                           friend__archived_at__isnull=True))
    out = [services.friend_json(r, request.player) for r in rows]
    out.sort(key=lambda f: (not f["online"], f["playing"] is None, f["name"].lower()))
    return {"friends": out, "settings": settings_json(request.player)}


@api("DELETE")
def friend(request, player_id):
    if not services.remove(request.player, player_id):
        raise not_found()
    return {"ok": True}


def _by_friend_code(request):
    """The player a friend code names (rate limited like every code try), or the same 404 as other codes."""
    rate_limit("friendadd", client_ip(request), settings.RATE_FRIEND_ADD)
    rate_limit("friendadddev", request.device.pk, settings.RATE_FRIEND_ADD)
    code = codes.normalize(request.data.get("code"), codes.FRIEND_WORDS)
    other = Player.objects.filter(friend_code=code, archived_at__isnull=True).first() if code else None
    if other is None:
        raise not_found("code_invalid", "that friend code isn't right (or a newer one replaced it)")
    if other.pk == request.player.pk:
        raise ApiError(409, "self", "that's your own friend code")
    return other


@api("POST")
def peek_friend(request):
    """Whose friend code is this, for "Add Ann as a friend?". Adds nobody."""
    other = _by_friend_code(request)
    return {"player": player_json(other), "already": services.are_friends(request.player.pk, other.pk)}


@api("POST")
def add_friend(request):
    """Add a player by their friend code (5 words, safe to share). Both ways, like an explicit invite: it also
    brings back someone who was removed. The code gives nothing else (no saves, no sign-in)."""
    other = _by_friend_code(request)
    already = services.are_friends(request.player.pk, other.pk)
    if not already:
        services.befriend(request.player, other, explicit=True)
    note(request, "friend.added", friend=str(other.pk), already=already)
    return {"friend": player_json(other), "already": already}


@api("POST")
def join_friend(request):
    """Join a friend's world or room straight from the friends list: a member enters as usual; a room lets
    friends of anyone in it in; anything else needs an ask."""
    from worlds.models import Member, World
    from worlds.views import member_world, world_json

    w = World.objects.select_related("owner").filter(id=_uuid(request.data.get("world"))).first()
    if w is None:
        raise not_found()
    if not services.can_join_directly(w, request.player):
        raise ApiError(403, "ask_needed", "ask the owner to let you in")
    if not Member.objects.filter(world=w, player=request.player).exists():
        with transaction.atomic():
            if Member.objects.filter(world=w).count() >= w.max_members:
                raise ApiError(409, "world_full", f"this one is full ({w.max_members} players)")
            m = Member.all_objects.filter(world=w, player=request.player).first()
            if m is None:
                Member.objects.create(world=w, player=request.player)
            else:
                m.archived_at, m.joined_at = None, timezone.now()
                m.save(update_fields=["archived_at", "joined_at"])
        presence.to_player(request.player.pk, {"t": "worlds"})
    note(request, "friend.join", w.pk, game=w.game, persistent=w.persistent, here=len(presence.here(w.id)))
    return {"world": world_json(member_world(request, w.id), request.player)}


@api("GET", "POST")
def asks(request):
    if request.method == "GET":
        rows = live_asks()
        incoming = rows.filter(world__owner=request.player, answer="")
        outgoing = rows.filter(player=request.player)
        return {"incoming": [ask_json(a) for a in incoming], "outgoing": [ask_json(a) for a in outgoing]}
    from worlds.models import Member, World

    rate_limit("ask", request.player.pk, settings.RATE_ASKS)
    w = World.objects.select_related("owner").filter(id=_uuid(request.data.get("world"))).first()
    if w is None:
        raise not_found()
    if Member.objects.filter(world=w, player=request.player).exists():
        raise ApiError(409, "already_member", "you can already play this one")
    # only someone who can see the world on their friends list may ask: a friend of its owner or of a player in it
    who = {e["player"] for e in presence.here(w.id)} | {str(w.owner_id)}
    if not Friend.objects.filter(player=request.player, friend_id__in=who, removed_at__isnull=True).exists():
        raise not_found()
    a = live_asks().filter(world=w, player=request.player, answer="").first()
    if a is None:
        a = Ask.objects.create(world=w, player=request.player)
    presence.to_player(w.owner_id, {"t": "ask", "ask": ask_json(a)})
    note(request, "ask.sent", w.pk, ask=a.pk, owner_online=presence.is_online(w.owner_id))
    return {"ask": ask_json(a)}, 201


@api("GET", "POST")
def ask(request, ask_id):
    a = live_asks().filter(pk=ask_id).first()
    if a is None or request.player.pk not in (a.player_id, a.world.owner_id):
        raise not_found()
    if request.method == "GET":
        return {"ask": ask_json(a)}
    if a.world.owner_id != request.player.pk:
        raise ApiError(403, "owner_only", "only the world's owner can answer")
    answer = request.data.get("answer")
    if answer not in ("yes", "no"):
        raise bad("answer must be 'yes' or 'no'")
    if a.answer:
        return {"ask": ask_json(a)}
    from worlds.models import Member

    with transaction.atomic():
        a = Ask.objects.select_for_update().get(pk=a.pk)
        if not a.answer:
            if answer == "yes":
                w = a.world
                m = Member.all_objects.filter(world=w, player=a.player).first()
                if m is None or m.archived:
                    if Member.objects.filter(world=w).count() >= w.max_members:
                        raise ApiError(409, "world_full", f"this one is full ({w.max_members} players)")
                    if m is None:
                        Member.objects.create(world=w, player=a.player)
                    else:
                        m.archived_at, m.joined_at = None, timezone.now()
                        m.save(update_fields=["archived_at", "joined_at"])
            a.answer, a.answered_at = answer, timezone.now()
            a.save(update_fields=["answer", "answered_at"])
    a = live_asks().get(pk=a.pk)
    note(request, "ask.answered", a.world_id, ask=a.pk, answer=a.answer, asker=str(a.player_id))
    if answer == "yes":
        services.befriend(a.world.owner, a.player, explicit=True)
        presence.to_player(a.player_id, {"t": "worlds"})
        presence.to_player(a.player_id, {"t": "friends"})  # the friend's world: Join now, not Ask
    presence.to_player(a.player_id, {"t": "asked", "ask": ask_json(a)})
    presence.to_player(a.world.owner_id, {"t": "asks"})
    return {"ask": ask_json(a)}


def _uuid(value):
    import uuid

    try:
        return uuid.UUID(str(value))
    except ValueError:
        raise bad("world must be a world's id") from None
