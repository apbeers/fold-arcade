"""Staff admin for worlds and rooms: members, invite codes, host lease; archive (delete) and restore."""

from django.contrib import admin
from django.utils.html import format_html_join

from fold.admin_tools import ArchiveAdmin, NoDeleteMixin, archive_selected, code_with_qr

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
                       "restores", "archived_at", "invite_qr"]
    inlines = [MemberInline, InviteInline]

    def has_add_permission(self, request):
        return False

    @admin.display(description="Invite code (joins this world)")
    def invite_qr(self, obj):
        live = [(code_with_qr("invite", i.code),) for i in obj.invites.filter(revoked_at__isnull=True)]
        return format_html_join("", "{}", live) or "None yet: made when someone first invites"

    def after_archive(self, rows):
        from . import presence

        for w in rows:
            presence.kick_world(w.id, "deleted")
