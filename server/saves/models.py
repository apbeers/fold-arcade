"""Cloud saves. A Store is one sync unit: a player's data for one game ("platform" for arcade-wide settings)
or one shared world's data. It holds keyed Pieces (any JSON, stored as compact JSON text). Each write bumps
the store's `seq` and stamps the piece with it (`rev`), so "what changed since N" is one indexed query.
Older versions go to PieceRevision (at most one every ARCHIVE_EVERY_SECS per piece, always before a delete);
a deleted piece is a tombstone, and staff can restore any archived version. Old versions go after a while
(saves/tidy.py)."""

from django.db import models
from django.db.models import Q
from django.utils import timezone

from accounts.models import Device, Player


class Store(models.Model):
    player = models.ForeignKey(Player, null=True, blank=True, on_delete=models.PROTECT, related_name="stores")
    world = models.OneToOneField(
        "worlds.World", null=True, blank=True, on_delete=models.PROTECT, related_name="store"
    )
    game = models.CharField(max_length=40)
    seq = models.PositiveBigIntegerField(default=0, help_text="Last revision number written in this store.")
    size = models.PositiveBigIntegerField(default=0, help_text="Bytes of all current pieces.")
    updated_at = models.DateTimeField(default=timezone.now)
    point_seq = models.PositiveBigIntegerField(default=0, db_default=0, help_text="Where the newest restore point is.")
    rewound = models.PositiveBigIntegerField(
        default=0, db_default=0, help_text="The first revision written by the last time it went back to a restore point.")
    rewound_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["player", "game"], condition=Q(world__isnull=True), name="one_store_per_game"),
            models.CheckConstraint(
                condition=Q(player__isnull=False, world__isnull=True) | Q(player__isnull=True, world__isnull=False),
                name="store_has_one_owner",
            ),
        ]

    def __str__(self):
        if self.world_id:
            return f"World {self.world.name} ({self.game})"
        return f"{self.player.name}: {self.game}"


class Piece(models.Model):
    store = models.ForeignKey(Store, on_delete=models.PROTECT, related_name="pieces")
    key = models.CharField(max_length=200)
    data = models.TextField(help_text="Compact JSON; 'null' when deleted.")
    deleted = models.BooleanField(default=False)
    rev = models.PositiveBigIntegerField()
    size = models.PositiveIntegerField(default=0)
    updated_at = models.DateTimeField(default=timezone.now)
    device = models.ForeignKey(Device, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    archived_last = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["store", "key"], name="one_piece_per_key")]
        indexes = [models.Index(fields=["store", "rev"], name="piece_store_rev")]

    def __str__(self):
        return self.key


class PieceRevision(models.Model):
    """An archived earlier version of a piece (as it was before being overwritten or deleted)."""

    piece = models.ForeignKey(Piece, on_delete=models.PROTECT, related_name="revisions")
    rev = models.PositiveBigIntegerField()
    data = models.TextField()
    deleted = models.BooleanField(default=False)
    size = models.PositiveIntegerField(default=0)
    saved_at = models.DateTimeField(help_text="When this version was written.")
    archived_at = models.DateTimeField(default=timezone.now)
    device = models.ForeignKey(Device, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        ordering = ["-saved_at", "-id"]

    def __str__(self):
        return f"{self.piece.key} rev {self.rev}"


class RestorePoint(models.Model):
    """A world's store as it was at `seq`, for its owner to go back to (saves/points.py). It holds no data itself."""

    DAY, UPDATE, BACK = "day", "update", "back"
    store = models.ForeignKey(Store, on_delete=models.CASCADE, related_name="points")
    seq = models.PositiveBigIntegerField()
    at = models.DateTimeField(help_text="When the world was last saved by then.")
    made_at = models.DateTimeField(default=timezone.now)
    why = models.CharField(max_length=10, choices=[
        (DAY, "A new day's play"), (UPDATE, "Before an update changed it"), (BACK, "Before going back")])

    class Meta:
        ordering = ["-made_at", "-id"]
        constraints = [models.UniqueConstraint(fields=["store", "seq"], name="one_point_per_seq")]

    def __str__(self):
        return f"{self.at:%Y-%m-%d %H:%M} ({self.get_why_display()})"
