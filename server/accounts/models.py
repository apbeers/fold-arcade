import uuid

from django.db import models

from fold.archive import Archivable

from .names import random_name


class Device(Archivable):
    """One phone or browser. Its id is the whole account: no password, no login."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=24, default=random_name, db_index=True)
    prefs = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    last_seen = models.DateTimeField(null=True, blank=True)

    class Meta(Archivable.Meta):
        ordering = ["-last_seen", "-created_at"]
        verbose_name = "account"

    def __str__(self):
        return f"{self.name} ({str(self.id)[:8]})"
