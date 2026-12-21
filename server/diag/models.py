"""One table of debug events: what happened while someone tried to join a game, from the server and from the
phones (server/AGENTS.md, "The debug log"). Bounded: old and excess rows are pruned (diag/record.py). These are
not player data: nothing here is needed to play, and it may be deleted."""

from django.db import models
from django.utils import timezone


class DebugEvent(models.Model):
    at = models.DateTimeField(default=timezone.now, db_index=True)
    source = models.CharField(max_length=6, default="server")  # server | client
    level = models.CharField(max_length=8, default="info")
    kind = models.CharField(max_length=60)
    player = models.CharField(max_length=36, blank=True, db_index=True)
    device = models.CharField(max_length=36, blank=True)
    world = models.CharField(max_length=36, blank=True, db_index=True)
    join = models.CharField(max_length=24, blank=True, db_index=True)  # one join attempt, both phones
    detail = models.JSONField(default=dict, blank=True)
    release = models.CharField(max_length=12, blank=True)  # the server's commit

    class Meta:
        ordering = ["-at", "-id"]
