"""The debug log over HTTP (server/AGENTS.md, "The debug log"):
POST /api/debug/log      a phone's queued events (kit/clientlog.js). No sign-in needed (a join can fail before
                         there is one); rate limited per IP and size capped.
GET  /api/debug/events   recent events, only with the X-Debug-Key header; anything else is a plain 404.
GET  /api/debug          a page to read them on a phone (paste the key there; it is never put in a URL)."""

import hashlib
import hmac
from datetime import timedelta

from django.conf import settings
from django.http import HttpResponse, HttpResponseNotFound, JsonResponse
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from django.views.decorators.csrf import csrf_exempt

from fold.api import ApiError, api, authenticate, bad, bearer_token, client_ip, iso, rate_limit

from . import record
from .models import DebugEvent

MAX_BODY = 40 * 1024
MAX_EVENTS = 50
CONTEXT = ("kit", "sha", "platform", "standalone", "online", "visible")
LEVELS = {"info", "warning", "error"}


@api("POST", auth=False)
def ingest(request):
    rate_limit("debuglog", client_ip(request), settings.RATE_DEBUG_LOG)
    if len(request.body) > MAX_BODY:
        raise ApiError(413, "too_big", "too many events at once")
    events = request.data.get("events")
    if not isinstance(events, list) or len(events) > MAX_EVENTS:
        raise bad(f"events must be a list of up to {MAX_EVENTS}")
    device = authenticate(bearer_token(request))
    context = {k: request.data[k] for k in CONTEXT if isinstance(request.data.get(k), str | bool | int)}
    now, kept = timezone.now(), 0
    for e in events:
        if not isinstance(e, dict) or not isinstance(e.get("kind"), str):
            continue
        detail = e.get("detail") if isinstance(e.get("detail"), dict) else {}
        # the phone's clock can be wrong: keep when it happened relative to when it was sent
        ago = e.get("ago")
        at = now - timedelta(seconds=min(max(ago, 0), 14 * 86400)) if isinstance(ago, int | float) else now
        kept += record.add(
            e["kind"], e.get("level") if e.get("level") in LEVELS else "info", source="client", at=at,
            player=device.player_id if device else None, device=device.pk if device else None,
            world=e.get("world"), join=e.get("join"), detail={**detail, **context}, max_bytes=1500,
        )
    return {"ok": True, "kept": kept}


# ---------------------------------------------------------------- reading it


def read_keys():
    """What opens the log: the DEBUG_LOG_KEY config var if one is set, or a read-only key derived from
    DJANGO_SECRET_KEY (none when that is the development default). Never DJANGO_SECRET_KEY itself: whoever reads
    logs shouldn't need, or paste anywhere, the secret that signs everything."""
    keys = [settings.DEBUG_LOG_KEY] if len(settings.DEBUG_LOG_KEY) >= 16 else []
    secret = settings.SECRET_KEY
    if secret and secret != "dev-only-not-secret":
        keys.append(derived_key(secret))
    return keys


def derived_key(secret):
    return hmac.new(secret.encode(), b"fold-arcade debug log", hashlib.sha256).hexdigest()


def allowed(request):
    given = request.headers.get("X-Debug-Key", "").encode("utf-8", "replace")
    ok = False
    for key in read_keys():
        ok = hmac.compare_digest(given, key.encode()) or ok  # every key compared, whatever matched
    return bool(given) and ok


def row(e):
    return {"id": e.pk, "at": iso(e.at), "source": e.source, "level": e.level, "kind": e.kind, "player": e.player,
            "device": e.device, "world": e.world, "join": e.join, "release": e.release, "detail": e.detail}


@csrf_exempt
def events(request):
    try:
        rate_limit("debugread", client_ip(request), (60, 60))
    except ApiError:
        return HttpResponseNotFound()
    if request.method != "GET" or not allowed(request):
        return HttpResponseNotFound()
    q, rows = request.GET, DebugEvent.objects.all()
    try:
        limit = min(max(int(q.get("limit", "500")), 1), 3000)
        minutes = int(q["minutes"]) if q.get("minutes") else None
    except ValueError:
        return JsonResponse({"error": "bad_request", "message": "limit and minutes are numbers"}, status=400)
    if minutes:
        rows = rows.filter(at__gte=timezone.now() - timedelta(minutes=min(minutes, 14 * 1440)))
    for name, op in (("since", "at__gte"), ("until", "at__lte")):
        when = parse_datetime(q.get(name, ""))
        if when:
            rows = rows.filter(**{op: when})
    for name in ("world", "player", "device", "join", "source", "level"):
        if q.get(name):
            rows = rows.filter(**{f"{name}__startswith": q[name].strip()[:36]})
    if q.get("kind"):
        rows = rows.filter(kind__startswith=q["kind"][:60])
    found = list(rows.order_by("-at", "-id")[:limit])
    response = JsonResponse({"events": [row(e) for e in reversed(found)], "more": len(found) == limit,
                             "dropped": record.dropped})
    response.headers["Cache-Control"] = "no-store"
    return response


PAGE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Debug log</title><link rel="stylesheet" href="/api/debug/page.css"></head>
<body><h1>Debug log</h1>
<p>The key is the DEBUG_LOG_KEY config var, or the read-only key made from the server's secret. Not the secret itself.</p>
<form id="f" method="dialog" autocomplete="off">
<label>Key <input id="key" type="password" required></label>
<label>Last minutes <input id="minutes" inputmode="numeric" value="120"></label>
<label>Join id <input id="join"></label>
<label>World id <input id="world"></label>
<label>Player id <input id="player"></label>
<button id="show" type="submit">Show</button> <button id="copy" type="button">Copy all</button>
</form><p id="note"></p><pre id="out"></pre><script src="/api/debug/page.js"></script></body></html>
"""

CSS = """body{font:15px system-ui,sans-serif;margin:12px}label{display:block;margin:6px 0}
input{font:inherit;width:100%;box-sizing:border-box;padding:8px}button{font:inherit;padding:10px 18px}
pre{white-space:pre-wrap;word-break:break-all;font:12px ui-monospace,monospace}
"""

JS = """const $ = (id) => document.getElementById(id);
$('f').addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = new URLSearchParams({ limit: 1500 });
  for (const n of ['minutes', 'join', 'world', 'player']) if ($(n).value.trim()) q.set(n, $(n).value.trim());
  $('note').textContent = 'Reading...';
  const r = await fetch('/api/debug/events?' + q, { headers: { 'X-Debug-Key': $('key').value.trim() } });
  if (!r.ok) { $('note').textContent = 'Nothing there: check the key.'; $('out').textContent = ''; return; }
  const a = await r.json();
  const short = (s) => (s ? s.slice(0, 8) : '-');
  $('out').textContent = a.events.map((x) => `${x.at.slice(5, 23)} ${x.source === 'client' ? 'phone ' : 'server'} ${x.level === 'info' ? '' : x.level.toUpperCase() + ' '}${x.kind} p=${short(x.player)} d=${short(x.device)} w=${short(x.world)} j=${x.join || '-'} ${x.release} ${JSON.stringify(x.detail)}`).join('\\n');
  $('note').textContent = a.events.length + ' events' + (a.more ? ' (there are older ones)' : '');
});
$('copy').addEventListener('click', () => navigator.clipboard.writeText($('out').textContent).then(() => { $('note').textContent = 'Copied'; }));
"""


def static(body, kind):
    def view(request):
        if not read_keys():
            return HttpResponseNotFound()
        return HttpResponse(body, content_type=f"{kind}; charset=utf-8", headers={"Cache-Control": "no-store"})

    return view


page = static(PAGE, "text/html")
script = static(JS, "text/javascript")
style = static(CSS, "text/css")
