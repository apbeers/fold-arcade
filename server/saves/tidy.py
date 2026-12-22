"""Once a day the server clears out what nobody can want any more (fold/settings.py has the numbers):

- old versions of saves (PieceRevision): every piece keeps its newest KEEP_VERSIONS and everything replaced in
  the last KEEP_DAYS. History counts too: a store whose saves and history together pass its quota lets its oldest
  versions go sooner, but never the newest KEEP_VERSIONS (and a save is never refused because of history).
- asks to join and add-me codes a day after they ran out, and rooms closed that long.

Current saves, worlds, members and players are never deleted here, nor the old server's `legacy` tables.
Runs in a thread of its own, started by a request (maybe_tidy), so nobody waits for it."""

import logging
import threading
import time
from datetime import timedelta

from django.conf import settings
from django.db import connection
from django.db.models import F, Sum, Window
from django.db.models.functions import RowNumber
from django.utils import timezone

from accounts.models import LinkRequest
from friends.models import Ask
from worlds.models import World
from worlds.rooms import close_idle_rooms

from .models import PieceRevision, Store

log = logging.getLogger(__name__)
_last = None


def _spare(rows):
    """Those of `rows` that aren't among their piece's newest KEEP_VERSIONS, oldest first."""
    nth = Window(RowNumber(), partition_by=F("piece_id"), order_by=F("rev").desc())
    return rows.annotate(nth=nth).filter(nth__gt=settings.KEEP_VERSIONS).order_by("archived_at", "id")


def _delete(ids):
    for i in range(0, len(ids), 500):
        PieceRevision.objects.filter(pk__in=ids[i : i + 500]).delete()
    return len(ids)


def tidy_history(now):
    old = now - timedelta(days=settings.KEEP_DAYS)
    # (filtered here, not in the query: the window must count a piece's newer versions too)
    n = _delete([pk for pk, at in _spare(PieceRevision.objects.all()).values_list("pk", "archived_at") if at < old])
    totals = PieceRevision.objects.values("piece__store").annotate(n=Sum("size")).values_list("piece__store", "n").order_by()
    for store_id, history in list(totals):
        store = Store.objects.get(pk=store_id)
        over = store.size + history - (settings.WORLD_QUOTA_BYTES if store.world_id else settings.PLAYER_QUOTA_BYTES)
        ids = []
        for pk, size in _spare(PieceRevision.objects.filter(piece__store=store)).values_list("pk", "size") if over > 0 else ():
            if over <= 0:
                break
            ids.append(pk)
            over -= size
        n += _delete(ids)
    return n


def tidy():
    now = timezone.now()
    day_ago = now - timedelta(days=1)
    close_idle_rooms()
    counts = {
        "versions": tidy_history(now),
        "asks": Ask.objects.filter(created_at__lt=day_ago).delete()[0],
        "codes": LinkRequest.objects.filter(expires_at__lt=day_ago).delete()[0],
        "rooms": World.all_objects.filter(persistent=False, store=None, archived_at__lt=day_ago).delete()[0],
    }
    log.info("tidy: %s", counts)
    return counts


def maybe_tidy():
    global _last
    if not settings.TIDY_EVERY_SECS or (_last is not None and time.monotonic() - _last < settings.TIDY_EVERY_SECS):
        return
    _last = time.monotonic()

    def run():
        try:
            tidy()
        except Exception:
            log.exception("tidy failed; tried again tomorrow")
        finally:
            connection.close()

    threading.Thread(target=run, name="tidy", daemon=True).start()
