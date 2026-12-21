"""What every API view shares: the @api decorator (methods, device-token auth, rate limits, JSON body,
errors as {"error": code, "message"}), the client's IP, time formatting and input checks.
Error codes are part of the client contract: docs/online.md ("Errors")."""

import functools
import json
import re
import time

from django.conf import settings
from django.core.cache import cache
from django.core.exceptions import RequestDataTooBig
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt

GAME_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,39}$")


class ApiError(Exception):
    def __init__(self, status, code, message="", **extra):
        super().__init__(message or code)
        self.status, self.code, self.message, self.extra = status, code, message or code.replace("_", " "), extra

    def response(self):
        resp = JsonResponse({"error": self.code, "message": self.message, **self.extra}, status=self.status)
        if "retry_after" in self.extra:
            resp.headers["Retry-After"] = str(self.extra["retry_after"])
        return resp


def bad(message, code="bad_request"):
    return ApiError(400, code, message)


def not_found(code="not_found", message=""):
    return ApiError(404, code, message)


def iso(dt):
    return dt.isoformat(timespec="milliseconds").replace("+00:00", "Z") if dt else None


def client_ip(request):
    """Heroku's router appends the real client address last to X-Forwarded-For (earlier entries come
    from the client and can't be trusted). Elsewhere: the socket's address."""
    if settings.ON_HEROKU:
        forwarded = request.headers.get("X-Forwarded-For", "")
        if forwarded:
            return forwarded.split(",")[-1].strip()
    return request.META.get("REMOTE_ADDR", "?")


def rate_limit(name, ident, limit):
    """Fixed-window counter in the cache. Raises 429 rate_limited with retry_after (seconds)."""
    count, per = limit
    window = int(time.time() // per)
    key = f"rl:{name}:{ident}:{window}"
    cache.add(key, 0, per + 1)
    try:
        n = cache.incr(key)
    except ValueError:  # evicted between add and incr
        cache.set(key, 1, per + 1)
        n = 1
    if n > count:
        retry = max(1, int((window + 1) * per - time.time()) + 1)
        raise ApiError(429, "rate_limited", "too many requests, try again soon", retry_after=retry)


def bearer_token(request):
    header = request.headers.get("Authorization", "")
    if header[:7].lower() == "bearer ":
        return header[7:].strip()
    return None


def authenticate(token):
    """The active device for a token (with its active player), or None."""
    from accounts.models import Device, hash_secret

    if not token or len(token) > 200:
        return None
    device = (
        Device.objects.select_related("player")
        .filter(token_hash=hash_secret(token), player__archived_at__isnull=True)
        .first()
    )
    if device is None:
        return None
    now = timezone.now()
    if (now - device.last_seen).total_seconds() > 60:  # keep writes rare
        type(device).objects.filter(pk=device.pk).update(last_seen=now)
        type(device.player).objects.filter(pk=device.player_id).update(last_seen=now)
    return device


def read_body(request):
    if request.method in ("GET", "DELETE"):
        return {}
    try:
        body = request.body
    except RequestDataTooBig:
        raise ApiError(413, "too_big", "request too big") from None
    if not body:
        return {}
    try:
        data = json.loads(body)
    except ValueError:
        raise bad("body must be JSON") from None
    if not isinstance(data, dict):
        raise bad("body must be a JSON object")
    return data


def api(*methods, auth=True):
    """Wrap a view: allowed methods, auth (request.device, request.player), request.data, errors as JSON."""

    def wrap(view):
        @csrf_exempt
        @functools.wraps(view)
        def inner(request, *args, **kwargs):
            try:
                if request.method not in methods:
                    raise ApiError(405, "method_not_allowed")
                request.device = request.player = None
                if auth:
                    device = authenticate(bearer_token(request))
                    if device is None:
                        raise ApiError(401, "unauthorized", "sign in again: this device's token is unknown")
                    request.device, request.player = device, device.player
                    rate_limit("dev", device.pk, settings.RATE_DEVICE)
                request.data = read_body(request)
                result = view(request, *args, **kwargs)
            except ApiError as e:
                return e.response()
            if isinstance(result, tuple):
                body, status = result
                return JsonResponse(body, status=status, safe=False)
            if isinstance(result, dict | list):
                return JsonResponse(result, safe=False)
            return result

        return inner

    return wrap


def clean_text(value, field, max_len, min_len=1):
    if not isinstance(value, str):
        raise bad(f"{field} must be text")
    text = " ".join("".join(ch for ch in value if ch.isprintable()).split())
    if not min_len <= len(text) <= max_len:
        raise bad(f"{field} must be {min_len} to {max_len} characters")
    return text


def check_game(game):
    if not isinstance(game, str) or not GAME_RE.match(game):
        raise bad("game must be a game id like 'cragmoor' or 'platform'")
    return game
