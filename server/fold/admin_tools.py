"""Shared admin pieces: Archive / Restore actions, an Active/Archived filter, and no deleting."""

from django.contrib import admin, messages
from django.utils import timezone


class ArchivedFilter(admin.SimpleListFilter):
    title = "status"
    parameter_name = "status"

    def lookups(self, request, model_admin):
        return [("active", "Active"), ("archived", "Archived")]

    def queryset(self, request, queryset):
        if self.value() == "active":
            return queryset.filter(archived_at__isnull=True)
        if self.value() == "archived":
            return queryset.filter(archived_at__isnull=False)
        return queryset


@admin.action(description="Archive selected (hide from players; can be restored)")
def archive_selected(modeladmin, request, queryset):
    rows = list(queryset.filter(archived_at__isnull=True))
    queryset.filter(pk__in=[r.pk for r in rows]).update(archived_at=timezone.now())
    hook = getattr(modeladmin, "after_archive", None)
    if hook:
        hook(rows)
    modeladmin.message_user(request, f"Archived {len(rows)}.", messages.SUCCESS)


@admin.action(description="Restore selected (un-archive)")
def restore_selected(modeladmin, request, queryset):
    rows = list(queryset.filter(archived_at__isnull=False))
    queryset.filter(pk__in=[r.pk for r in rows]).update(archived_at=None)
    hook = getattr(modeladmin, "after_restore", None)
    if hook:
        hook(rows)
    modeladmin.message_user(request, f"Restored {len(rows)}.", messages.SUCCESS)


class NoDeleteMixin:
    def has_delete_permission(self, request, obj=None):
        return False


class ArchiveAdmin(NoDeleteMixin, admin.ModelAdmin):
    actions = [archive_selected, restore_selected]

    @admin.display(boolean=True, description="Active", ordering="archived_at")
    def active(self, obj):
        return obj.archived_at is None

    def get_list_filter(self, request):
        return [ArchivedFilter, *super().get_list_filter(request)]


def human_size(n):
    n = n or 0
    for unit in ("B", "KB", "MB"):
        if n < 1024 or unit == "MB":
            return f"{n:.0f} {unit}" if unit == "B" else f"{n:.1f} {unit}"
        n /= 1024
