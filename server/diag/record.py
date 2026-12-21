"""Writing debug events. Never in the way: a call only puts a row on a bounded queue; one of the database
pool's threads (fold/pool.py) writes it later. Rate limited, pruned, and a failure is printed and dropped."""

import json
import re
import sys
import threading
import time
from collections import deque
from datetime import timedelta

from django.conf import settings
from django.utils import timezone

from .redact import clean, redact

_JOIN = re.compile(r"[a-z0-9-]{4,24}")
_ID = re.compile(r"[0-9a-fA-F-]{8,36}")

_lock = threading.Lock()
_queue = deque(maxlen=2000)
_scheduled = False
_written = 0
_pruned_at = 0.0
local = threading.local()  # .writing: this thread is writing events (its own logging is not recorded)
_buckets = {}  # source -> [tokens, at]
dropped = 0

# source -> (burst, per second)
RATES = {"server": (400, 20), "client": (400, 10)}


def reset():
    """Tests."""
    global dropped, _scheduled, _written, _pruned_at
    with _lock:
        _queue.clear()
        _buckets.clear()
        dropped, _scheduled, _written, _pruned_at = 0, False, 0, 0.0


def _allow(source):
    global dropped
    burst, rate = RATES[source]
    now = time.monotonic()
    with _lock:
        b = _buckets.setdefault(source, [burst, now])
        b[0] = min(burst, b[0] + (now - b[1]) * rate)
        b[1] = now
        if b[0] < 1:
            dropped += 1
            return False
        b[0] -= 1
        return True


def release():
    try:
        from fold.urls import BUILD

        return str(BUILD.get("sha") or "")[:12]
    except Exception:  # noqa: BLE001 - urls not loadable yet
        return ""


def join_id(value):
    return value if isinstance(value, str) and _JOIN.fullmatch(value) else ""


def _id(value):
    value = str(value) if value else ""
    return value if _ID.fullmatch(value) else ""


def add(kind, level="info", *, source="server", at=None, player=None, device=None, world=None, join=None,
        detail=None, max_bytes=3000):
    """Queue one event. Safe from any thread and from the event loop; never raises."""
    try:
        if getattr(local, "writing", False) or not _allow(source):
            return False
        detail = clean(detail or {}, max_len=1500)
        if len(json.dumps(detail, default=str)) > max_bytes:
            detail = {"cut": redact(json.dumps(detail, default=str))[:max_bytes - 100]}
        _queue.append(dict(
            kind=redact(str(kind))[:60], level=str(level)[:8].lower(), source=source, at=at or timezone.now(),
            player=_id(player), device=_id(device), world=_id(world), join=join_id(join), detail=detail,
            release=release(),
        ))
        _schedule()
        return True
    except Exception as e:  # noqa: BLE001 - logging must never break what it logs
        print(f"debug log: not recorded ({type(e).__name__})", file=sys.stderr)
        return False


def _schedule():
    global _scheduled
    if not settings.DEBUG_LOG_BACKGROUND:
        return
    with _lock:
        if _scheduled:
            return
        _scheduled = True
    try:
        from fold.pool import submit

        submit(_drain)
    except Exception:  # noqa: BLE001 - shutting down
        _scheduled = False


def _drain():
    """On a pool thread."""
    global _scheduled
    from django.db import close_old_connections

    with _lock:
        _scheduled = False
    try:
        close_old_connections()
        flush()
    finally:
        close_old_connections()


def flush():
    """Write what's queued, on this thread."""
    global _written, _pruned_at
    from .models import DebugEvent

    local.writing = True
    try:
        while _queue:
            rows = []
            while _queue and len(rows) < 200:
                rows.append(DebugEvent(**_queue.popleft()))
            DebugEvent.objects.bulk_create(rows)
            _written += len(rows)
        if _written >= 500 or time.monotonic() - _pruned_at > 600:
            _written, _pruned_at = 0, time.monotonic()
            prune()
    except Exception as e:  # noqa: BLE001 - a full or missing database: drop, say so on stdout
        print(f"debug log: not saved ({type(e).__name__}: {redact(str(e))[:200]})", file=sys.stderr)
    finally:
        local.writing = False


def prune():
    """Keep DEBUG_LOG_DAYS days, and at most DEBUG_LOG_MAX_ROWS rows from each source (so a chatty phone can't
    push the server's own events out)."""
    from .models import DebugEvent

    DebugEvent.objects.filter(at__lt=timezone.now() - timedelta(days=settings.DEBUG_LOG_DAYS)).delete()
    for source in RATES:
        rows = DebugEvent.objects.filter(source=source)
        edge = rows.order_by("-id").values_list("id", flat=True)[settings.DEBUG_LOG_MAX_ROWS:][:1]
        if edge:
            rows.filter(id__lte=edge[0]).delete()
