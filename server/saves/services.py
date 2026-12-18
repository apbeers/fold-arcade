from django.db import transaction
from django.utils import timezone

from .models import CloudSave, SaveRevision, json_size


@transaction.atomic
def store_save(device, game, slot, data, version):
    """Write a save; the one it replaces becomes a revision. An archived save comes back."""
    now = timezone.now()
    save = CloudSave.all_objects.select_for_update().filter(device=device, game=game, slot=slot).first()
    if save is None:
        return CloudSave.all_objects.create(
            device=device, game=game, slot=slot, data=data, version=version, size=json_size(data), updated_at=now
        )
    SaveRevision.objects.create(
        save_ref=save, data=save.data, version=save.version, size=save.size, saved_at=save.updated_at
    )
    save.data, save.version, save.size, save.updated_at, save.archived_at = data, version, json_size(data), now, None
    save.save()
    return save


def restore_revision(revision):
    """Make an old revision the current save again (the current one is kept as a revision too)."""
    save = revision.save_ref
    return store_save(save.device, save.game, save.slot, revision.data, revision.version)
