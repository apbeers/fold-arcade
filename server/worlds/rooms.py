"""Closing idle rooms. A room (World with persistent=False) is open while anyone is present or was within
ROOM_IDLE_SECS; after that it is archived (its invite codes stop working) the next time anyone looks at it.
Checked lazily, so nothing needs a timer. Presence starts empty when the server restarts, so no room closes in
the first ROOM_IDLE_SECS after that: the phones playing in it are still coming back."""

import time
from datetime import timedelta

from django.conf import settings
from django.db.models import Q
from django.utils import timezone

from . import presence
from .models import Invite, World


def close_if_idle(world):
    """True if `world` is a room that just closed (or already was)."""
    if world.persistent:
        return False
    if world.archived:
        return True
    if presence.here(world.id) or time.monotonic() - presence.started < settings.ROOM_IDLE_SECS:
        return False
    if timezone.now() - world.updated_at < timedelta(seconds=settings.ROOM_IDLE_SECS):
        return False
    world.archive()
    Invite.objects.filter(world=world, revoked_at__isnull=True).update(revoked_at=timezone.now())
    return True


def close_idle_rooms(player=None):
    """Close the idle rooms (of one player's memberships, or all)."""
    cutoff = timezone.now() - timedelta(seconds=settings.ROOM_IDLE_SECS)
    rows = World.objects.filter(persistent=False, updated_at__lt=cutoff)
    if player is not None:
        rows = rows.filter(Q(members__player=player))
    for w in rows:
        close_if_idle(w)
