"""Players and devices over HTTP: start a new player, sign a device in with the player code, the "add me"
flow, the player's own profile, code and devices (docs/online.md, "Players and devices")."""

import re
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from fold.api import ApiError, api, bad, clean_text, client_ip, iso, not_found, rate_limit
from worlds import presence

from . import codes
from .models import Device, LinkRequest, Player, hash_secret, new_token
from .names import COLOR_RE, ICON_RE, NAME_MAX


def player_json(p):
    return {"id": str(p.id), "name": p.name, "color": p.color, "icon": p.icon, "created": iso(p.created_at)}


def device_json(d, current=None):
    return {"id": str(d.id), "label": d.label, "created": iso(d.created_at), "last_seen": iso(d.last_seen),
            "current": current is not None and d.pk == current.pk}


def signed_in(player, device, token):
    return {"player": player_json(player), "device": device_json(device, device), "token": token,
            "code": player.code}


def label_of(data):
    label = data.get("label", "")
    return clean_text(label, "label", 40, min_len=0) if label else ""


def new_device(player, label):
    if player.devices.filter(archived_at__isnull=True).count() >= settings.MAX_DEVICES:
        raise ApiError(409, "too_many_devices", f"a player can have {settings.MAX_DEVICES} devices: remove one first")
    return Device.create(player, label)


@api("POST", auth=False)
def create_player(request):
    rate_limit("newplayer", client_ip(request), settings.RATE_NEW_PLAYERS)
    name = clean_text(request.data["name"], "name", NAME_MAX) if request.data.get("name") else None
    with transaction.atomic():
        player = Player.create(name)
        device, token = Device.create(player, label_of(request.data))
    return signed_in(player, device, token), 201


@api("POST", auth=False)
def sign_in(request):
    rate_limit("code", client_ip(request), settings.RATE_CODES)
    code = codes.normalize(request.data.get("code"), codes.PLAYER_WORDS)
    player = Player.objects.filter(code=code).first() if code else None
    if player is None:
        raise not_found("code_invalid", "that player code isn't right (or a newer one replaced it)")
    device, token = new_device(player, label_of(request.data))
    return signed_in(player, device, token)


@api("POST", auth=False)
def sign_in_peek(request):
    """Whose player code this is, before signing in with it ("Play as Ann on this computer?")."""
    rate_limit("code", client_ip(request), settings.RATE_CODES)
    code = codes.normalize(request.data.get("code"), codes.PLAYER_WORDS)
    player = Player.objects.filter(code=code).first() if code else None
    if player is None:
        raise not_found("code_invalid", "that player code isn't right (or a newer one replaced it)")
    return {"player": player_json(player)}


@api("GET", "PATCH")
def me(request):
    p = request.player
    if request.method == "PATCH":
        d, fields = request.data, []
        if "name" in d:
            p.name = clean_text(d["name"], "name", NAME_MAX)
            fields.append("name")
        if "color" in d:
            if not isinstance(d["color"], str) or not re.match(COLOR_RE, d["color"]):
                raise bad("color must be like #2e86ab")
            p.color = d["color"]
            fields.append("color")
        if "icon" in d:
            if not isinstance(d["icon"], str) or not re.match(ICON_RE, d["icon"]):
                raise bad("icon must be 1-24 of a-z, 0-9 and -")
            p.icon = d["icon"]
            fields.append("icon")
        for flag in ("auto_friends", "show_presence"):
            if flag in d:
                if not isinstance(d[flag], bool):
                    raise bad(f"{flag} must be true or false")
                setattr(p, flag, d[flag])
                fields.append(flag)
        if fields:
            p.save(update_fields=fields)
            if "show_presence" in fields:
                for fid in tell_friends_all(p):
                    presence.to_player(fid, {"t": "friends"})
            presence.update_player(p.id, name=p.name, color=p.color, icon=p.icon)
            presence.to_player(p.id, {"t": "me", "player": player_json(p)})
    return {"player": player_json(p), "device": device_json(request.device, request.device),
            "settings": {"auto_friends": p.auto_friends, "show_presence": p.show_presence},
            "ice_servers": settings.ICE_SERVERS, "lease_secs": settings.LEASE_SECS}


def tell_friends_all(p):
    """Everyone who has p as a friend (presence shown or hidden: either way their list changes)."""
    from friends.models import Friend

    return Friend.objects.filter(friend=p, removed_at__isnull=True).values_list("player_id", flat=True)


@api("GET", "POST")
def my_code(request):
    p = request.player
    if request.method == "POST":
        p.new_code()
    return {"code": p.code, "issued": iso(p.code_issued_at)}


@api("GET", "POST")
def my_friend_code(request):
    """The safe code: lets someone add this player as a friend and nothing else."""
    p = request.player
    code = p.ensure_friend_code(new=request.method == "POST")
    return {"code": code, "issued": iso(p.friend_code_issued_at)}


@api("GET")
def my_devices(request):
    rows = request.player.devices.filter(archived_at__isnull=True)
    return {"devices": [device_json(d, request.device) for d in rows]}


@api("PATCH", "DELETE")
def my_device(request, device_id):
    d = request.player.devices.filter(archived_at__isnull=True, id=device_id).first()
    if d is None:
        raise not_found()
    if request.method == "PATCH":
        d.label = label_of(request.data)
        d.save(update_fields=["label"])
        return {"device": device_json(d, request.device)}
    d.archive()  # signed out: its token stops working; staff can restore it
    presence.sign_out(d.id)
    return {"ok": True}


# ---------------------------------------------------------------- "add me": a new device asks to join


@api("POST", auth=False)
def link_start(request):
    rate_limit("newplayer", client_ip(request), settings.RATE_NEW_PLAYERS)
    now = timezone.now()
    while True:
        code = codes.make(codes.LINK_WORDS)
        if not LinkRequest.objects.filter(code=code, expires_at__gt=now).exists():
            break
    secret = new_token()
    req = LinkRequest.objects.create(code=code, secret_hash=hash_secret(secret), label=label_of(request.data),
                                     expires_at=now + timedelta(seconds=settings.LINK_REQUEST_SECS))
    return {"code": req.code, "secret": secret, "expires": iso(req.expires_at),
            "ttl": settings.LINK_REQUEST_SECS}, 201


@api("POST", auth=False)
def link_poll(request):
    rate_limit("linkpoll", client_ip(request), settings.RATE_LINK_POLL)
    secret = request.data.get("secret")
    req = LinkRequest.objects.filter(secret_hash=hash_secret(secret)).first() if isinstance(secret, str) else None
    if req is None or req.device_id or (req.expired and not req.approved_at):
        raise not_found("code_expired", "this request expired or was already used: start again")
    if not req.approved_at:
        return {"status": "waiting", "ttl": round((req.expires_at - timezone.now()).total_seconds())}
    with transaction.atomic():
        req = LinkRequest.objects.select_for_update().get(pk=req.pk)
        if req.device_id:
            raise not_found("code_expired", "already used")
        player = req.approved_player
        device, token = new_device(player, req.label)
        req.device = device
        req.save(update_fields=["device"])
    return {"status": "approved", **signed_in(player, device, token)}


@api("POST")
def link_approve(request):
    rate_limit("code", client_ip(request), settings.RATE_CODES)
    rate_limit("codedev", request.device.pk, settings.RATE_CODES)
    code = codes.normalize(request.data.get("code"), codes.LINK_WORDS)
    now = timezone.now()
    with transaction.atomic():
        req = (LinkRequest.objects.select_for_update()
               .filter(code=code, expires_at__gt=now, approved_at__isnull=True).first()) if code else None
        if req is None:
            raise not_found("code_invalid", "that code isn't right or has expired")
        req.approved_player, req.approved_at = request.player, now
        req.save(update_fields=["approved_player", "approved_at"])
    return {"ok": True, "label": req.label}
