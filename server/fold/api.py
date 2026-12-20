"""The HTTP API the phones use (docs/online.md, "HTTP API"). JSON in, JSON out; no logins:
an account is just its id."""

import json
import re

from django.conf import settings
from django.core.cache import cache
from django.core.exceptions import RequestDataTooBig
from django.db import transaction
from django.db.models import Sum
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt

import games
from accounts.models import Device
from accounts.names import clean_name
from saves.models import CloudSave
from saves.services import store_save
from servers.models import GameServer, Membership
from servers.relay import WORKER_KEY, online_key

SLOT_RE = re.compile(r"^[^\/\s]{1,120}$")  # no slashes or spaces
GAME_RE = re.compile(r"^[a-z0-9-]{1,40}$")


def iso(dt):
    return dt.isoformat().replace("+00:00", "Z") if dt else None


def error(status, message):
    return JsonResponse({"error": message}, status=status)


def not_found():
    return error(404, "not found")


def read_json(request):
    """The request's JSON body, or a JsonResponse error."""
    try:
        body = request.body
    except RequestDataTooBig:
        return error(413, "too big")
    if not body:
        return {}
    try:
        return json.loads(body)
    except ValueError:
        return error(400, "body must be JSON")


def methods(*allowed):
    def wrap(view):
        @csrf_exempt
        def inner(request, *args, **kwargs):
            if request.method not in allowed:
                return error(405, "method not allowed")
            return view(request, *args, **kwargs)

        inner.__name__ = view.__name__
        return inner

    return wrap


def device_json(d):
    return {"id": str(d.id), "name": d.name, "prefs": d.prefs, "created": iso(d.created_at)}


def get_device(device_id):
    return Device.objects.filter(id=device_id).first()


@methods("GET")
def health(request):
    return JsonResponse({"ok": True, "worker": cache.get(WORKER_KEY) is not None})


@methods("POST")
def devices(request):
    body = read_json(request)
    if isinstance(body, JsonResponse):
        return body
    device = Device.objects.create(last_seen=timezone.now())
    return JsonResponse(device_json(device), status=201)


@methods("GET", "PATCH")
def device(request, device_id):
    d = get_device(device_id)
    if d is None:
        return not_found()
    if request.method == "GET":
        d.last_seen = timezone.now()
        d.save(update_fields=["last_seen"])
        return JsonResponse(device_json(d))
    body = read_json(request)
    if isinstance(body, JsonResponse):
        return body
    if not isinstance(body, dict):
        return error(400, "body must be an object")
    fields = ["last_seen"]
    if "name" in body:
        try:
            d.name = clean_name(body["name"])
        except ValueError as e:
            return error(400, str(e))
        fields.append("name")
    if "prefs" in body:
        prefs = body["prefs"]
        if not isinstance(prefs, dict):
            return error(400, "prefs must be an object")
        if len(json.dumps(prefs)) > settings.PREFS_MAX_BYTES:
            return error(413, "prefs too big")
        d.prefs = prefs
        fields.append("prefs")
    d.last_seen = timezone.now()
    d.save(update_fields=fields)
    return JsonResponse(device_json(d))


@methods("GET")
def saves_list(request, device_id):
    d = get_device(device_id)
    if d is None:
        return not_found()
    rows = CloudSave.objects.filter(device=d).order_by("game", "slot")
    # ?game=<id>&prefix=<slot start>: just those (a world backed up in parts: "wb:<world>")
    if request.GET.get("game"):
        rows = rows.filter(game=request.GET["game"])
    if request.GET.get("prefix"):
        rows = rows.filter(slot__startswith=request.GET["prefix"])
    return JsonResponse(
        [{"game": s.game, "slot": s.slot, "version": s.version, "updated": iso(s.updated_at), "size": s.size} for s in rows],
        safe=False,
    )


@methods("GET", "PUT")
def save(request, device_id, game, slot):
    d = get_device(device_id)
    if d is None:
        return not_found()
    if not GAME_RE.match(game) or not SLOT_RE.match(slot):
        return error(400, "bad game or slot")
    if request.method == "GET":
        s = CloudSave.objects.filter(device=d, game=game, slot=slot).first()
        if s is None:
            return not_found()
        return JsonResponse({"data": s.data, "version": s.version, "updated": iso(s.updated_at)})
    if int(request.headers.get("Content-Length") or 0) > settings.DATA_UPLOAD_MAX_MEMORY_SIZE:
        return error(413, "save too big (5 MB at most)")
    body = read_json(request)
    if isinstance(body, JsonResponse):
        return body
    if not isinstance(body, dict) or "data" not in body:
        return error(400, "body must be { data, version }")
    version = body.get("version", 0)
    if isinstance(version, bool) or not isinstance(version, int):
        return error(400, "version must be a whole number")
    if len(json.dumps(body["data"], separators=(",", ":"))) > settings.SAVE_MAX_BYTES:
        return error(413, "save too big (5 MB at most)")
    size = len(json.dumps(body["data"], separators=(",", ":")))
    used = CloudSave.objects.filter(device=d).exclude(game=game, slot=slot).aggregate(n=Sum("size"))["n"] or 0
    if used + size > settings.DEVICE_SAVES_MAX_BYTES:
        return error(413, "cloud storage full")
    s = store_save(d, game, slot, body["data"], version)
    Device.objects.filter(id=d.id).update(last_seen=timezone.now())
    return JsonResponse({"updated": iso(s.updated_at)})


@methods("GET")
def device_servers(request, device_id):
    d = get_device(device_id)
    if d is None:
        return not_found()
    rows = (
        Membership.objects.filter(device=d, server__archived_at__isnull=True)
        .select_related("server__owner")
        .order_by("-last_joined")
    )
    return JsonResponse(
        [
            {
                "id": str(m.server.id),
                "game": m.server.game,
                "name": m.server.name,
                "owner_name": m.server.owner.name,
                "last_joined": iso(m.last_joined),
            }
            for m in rows
        ],
        safe=False,
    )


@methods("POST")
def servers(request):
    body = read_json(request)
    if isinstance(body, JsonResponse):
        return body
    if not isinstance(body, dict):
        return error(400, "body must be an object")
    owner = None
    try:
        owner = get_device(body.get("device"))
    except Exception:  # not a UUID
        owner = None
    if owner is None:
        return error(404, "unknown device")
    module = games.get(body.get("game"))
    if module is None:
        return error(400, "this game can't be played online")
    try:
        server_settings = module.clean_settings(body.get("settings"))
        name = clean_server_name(body.get("name")) if body.get("name") else module.default_server_name(owner.name)
    except ValueError as e:
        return error(400, str(e))
    now = timezone.now()
    with transaction.atomic():
        gs = GameServer.objects.create(game=module.ID, name=name, owner=owner, settings=server_settings)
        Membership.objects.create(server=gs, device=owner, last_joined=now)
    return JsonResponse(
        {
            "id": str(gs.id),
            "game": gs.game,
            "name": gs.name,
            "owner": str(owner.id),
            "created": iso(gs.created_at),
            "ws": f"/ws/play/{gs.id}/",
        },
        status=201,
    )


def clean_server_name(value):
    if not isinstance(value, str):
        raise ValueError("name must be text")
    name = " ".join("".join(ch for ch in value if ch.isprintable()).split())
    if not 1 <= len(name) <= 40:
        raise ValueError("name must be 1 to 40 characters")
    return name


@methods("GET")
def server(request, server_id):
    gs = GameServer.objects.filter(id=server_id).select_related("owner").first()
    if gs is None:
        return not_found()
    return JsonResponse(
        {
            "id": str(gs.id),
            "game": gs.game,
            "name": gs.name,
            "owner_name": gs.owner.name,
            "online": cache.get(online_key(gs.id), []),
            "created": iso(gs.created_at),
        }
    )
