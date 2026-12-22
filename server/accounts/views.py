"""Players and devices over HTTP: start a new player, sign a device in with the player code, the "add me"
flow, the player's own profile, code and devices (docs/online.md, "Players and devices")."""

import re

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from fold.api import ApiError, api, bad, clean_text, client_ip, iso, not_found, rate_limit
from worlds import presence

from . import codes
from .models import Device, Player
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
            "lease_secs": settings.LEASE_SECS}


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


# ---------------------------------------------------------------- gone, answered for apps still open on an older version


@api("POST", auth=False)
def link_retired(request):
    """The three-word "add me" code: a new device signs in with the private code instead."""
    raise ApiError(410, "retired", "this kind of code is gone: sign in with your private code (Settings, Your player)")
