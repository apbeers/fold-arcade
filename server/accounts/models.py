"""Players (no passwords: an id, a name, a colour and an icon), the devices signed in as them (each with
its own secret token, stored hashed) and "add me" requests (an unsigned device asks a signed-in one to let
it in). The player code is kept in plain text so any of the player's devices can show it again."""

import hashlib
import secrets
import uuid

from django.db import models
from django.utils import timezone

from fold.archive import Archivable

from . import codes
from .names import icon_for, random_color, random_name


def hash_secret(value):
    return hashlib.sha256(value.encode()).hexdigest()


def new_token():
    return secrets.token_urlsafe(32)


def new_player_code():
    while True:
        code = codes.make(codes.PLAYER_WORDS)
        if not Player.all_objects.filter(code=code).exists():
            return code


def new_friend_code():
    while True:
        code = codes.make(codes.FRIEND_WORDS)
        if not Player.all_objects.filter(friend_code=code).exists():
            return code


class Player(Archivable):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=24)
    color = models.CharField(max_length=7)
    icon = models.CharField(max_length=24)
    code = models.CharField(max_length=80, unique=True, help_text="Player code: signs a new device in.")
    code_issued_at = models.DateTimeField(default=timezone.now)
    friend_code = models.CharField(max_length=80, unique=True, null=True, blank=True, editable=False,
                                   help_text="Friend code: lets someone add the player as a friend, nothing else.")
    friend_code_issued_at = models.DateTimeField(null=True, blank=True, editable=False)
    created_at = models.DateTimeField(default=timezone.now, editable=False)
    last_seen = models.DateTimeField(default=timezone.now)
    auto_friends = models.BooleanField(default=True, help_text="Players you play with become friends.")
    show_presence = models.BooleanField(default=True, help_text="Friends see when you're online and what you play.")

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.name} ({str(self.id)[:8]})"

    @classmethod
    def create(cls, name=None):
        name = name or random_name()
        return cls.objects.create(name=name, color=random_color(), icon=icon_for(name), code=new_player_code())

    def new_code(self):
        self.code = new_player_code()
        self.code_issued_at = timezone.now()
        self.save(update_fields=["code", "code_issued_at"])
        return self.code

    def ensure_friend_code(self, new=False):
        """The stable friend code (made on first ask); new=True replaces it (the old one stops working)."""
        if new or not self.friend_code:
            self.friend_code = new_friend_code()
            self.friend_code_issued_at = timezone.now()
            self.save(update_fields=["friend_code", "friend_code_issued_at"])
        return self.friend_code


class Device(Archivable):
    """One browser or app signed in as a player. Archived = signed out (its token stops working)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    player = models.ForeignKey(Player, on_delete=models.PROTECT, related_name="devices")
    label = models.CharField(max_length=40, blank=True)
    token_hash = models.CharField(max_length=64, unique=True, editable=False)
    created_at = models.DateTimeField(default=timezone.now, editable=False)
    last_seen = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["-last_seen"]

    def __str__(self):
        return f"{self.label or 'Device'} of {self.player.name} ({str(self.id)[:8]})"

    @classmethod
    def create(cls, player, label=""):
        """A new device and its token (the only time the token exists in plain text)."""
        token = new_token()
        device = cls.objects.create(player=player, label=label, token_hash=hash_secret(token))
        return device, token


class LinkRequest(models.Model):
    """An unsigned device's "add me" code. A signed-in device approves it; the new device then collects
    its token by polling with the secret only it knows. Short-lived, used once."""

    code = models.CharField(max_length=40, db_index=True)
    secret_hash = models.CharField(max_length=64, unique=True)
    label = models.CharField(max_length=40, blank=True)
    created_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField()
    approved_player = models.ForeignKey(Player, null=True, blank=True, on_delete=models.CASCADE)
    approved_at = models.DateTimeField(null=True, blank=True)
    device = models.ForeignKey(Device, null=True, blank=True, on_delete=models.SET_NULL)

    def __str__(self):
        return f"Add-me {self.code}"

    @property
    def expired(self):
        return timezone.now() >= self.expires_at
