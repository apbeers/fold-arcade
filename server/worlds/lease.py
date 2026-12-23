"""The host lease: which device hosts a world's online play. Every change is one conditional UPDATE
(compare-and-set), so when several members claim at once exactly one wins, on Postgres and SQLite alike.
Timing (server/API.md, "Hosting"): the host renews every LEASE_SECS/3; a lease not renewed for LEASE_SECS
lapses and any present member may claim it; a leaving host hands over or releases. A host whose device leaves
the world (its socket closed) keeps the lease only HOST_GONE_SECS more."""

from django.db.models import Case, F, Q, When
from django.utils import timezone

from diag.events import event, once

from . import presence
from .models import World, lease_seconds


def host_json(world, now=None):
    """The current host, or None when nobody holds a valid lease."""
    now = now or timezone.now()
    if not world.lease_valid(now):
        return None
    device = world.host_device
    return {
        "device": str(device.id),
        "player": str(device.player_id),
        "name": device.player.name,
        "epoch": world.host_epoch,
        "until": world.lease_until.isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        "ttl": round((world.lease_until - now).total_seconds(), 3),
    }


def reload(world):
    return World.objects.select_related("host_device__player").get(pk=world.pk)


def announce(world):
    presence.to_world(world.id, {"t": "host", "world": str(world.id), "host": host_json(world), "epoch": world.host_epoch})


def claim(world, device):
    """Become host if nobody holds a valid lease (or this device already does). Returns (won, world)."""
    now = timezone.now()
    changed = World.objects.filter(pk=world.pk).filter(
        Q(host_device__isnull=True) | Q(lease_until__isnull=True) | Q(lease_until__lte=now) | Q(host_device=device)
    ).update(
        host_epoch=Case(When(host_device=device, then=F("host_epoch")), default=F("host_epoch") + 1),
        host_device=device,
        lease_until=now + lease_seconds(),
    )
    fresh = reload(world)
    if changed and fresh.host_epoch != world.host_epoch:
        event("host.claimed", world=world.pk, device=device.pk, player=device.player_id, epoch=fresh.host_epoch)
        announce(fresh)
    elif not changed and once(("taken", world.pk, device.pk), 3):
        event("host.taken", world=world.pk, device=device.pk, player=device.player_id, epoch=fresh.host_epoch,
              holder=str(fresh.host_device_id or ""))
    return bool(changed), fresh


def renew(world, device, epoch):
    """Extend the lease. Only the current host with the epoch it won can. Returns the world or None."""
    changed = World.objects.filter(pk=world.pk, host_device=device, host_epoch=epoch).update(
        lease_until=timezone.now() + lease_seconds()
    )
    if not changed:
        event("host.lost", world=world.pk, device=device.pk, player=device.player_id, epoch=epoch)
    return reload(world) if changed else None


def release(world, device, epoch, to_device=None):
    """The host leaves: hand the lease straight to `to_device` (a present member) or free it for a claim."""
    base = World.objects.filter(pk=world.pk, host_device=device, host_epoch=epoch)
    if to_device is not None:
        changed = base.update(host_device=to_device, host_epoch=F("host_epoch") + 1,
                              lease_until=timezone.now() + lease_seconds())
    else:
        changed = base.update(host_device=None, lease_until=None)
    if not changed:
        return None
    fresh = reload(world)
    event("host.released", world=world.pk, device=device.pk, player=device.player_id, epoch=fresh.host_epoch,
          to=str(to_device.pk) if to_device is not None else "")
    announce(fresh)
    return fresh


def host_left(world_id, device_id):
    """The host's device left the world (its socket closed or it left): its lease now ends within
    HOST_GONE_SECS unless it comes back and renews, so a member can claim without waiting out the lease.
    It may be back before we get here (a blink, a busy server): then the lease is its own again, and stays."""
    from datetime import timedelta

    from django.conf import settings

    # (read first, then look who is here, then cut only what was read: a renewal in between wins)
    until = World.objects.filter(pk=world_id, host_device_id=device_id).values_list("lease_until", flat=True).first()
    soon = timezone.now() + timedelta(seconds=settings.HOST_GONE_SECS)
    if until is None or until <= soon or presence.device_in(world_id, device_id):
        return
    if World.objects.filter(pk=world_id, host_device_id=device_id, lease_until=until).update(lease_until=soon):
        event("host.gone", world=world_id, device=device_id, ends_in=settings.HOST_GONE_SECS)


def clear(world):
    """Drop any lease (the world closed: owner away, deleted)."""
    changed = World.objects.filter(pk=world.pk, host_device__isnull=False).update(host_device=None, lease_until=None)
    if changed:
        event("host.cleared", world=world.pk)
        announce(reload(world))
