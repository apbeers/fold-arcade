import json
import uuid

from django.db import models

from fold.archive import Archivable


class GameServer(Archivable):
    """An always-on online server for one game. Anyone with its id can join."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    game = models.CharField(max_length=40, db_index=True)
    name = models.CharField(max_length=40, db_index=True)
    owner = models.ForeignKey("accounts.Device", on_delete=models.PROTECT, related_name="owned_servers")
    settings = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    last_active = models.DateTimeField(null=True, blank=True)

    class Meta(Archivable.Meta):
        ordering = ["-last_active", "-created_at"]
        verbose_name = "game server"

    def __str__(self):
        return f"{self.name} ({self.game}, {str(self.id)[:8]})"


class Membership(models.Model):
    """A phone that joined a server (so it shows in that phone's list of servers)."""

    server = models.ForeignKey(GameServer, on_delete=models.PROTECT, related_name="members")
    device = models.ForeignKey("accounts.Device", on_delete=models.PROTECT, related_name="memberships")
    first_joined = models.DateTimeField(auto_now_add=True)
    last_joined = models.DateTimeField()

    class Meta:
        ordering = ["-last_joined"]
        constraints = [models.UniqueConstraint(fields=["server", "device"], name="one_membership_per_device")]

    def __str__(self):
        return f"{self.device.name} in {self.server.name}"


class WorldEntry(Archivable):
    """One key of a server's world storage (the game's k.db), e.g. a chunk. Deleting archives it."""

    server = models.ForeignKey(GameServer, on_delete=models.PROTECT, related_name="world")
    key = models.CharField(max_length=200)
    value = models.JSONField(null=True)
    size = models.PositiveIntegerField(default=0)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta(Archivable.Meta):
        ordering = ["server", "key"]
        verbose_name = "world entry"
        verbose_name_plural = "world entries"
        constraints = [models.UniqueConstraint(fields=["server", "key"], name="one_entry_per_key")]

    def __str__(self):
        return self.key

    def save(self, *args, **kwargs):
        self.size = len(json.dumps(self.value, separators=(",", ":")))
        if kwargs.get("update_fields") is not None and "value" in kwargs["update_fields"]:
            kwargs["update_fields"] = {*kwargs["update_fields"], "size", "updated_at"}
        super().save(*args, **kwargs)
