from django.contrib import admin

from fold.admin_tools import ArchiveAdmin, NoDeleteMixin
from saves.models import CloudSave
from servers.models import Membership

from .models import Device


class SaveInline(NoDeleteMixin, admin.TabularInline):
    model = CloudSave

    fields = ["game", "slot", "version", "updated_at", "size", "archived_at"]
    readonly_fields = fields
    extra = 0
    show_change_link = True
    can_delete = False

    def has_add_permission(self, request, obj=None):
        return False


class MembershipInline(NoDeleteMixin, admin.TabularInline):
    model = Membership

    fields = ["server", "first_joined", "last_joined"]
    readonly_fields = fields
    extra = 0
    can_delete = False

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(Device)
class DeviceAdmin(ArchiveAdmin):
    list_display = ["name", "id", "last_seen", "created_at", "save_count", "active"]
    search_fields = ["id", "name"]
    readonly_fields = ["id", "created_at", "last_seen", "archived_at"]
    fields = ["id", "name", "prefs", "created_at", "last_seen", "archived_at"]
    inlines = [SaveInline, MembershipInline]

    @admin.display(description="Saves")
    def save_count(self, obj):
        return obj.saves.filter(archived_at__isnull=True).count()

    def get_search_results(self, request, queryset, search_term):
        # Ids are UUIDs: also match a pasted id with or without dashes.
        qs, dup = super().get_search_results(request, queryset, search_term)
        term = search_term.strip().replace("-", "")
        if len(term) == 32:
            qs = qs | queryset.filter(id=term)
        return qs, dup
