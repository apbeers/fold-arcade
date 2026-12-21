"""Staff admin for players and devices: find a player by name or id, see their devices, worlds and stores;
archive (sign out / hide) and restore. Device tokens are never shown (only their hashes are stored)."""

from django.contrib import admin

from fold.admin_tools import ArchiveAdmin, NoDeleteMixin

from .models import Device, LinkRequest, Player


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
    readonly_fields = ["id", "created_at", "last_seen", "code", "code_issued_at", "archived_at", "stores_list",
                       "worlds_list"]
    fields = ["id", "name", "color", "icon", "code", "code_issued_at", "created_at", "last_seen", "archived_at",
              "stores_list", "worlds_list"]
    inlines = [DeviceInline]

    @admin.display(description="Cloud saves")
    def stores_list(self, obj):
        return ", ".join(f"{s.game} ({s.size} B, rev {s.seq})" for s in obj.stores.filter(world=None)) or "-"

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


@admin.register(LinkRequest)
class LinkRequestAdmin(NoDeleteMixin, admin.ModelAdmin):
    list_display = ["code", "label", "created_at", "expires_at", "approved_player", "device"]
    readonly_fields = ["code", "label", "created_at", "expires_at", "approved_player", "approved_at", "device"]
    exclude = ["secret_hash"]
