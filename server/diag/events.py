"""event('invite.redeem', player=…, world=…, ok=True): one step worth seeing when a join fails. Goes through
Django logging (the "fold.join" logger), so it is in Heroku's log and in the debug table."""

import logging
import time

log = logging.getLogger("fold.join")

_seen = {}


def event(kind, level=logging.INFO, *, player=None, device=None, world=None, join=None, **detail):
    who = {k: str(v) for k, v in (("player", player), ("device", device), ("world", world), ("join", join)) if v}
    line = " ".join(f"{k}={v}" for k, v in {**who, **detail}.items())
    log.log(level, "%s %s", kind, line, extra={"fa": {"kind": kind, **who, "detail": detail}})


def once(key, secs=5.0):
    """True at most once per `secs` for a key: for things that can repeat many times a second."""
    now = time.monotonic()
    if now - _seen.get(key, -1e9) < secs:
        return False
    if len(_seen) > 2000:
        _seen.clear()
    _seen[key] = now
    return True
