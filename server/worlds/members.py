"""Who belongs to a world: the one way in (add_member) and being removed. A player the owner removed stays out
until the owner invites them again: a code of the owner's made since (not another member's), or a yes to their ask."""

from django.db import transaction
from django.utils import timezone

from fold.api import ApiError

from .models import Invite, Member, World


def add_member(world, player):
    """Make the player a member (they may be one already, or have left before). Raises world_full. True if they
    weren't one. The world's row is locked meanwhile, so joins at the same moment can't pass max_members together."""
    with transaction.atomic():
        World.all_objects.select_for_update().get(pk=world.pk)
        m = Member.all_objects.filter(world=world, player=player).first()
        if m is not None and not m.archived:
            return False
        if Member.objects.filter(world=world).count() >= world.max_members:
            raise ApiError(409, "world_full", f"this one is full ({world.max_members} players)")
        if m is None:
            Member.objects.create(world=world, player=player)
        else:
            m.archived_at, m.removed, m.joined_at = None, False, timezone.now()
            m.save(update_fields=["archived_at", "removed", "joined_at"])
        return True


def remove_member(member, by_owner):
    """Out of the world. Removed by the owner: the codes they may have stop working too (Invite makes a new one)."""
    member.archived_at, member.removed = timezone.now(), by_owner
    member.save(update_fields=["archived_at", "removed"])
    if by_owner:
        Invite.objects.filter(world=member.world, revoked_at__isnull=True).update(revoked_at=timezone.now())


def is_removed(world, player):
    """The owner removed this player and hasn't let them back in."""
    return Member.all_objects.filter(world=world, player=player, archived_at__isnull=False, removed=True).exists()
