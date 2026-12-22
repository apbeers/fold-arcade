"""Friends' rules in one place: players become friends by playing together (in the same world or room at
the same time, or one uses the other's invite to it) if both have auto_friends on, or by one scanning the other's
friend code ("My code": always), what a friend sees of another (online, the game, the place
in it, which world, and whether they can join it or must ask), and telling friends' apps that something changed
({t:"friends", added?: name} on the socket; the app fetches the list again)."""

from django.db import transaction
from django.utils import timezone

from accounts.models import Player
from accounts.views import player_json
from fold.api import iso
from worlds import presence

from .models import Friend


def befriend(a, b, inviter=None, at=None, code=False):
    """Make players a and b friends (both directions). inviter None: they're in the same place now, which counts only
    if neither removed the other. inviter (a or b): that player let the other in, by an invite made `at` (used now) or a
    yes. Someone who was removed comes back only if whoever removed them is the inviter, and did it after removing
    them. Both need auto_friends on, except with code: the inviter's friend code, made `at`, used now by the other,
    which is what it's for (and the other's say too, if they had removed the inviter). Returns True if they are friends now (and weren't before)."""
    if a.pk == b.pk:
        return False
    rows = {(r.player_id, r.friend_id): r for r in Friend.objects.filter(player__in=[a, b], friend__in=[a, b])}
    ab, ba = rows.get((a.pk, b.pk)), rows.get((b.pk, a.pk))
    gone = [r for r in (ab, ba) if r and r.removed_at]
    if ab and ba and not gone:
        return False
    if not code and not (a.auto_friends and b.auto_friends) or inviter is None and gone:
        return False
    if any(r.removed_them and not (at > r.removed_at if r.player_id == inviter.pk else code) for r in gone):
        return False
    now = timezone.now()
    with transaction.atomic():
        for row, p, f in ((ab, a, b), (ba, b, a)):
            if row is None:
                Friend.objects.get_or_create(player=p, friend=f, defaults={"created_at": now})
            elif row.removed_at:
                row.removed_at, row.removed_them, row.created_at = None, False, now
                row.save(update_fields=["removed_at", "removed_them", "created_at"])
    presence.to_player(a.pk, {"t": "friends", "added": b.name})
    presence.to_player(b.pk, {"t": "friends", "added": a.name})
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
    """Both rows marked removed: neither sees the other, playing together doesn't bring them back. The friend code
    they may have stops working too: shown the new one, they're back."""
    now = timezone.now()
    Player.objects.filter(pk=player.pk).update(friend_code=None, friend_code_issued_at=None)
    n = Friend.objects.filter(player=player, friend_id=friend_id, removed_at__isnull=True).update(
        removed_at=now, removed_them=True)
    Friend.objects.filter(player_id=friend_id, friend=player, removed_at__isnull=True).update(removed_at=now)
    presence.to_player(friend_id, {"t": "friends"})
    return n > 0


def friend_ids(player_id):
    return list(Friend.objects.filter(player_id=player_id, removed_at__isnull=True).values_list("friend_id", flat=True))


def removed_by(player_id, other_id):
    """`player_id` removed `other_id` from their friends (and hasn't invited them since)."""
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
