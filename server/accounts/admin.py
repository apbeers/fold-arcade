"""Staff admin for players and devices: find a player by name or id, see their devices, worlds and stores;
archive (sign out / hide) and restore. Device tokens are never shown (only their hashes are stored).
The private code works like a password: only on a page of its own, and who looked is in the player's History."""

from django.contrib import admin, messages
from django.core.exceptions import PermissionDenied
from django.shortcuts import get_object_or_404, redirect
from django.urls import path, reverse
from django.utils.html import format_html, format_html_join

from fold.admin_tools import ArchiveAdmin, NoDeleteMixin, ask, code_with_qr, human_size, send_file
from saves import files
from saves.points import TooBig
from worlds import presence

from .models import Device, Player
from .views import tell_friends_all


class DeviceInline(NoDeleteMixin, admin.TabularInline):
    model = Device
    fields = ["id", "label", "created_at", "last_seen", "archived_at"]
    readonly_fields = fields
    extra = 0

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(Player)
class PlayerAdmin(ArchiveAdmin):
    list_display = ["name", "id", "created_at", "last_seen", "active"]
    search_fields = ["id", "name"]
    readonly_fields = ["id", "created_at", "last_seen", "friend_qr", "private_code", "code_issued_at", "archived_at",
                       "stores_list", "worlds_list"]
    fields = ["id", "name", "color", "icon", "friend_qr", "private_code", "code_issued_at", "created_at", "last_seen", "archived_at",
              "stores_list", "worlds_list"]
    inlines = [DeviceInline]

    @admin.display(description="My code (adds a friend)")
    def friend_qr(self, obj):
        return code_with_qr("friend", obj.friend_code) if obj.friend_code else "None yet: made when they first show it"

    @admin.display(description="Private code (signs in as them)")
    def private_code(self, obj):
        return format_html('<a class="button" href="{}">Show…</a> <a class="button" href="{}">Reset…</a>',
                           reverse("admin:accounts_player_code", args=[obj.pk]),
                           reverse("admin:accounts_player_code_reset", args=[obj.pk]))

    def get_urls(self):
        view = self.admin_site.admin_view
        return [path("<uuid:pk>/private-code/", view(self.show_code), name="accounts_player_code"),
                path("<uuid:pk>/private-code/reset/", view(self.reset_code), name="accounts_player_code_reset"),
                path("<uuid:pk>/save-file/", view(self.save_file), name="accounts_player_file"),
                path("<uuid:pk>/put-back/", view(self.put_back), name="accounts_player_put_back"),
                *super().get_urls()]

    def _player(self, request, pk):
        if not self.has_change_permission(request):
            raise PermissionDenied
        return get_object_or_404(Player.all_objects, pk=pk)

    def show_code(self, request, pk):
        p = self._player(request, pk)
        if request.method != "POST":
            return ask(self, request, p, f"Show {p.name}'s private code?", [
                "It works like a password: whoever has it can sign in as them, with all their saves.",
                "It's noted that you looked."], "Show it")
        self.log_change(request, p, "Looked at the private code.")
        return ask(self, request, p, f"{p.name}'s private code", [
            "On their phone: Settings, Your player, Scan a code. Scan it, or type the words.",
            *(["They are archived: restore them first, until then it doesn't work."] if p.archived else [])],
            shown=code_with_qr("player", p.code))

    def reset_code(self, request, pk):
        p = self._player(request, pk)
        if request.method != "POST":
            return ask(self, request, p, f"Give {p.name} a new private code?", [
                "The old one stops working. Devices already signed in stay signed in.",
                "For a lost phone, archive that phone too, under Devices: that signs it out."], "Make a new code")
        p.new_code()
        self.log_change(request, p, "Made a new private code.")
        self.message_user(request, f"{p.name} has a new private code. The old one no longer works.", messages.SUCCESS)
        return redirect("admin:accounts_player_change", p.pk)

    def save_file(self, request, pk):
        """All their games and the worlds they're in, or one game's (?game=), as the app's own backup file."""
        p, game = self._player(request, pk), request.GET.get("game")
        stores = p.stores.filter(world=None).order_by("game")
        worlds = [m.world for m in p.memberships.filter(removed=False, world__persistent=True).select_related("world__owner", "world__store")]
        if game:
            stores, worlds = stores.filter(game=game), [w for w in worlds if w.game == game]
        self.log_change(request, p, f"Took a save file ({game or 'everything'}).")
        return send_file(files.export(stores, worlds, p), f"{p.name} {game or ''}")

    def put_back(self, request, pk):
        p = self._player(request, pk)
        if request.method == "POST" and request.FILES.get("file"):
            try:
                if presence.status_of(p.pk):
                    raise files.BadFile(f"{p.name} has the arcade open now, and would save over it. Try again when it's closed.")
                games = files.import_player(p, files.read(request.FILES["file"]))
            except files.BadFile as e:
                self.message_user(request, str(e), messages.ERROR)
            except TooBig:
                self.message_user(request, "That doesn't fit in their online storage. Nothing was changed.", messages.ERROR)
            else:
                self.log_change(request, p, f"Put a save file back ({', '.join(games)}).")
                self.message_user(request, f"Put back: {', '.join(games)}. How it was before is under Earlier versions.", messages.SUCCESS)
                return redirect("admin:accounts_player_change", p.pk)
        return ask(self, request, p, f"Put a save file back for {p.name}", [
            "A file from here, or a backup from a phone. Each game's saves in it replace theirs; games that aren't in it stay as they are.",
            "How it was before is kept, and you can go back to it.",
            "Worlds in the file are left alone: put a world back on the world's own page."], "Put it back", file=True)

    def after_archive(self, rows):
        """Signed out everywhere at once and off their friends' lists. Everything else stays as it is, for a restore;
        the worlds they own stay open to the others in them (World.waits_for_owner)."""
        for p in rows:
            for d in p.devices.filter(archived_at__isnull=True):
                presence.sign_out(d.pk)
        self.after_restore(rows)

    def after_restore(self, rows):
        for p in rows:
            for fid in tell_friends_all(p):
                presence.to_player(fid, {"t": "friends"})

    @admin.display(description="Cloud saves")
    def stores_list(self, obj):
        url = reverse("admin:accounts_player_file", args=[obj.pk])
        rows = format_html_join("", '<div>{} ({}): <a href="{}?game={}">Save file</a> · <a href="{}">Earlier versions</a></div>', (
            (s.game, human_size(s.size), url, s.game, reverse("admin:saves_store_change", args=[s.pk]))
            for s in obj.stores.filter(world=None).order_by("game")))
        return format_html('{}<br><p><a class="button" href="{}">Save file of everything</a> <a class="button" href="{}">Put a file back…</a></p>',
                           rows, url, reverse("admin:accounts_player_put_back", args=[obj.pk]))

    @admin.display(description="Worlds and rooms")
    def worlds_list(self, obj):
        return ", ".join(str(m.world) for m in obj.memberships.select_related("world")) or "-"


@admin.register(Device)
class DeviceAdmin(ArchiveAdmin):
    list_display = ["label", "player", "id", "created_at", "last_seen", "active"]
    search_fields = ["id", "label", "player__name", "player__id"]
    list_select_related = ["player"]
    readonly_fields = ["id", "player", "created_at", "last_seen", "archived_at"]
    exclude = ["token_hash"]

    def after_archive(self, rows):
        for d in rows:
            presence.sign_out(d.pk)
