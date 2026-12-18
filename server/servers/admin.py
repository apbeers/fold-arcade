from django.contrib import admin

from fold.admin_tools import ArchiveAdmin, NoDeleteMixin, human_size

from .models import GameServer, Membership, WorldEntry
from .relay import notify_archived


class MembershipInline(NoDeleteMixin, admin.TabularInline):
    model = Membership
    fields = ["device", "first_joined", "last_joined"]
    readonly_fields = fields
    extra = 0
    can_delete = False

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(GameServer)
class GameServerAdmin(ArchiveAdmin):
    list_display = ["name", "game", "owner", "last_active", "created_at", "world_size", "active"]
    list_filter = ["game"]
    search_fields = ["id", "name", "owner__name", "owner__id"]
    readonly_fields = ["id", "created_at", "last_active", "archived_at"]
    fields = ["id", "game", "name", "owner", "settings", "created_at", "last_active", "archived_at"]
    raw_id_fields = ["owner"]
    inlines = [MembershipInline]

    @admin.display(description="World size")
    def world_size(self, obj):
        from django.db.models import Sum

        return human_size(obj.world.filter(archived_at__isnull=True).aggregate(n=Sum("size"))["n"])

    def after_archive(self, rows):
        notify_archived([r.id for r in rows])

    def save_model(self, request, obj, form, change):
        was_active = change and GameServer.all_objects.filter(pk=obj.pk, archived_at__isnull=True).exists()
        super().save_model(request, obj, form, change)
        if was_active and obj.archived_at:
            notify_archived([obj.id])


@admin.register(Membership)
class MembershipAdmin(NoDeleteMixin, admin.ModelAdmin):
    list_display = ["device", "server", "first_joined", "last_joined"]
    search_fields = ["device__name", "device__id", "server__name", "server__id"]
    raw_id_fields = ["device", "server"]


@admin.register(WorldEntry)
class WorldEntryAdmin(ArchiveAdmin):
    list_display = ["key", "server", "updated_at", "shown_size", "active"]
    list_select_related = ["server"]
    search_fields = ["key", "server__id", "server__name"]
    readonly_fields = ["size", "updated_at", "archived_at"]
    raw_id_fields = ["server"]

    @admin.display(description="Size", ordering="size")
    def shown_size(self, obj):
        return human_size(obj.size)
