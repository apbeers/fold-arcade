"""Friends' rules in one place: making friends (automatically when players are in the same world or room at
the same time, or explicitly when one joins the other's world), what a friend sees of another (online, the
game, the place in it, which world, and whether they can join it or must ask), and telling friends' apps
that something changed ({t:"friends"} on the socket; the app fetches the list again)."""

from django.db import transaction
from django.utils import timezone

from accounts.models import Player
from accounts.views import player_json
from fold.api import iso
from worlds import presence

from .models import Friend


def befriend(a, b, explicit=False, invited_at=None):
    """Make players a and b friends (both directions). Automatic (explicit=False): only if both have
    auto_friends on and neither removed the other. Explicit: a did something to get b (added them by code, said
    yes to their ask), which also brings back a friend a removed, but not one b removed: that's b's to undo.
    invited_at: a used an invite b made then, which counts as b's doing if b made it after removing a.
    Returns True if they are friends now (and weren't before)."""
    if a.pk == b.pk:
        return False
    rows = {(r.player_id, r.friend_id): r for r in Friend.objects.filter(player__in=[a, b], friend__in=[a, b])}
    ab, ba = rows.get((a.pk, b.pk)), rows.get((b.pk, a.pk))
    if ab and ba and not ab.removed_at and not ba.removed_at:
        return False
    if not explicit and (not a.auto_friends or not b.auto_friends or (ab and ab.removed_at) or (ba and ba.removed_at)):
        return False
    if ba and ba.removed_at and ba.removed_them and not (invited_at and invited_at > ba.removed_at):
        return False
    now = timezone.now()
    with transaction.atomic():
        for row, p, f in ((ab, a, b), (ba, b, a)):
            if row is None:
                Friend.objects.get_or_create(player=p, friend=f, defaults={"created_at": now})
            elif row.removed_at:
                row.removed_at, row.removed_them, row.created_at = None, False, now
                row.save(update_fields=["removed_at", "removed_them", "created_at"])
    presence.to_player(a.pk, {"t": "friends"})
    presence.to_player(b.pk, {"t": "friends"})
    return True


def befriend_present(world_id, player_id):
    """A player just entered a world or room: they become friends with everyone else there."""
    others = {e["player"] for e in presence.here(world_id)} - {str(player_id)}
    if not others:
        return
    me = Player.objects.filter(pk=player_id).first()
    if me is None or not me.auto_friends:
        return
    for p in Player.objects.filter(pk__in=others, archived_at__isnull=True):
        befriend(me, p)


def remove(player, friend_id):
    """Both rows marked removed: neither sees the other, playing together doesn't bring them back."""
    now = timezone.now()
    n = Friend.objects.filter(player=player, friend_id=friend_id, removed_at__isnull=True).update(
        removed_at=now, removed_them=True)
    Friend.objects.filter(player_id=friend_id, friend=player, removed_at__isnull=True).update(removed_at=now)
    presence.to_player(friend_id, {"t": "friends"})
    return n > 0


def friend_ids(player_id):
    return list(Friend.objects.filter(player_id=player_id, removed_at__isnull=True).values_list("friend_id", flat=True))


def removed_by(player_id, other_id):
    """`player_id` removed `other_id` from their friends (and hasn't added them again)."""
    return Friend.objects.filter(player_id=player_id, friend_id=other_id, removed_at__isnull=False, removed_them=True).exists()


def are_friends(a_id, b_id):
    return Friend.objects.filter(player_id=a_id, friend_id=b_id, removed_at__isnull=True).exists()


def tell_friends(player_id):
    """A player's online status changed: their friends' apps refresh (not if the player hides it)."""
    p = Player.objects.filter(pk=player_id).only("show_presence").first()
    if p is None or not p.show_presence:
        return
    for fid in Friend.objects.filter(friend_id=player_id, removed_at__isnull=True).values_list("player_id", flat=True):
        presence.to_player(fid, {"t": "friends"})


def can_join_directly(world, player):
    """A member joins (enters) at once; a room is open to friends of anyone in it (if not full), but not to
    someone its owner removed from it or from their friends."""
    from worlds.members import is_removed
    from worlds.models import Member

    if Member.objects.filter(world=world, player=player).exists():
        return True
    if world.persistent or is_removed(world, player) or removed_by(world.owner_id, player.pk):
        return False
    here = {e["player"] for e in presence.here(world.id)} | {str(world.owner_id)}
    return Friend.objects.filter(player=player, friend_id__in=here, removed_at__isnull=True).exists()


def friend_json(row, me):
    """One friend as their friend sees them: who, since when, and (unless they hide it) what they're doing."""
    from worlds.models import World

    f = row.friend
    out = player_json(f) | {"since": iso(row.created_at), "online": False, "playing": None}
    if not f.show_presence:
        return out
    st = presence.status_of(f.pk)
    if st is None:
        return out
    out["online"] = True
    playing = None
    if st["game"] or st["world"]:
        playing = {"game": st["game"], "detail": st["detail"], "world": None}
        w = World.objects.select_related("owner").filter(id=st["world"]).first() if st["world"] else None
        if w is not None:
            playing["game"] = playing["game"] or w.game
            playing["world"] = {"id": str(w.id), "name": w.name, "game": w.game, "persistent": w.persistent,
                                "owner": player_json(w.owner),
                                "join": "join" if can_join_directly(w, me) else "ask"}
    out["playing"] = playing
    return out
