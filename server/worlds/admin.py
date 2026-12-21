"""Staff admin for worlds and rooms: members, invite codes, host lease; archive (delete) and restore."""

from django.contrib import admin

from fold.admin_tools import ArchiveAdmin, NoDeleteMixin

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
    fields = ["code", "mode", "created_at", "revoked_at", "uses", "used_at", "used_by"]
    readonly_fields = fields
    extra = 0

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(World)
class WorldAdmin(ArchiveAdmin):
    list_display = ["name", "game", "owner", "persistent", "updated_at", "active"]
    list_filter = ["game", "persistent"]
    list_select_related = ["owner"]
    search_fields = ["id", "name", "owner__name", "owner__id"]
    readonly_fields = ["id", "owner", "created_at", "updated_at", "host_device", "lease_until", "host_epoch",
                       "archived_at"]
    inlines = [MemberInline, InviteInline]

    def after_archive(self, rows):
        from . import presence

        for w in rows:
            presence.kick_world(w.id, "deleted")
