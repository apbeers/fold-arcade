"""Friends and ask-to-join requests. A friendship is two rows, one per direction (each player's own list);
players who play together are made friends automatically (unless either turned that off). Removing a friend
marks both rows removed, and only an explicit act by whoever removed the other (inviting them with a code
made since, showing them their friend code, a "yes" to their ask) makes them friends again. An ask is a player asking a world's owner to let them in; only the owner answers."""

from django.db import models
from django.utils import timezone

from accounts.models import Player


class Friend(models.Model):
    player = models.ForeignKey(Player, on_delete=models.CASCADE, related_name="friend_rows")
    friend = models.ForeignKey(Player, on_delete=models.CASCADE, related_name="+")
    created_at = models.DateTimeField(default=timezone.now)
    removed_at = models.DateTimeField(null=True, blank=True, help_text="Removed by either: not re-added by playing.")
    removed_them = models.BooleanField(
        default=False, help_text="`player` did the removing: only they can bring the friendship back.")

    class Meta:
        constraints = [models.UniqueConstraint(fields=["player", "friend"], name="one_friend_row")]
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.player.name} → {self.friend.name}{' (removed)' if self.removed_at else ''}"


class Ask(models.Model):
    """A player asks a world's owner to let them in (from a friend's "Ask to join")."""

    world = models.ForeignKey("worlds.World", on_delete=models.CASCADE, related_name="asks")
    player = models.ForeignKey(Player, on_delete=models.CASCADE, related_name="asks")
    created_at = models.DateTimeField(default=timezone.now)
    answer = models.CharField(max_length=3, blank=True, choices=[("yes", "Yes"), ("no", "No")])
    answered_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.player.name} asks to join {self.world.name}: {self.answer or 'waiting'}"
