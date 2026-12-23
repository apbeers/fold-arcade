"""Shared worlds and rooms: one model. A world (persistent) keeps its members for good and has saved pieces
in its cloud-save store (saves.Store), written by members' phones. A room (persistent=False, e.g. a race)
has no saves and closes once nobody has been in it for ROOM_IDLE_SECS (worlds/rooms.py). Both have an
owner, members, invite codes and a host lease (which device hosts online play now). The server never runs
a game."""

import uuid
from datetime import timedelta

from django.conf import settings
from django.db import models
from django.utils import timezone

from accounts import codes
from accounts.models import Device, Player
from fold.archive import Archivable


class World(Archivable):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    game = models.CharField(max_length=40, db_index=True)
    name = models.CharField(max_length=40)
    owner = models.ForeignKey(Player, on_delete=models.PROTECT, related_name="owned_worlds")
    persistent = models.BooleanField(default=True, help_text="A world (saved, members kept) or a room (neither).")
    max_members = models.PositiveSmallIntegerField(default=16)
    open_without_owner = models.BooleanField(
        default=True, help_text="Friends can play without me: members may open it while the owner is away."
    )
    created_at = models.DateTimeField(default=timezone.now, editable=False)
    updated_at = models.DateTimeField(default=timezone.now)
    restores = models.PositiveIntegerField(
        default=0, db_default=0, help_text="Times it was brought back after a delete: a delete decided before that doesn't count.")
    # Host lease: compare-and-set updates only (worlds/lease.py).
    host_device = models.ForeignKey(Device, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    lease_until = models.DateTimeField(null=True, blank=True)
    host_epoch = models.PositiveBigIntegerField(default=0, help_text="Goes up by one each time the host changes.")

    class Meta:
        ordering = ["-updated_at"]

    def __str__(self):
        return f"{self.name} ({self.game}, {str(self.id)[:8]})"

    def restore(self):
        """Back from the archive for everyone in it, as it was. A phone that was offline may still send the delete it
        decided on before this: `restores` tells it apart (worlds.views.world)."""
        World.all_objects.filter(pk=self.pk, archived_at__isnull=False).update(
            archived_at=None, restores=models.F("restores") + 1, updated_at=timezone.now())
        self.refresh_from_db()

    def waits_for_owner(self, player_id=None):
        """Only open while its owner is here, and they aren't. An owner who is archived can't come: then it's open."""
        from . import presence

        return (not self.open_without_owner and self.owner_id != player_id
                and not presence.player_in(self.id, self.owner_id) and not self.owner.archived)

    def playing(self):
        """Names of who is in it now ("someone": it's hosted, by a phone that isn't connected this moment)."""
        from . import presence

        return sorted({h["name"] for h in presence.here(self.id)}) or (["someone"] if self.lease_valid() else [])

    def lease_valid(self, now=None):
        return self.host_device_id is not None and self.lease_until and self.lease_until > (now or timezone.now())


class Member(Archivable):
    """A player in a world. Archived = left, or removed by the owner (`removed`); worlds/members.py adds and removes."""

    world = models.ForeignKey(World, on_delete=models.CASCADE, related_name="members")
    player = models.ForeignKey(Player, on_delete=models.CASCADE, related_name="memberships")
    joined_at = models.DateTimeField(default=timezone.now)
    removed = models.BooleanField(default=False, help_text="Removed by the owner: only the owner can let them back in.")

    class Meta:
        constraints = [models.UniqueConstraint(fields=["world", "player"], name="one_membership")]
        ordering = ["joined_at"]

    def __str__(self):
        return f"{self.player.name} in {self.world.name}"


def new_invite_code():
    while True:
        code = codes.make(codes.INVITE_WORDS)
        if not Invite.objects.filter(code=code).exists():
            return code


class Invite(models.Model):
    """A code that makes its user a member, until the owner makes a new one. Anyone in the world shows the same
    one, unless the owner has removed someone: then members have a code of their own, which doesn't let them back."""

    world = models.ForeignKey(World, on_delete=models.CASCADE, related_name="invites")
    code = models.CharField(max_length=60, unique=True)
    created_at = models.DateTimeField(default=timezone.now)
    by_owner = models.BooleanField(default=True, db_default=True, help_text="The owner has shown it: it lets in someone they removed.")
    revoked_at = models.DateTimeField(null=True, blank=True)
    used_at = models.DateTimeField(null=True, blank=True)
    used_by = models.ForeignKey(Player, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    uses = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return self.code

    @property
    def usable(self):
        return self.revoked_at is None


def lease_seconds():
    return timedelta(seconds=settings.LEASE_SECS)
