"""Staff admin for worlds and rooms: members, invite codes, host lease; archive (delete) and restore."""

from django.contrib import admin, messages
from django.core.exceptions import PermissionDenied
from django.shortcuts import get_object_or_404, redirect
from django.urls import path, reverse
from django.utils.html import format_html, format_html_join

from fold.admin_tools import ArchiveAdmin, NoDeleteMixin, archive_selected, ask, code_with_qr, send_file
from saves import files
from saves.models import Store
from saves.points import TooBig

from .models import Invite, Member, World


class MemberInline(NoDeleteMixin, admin.TabularInline):
    model = Member
    fields = ["player", "joined_at", "archived_at"]
    readonly_fields = fields
    extra = 0

    def has_add_permission(self, request, obj=None):
        return False


class InviteInline(NoDeleteMixin, admin.TabularInline):
    model = Invite
    fields = ["code", "created_at", "revoked_at", "uses", "used_at", "used_by"]
    readonly_fields = fields
    extra = 0

    def has_add_permission(self, request, obj=None):
        return False


@admin.action(description="Restore selected (un-archive)")
def restore_worlds(modeladmin, request, queryset):
    rows = list(queryset.filter(archived_at__isnull=False))
    for w in rows:
        w.restore()
    modeladmin.message_user(request, f"Restored {len(rows)}.")


@admin.register(World)
class WorldAdmin(ArchiveAdmin):
    actions = [archive_selected, restore_worlds]
    list_display = ["name", "game", "owner", "persistent", "updated_at", "active"]
    list_filter = ["game", "persistent"]
    list_select_related = ["owner"]
    search_fields = ["id", "name", "owner__name", "owner__id"]
    # (game, persistent: a slip there would turn a world into a room, which closes by itself)
    readonly_fields = ["id", "game", "persistent", "owner", "created_at", "updated_at", "host_device", "lease_until", "host_epoch",
                       "restores", "archived_at", "invite_qr", "save_files"]
    inlines = [MemberInline, InviteInline]

    @admin.display(description="The whole world as a file")
    def save_files(self, obj):
        store = Store.objects.filter(world=obj).first()
        days = format_html(' <a class="button" href="{}">Earlier days</a>', reverse("admin:saves_store_change", args=[store.pk])) if store else ""
        return format_html('<a class="button" href="{}">Save file</a> <a class="button" href="{}">Put a file back…</a>{}',
                           reverse("admin:worlds_world_file", args=[obj.pk]), reverse("admin:worlds_world_put_back", args=[obj.pk]), days)

    def get_urls(self):
        view = self.admin_site.admin_view
        return [path("<uuid:pk>/save-file/", view(self.save_file), name="worlds_world_file"),
                path("<uuid:pk>/put-back/", view(self.put_back), name="worlds_world_put_back"), *super().get_urls()]

    def _world(self, request, pk):
        if not self.has_change_permission(request):
            raise PermissionDenied
        return get_object_or_404(World.all_objects.filter(persistent=True).select_related("owner"), pk=pk)

    def save_file(self, request, pk):
        w = self._world(request, pk)
        self.log_change(request, w, "Took a save file.")
        return send_file(files.export(worlds=[w]), w.name)

    def put_back(self, request, pk):
        w = self._world(request, pk)
        if request.method == "POST" and request.FILES.get("file"):
            try:
                if names := w.playing():
                    raise files.BadFile(f"{' and '.join(names)} is in this world now. Try again when nobody is.")
                files.import_world(w, files.read(request.FILES["file"]), bool(request.POST.get("other")))
            except files.BadFile as e:
                self.message_user(request, str(e), messages.ERROR)
            except TooBig:
                self.message_user(request, "That world is too big. Nothing was changed.", messages.ERROR)
            else:
                self.log_change(request, w, "Put a save file back.")
                self.message_user(request, "The world is back as it is in the file. How it was before is under Earlier days.", messages.SUCCESS)
                return redirect("admin:worlds_world_change", w.pk)
        return ask(self, request, w, f"Put a save file back into {w.name}", [
            "A file from here, or a backup from a phone. The world becomes what the file holds, for everyone in it.",
            "What each player carries stays as it is now. How the world was before is kept, and you can go back to it."],
            "Put it back", file=True, other="The world in the file is a different one: use it anyway")

    @admin.display(description="Invite code (joins this world)")
    def invite_qr(self, obj):
        live = [(code_with_qr("invite", i.code),) for i in obj.invites.filter(revoked_at__isnull=True)]
        return format_html_join("", "{}", live) or "None yet: made when someone first invites"

    def after_archive(self, rows):
        from . import presence

        for w in rows:
            presence.kick_world(w.id, "deleted")
