import json

from django.db import models

from fold.archive import Archivable


def json_size(data):
    return len(json.dumps(data, separators=(",", ":")))


class CloudSave(Archivable):
    """A game's save for one account and slot. Every earlier version is kept as a SaveRevision."""

    device = models.ForeignKey("accounts.Device", on_delete=models.PROTECT, related_name="saves")
    game = models.CharField(max_length=40, db_index=True)
    slot = models.CharField(max_length=120)
    data = models.JSONField(null=True)
    version = models.IntegerField(default=0)
    size = models.PositiveIntegerField(default=0)
    updated_at = models.DateTimeField()

    class Meta(Archivable.Meta):
        ordering = ["-updated_at"]
        verbose_name = "cloud save"
        constraints = [models.UniqueConstraint(fields=["device", "game", "slot"], name="one_save_per_slot")]

    def __str__(self):
        return f"{self.game}/{self.slot} of {self.device.name}"


class SaveRevision(models.Model):
    """An earlier version of a cloud save (kept forever; staff can restore it)."""

    save_ref = models.ForeignKey(CloudSave, on_delete=models.PROTECT, related_name="revisions", db_column="save_id",
                                 verbose_name="save")
    data = models.JSONField(null=True)
    version = models.IntegerField(default=0)
    size = models.PositiveIntegerField(default=0)
    saved_at = models.DateTimeField()

    class Meta:
        ordering = ["-saved_at", "-id"]
        verbose_name = "save revision"

    def __str__(self):
        return f"{self.save_ref} at {self.saved_at:%Y-%m-%d %H:%M}"
