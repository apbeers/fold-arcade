from django.contrib import admin, messages
from django.shortcuts import get_object_or_404, redirect
from django.template.response import TemplateResponse
from django.urls import path, reverse
from django.utils.html import format_html

from fold.admin_tools import ArchiveAdmin, NoDeleteMixin, human_size

from .models import CloudSave, SaveRevision
from .services import restore_revision


class RevisionInline(NoDeleteMixin, admin.TabularInline):
    model = SaveRevision
    fk_name = "save_ref"
    fields = ["saved_at", "version", "shown_size", "restore_link"]
    readonly_fields = fields
    extra = 0
    can_delete = False
    ordering = ["-saved_at", "-id"]

    def has_add_permission(self, request, obj=None):
        return False

    @admin.display(description="Size")
    def shown_size(self, obj):
        return human_size(obj.size)

    @admin.display(description="Restore")
    def restore_link(self, obj):
        url = reverse("admin:saves_cloudsave_restore", args=[obj.save_ref_id, obj.id])
        return format_html('<a class="button" href="{}">Restore this version</a>', url)


@admin.register(CloudSave)
class CloudSaveAdmin(ArchiveAdmin):
    list_display = ["device", "game", "slot", "version", "updated_at", "shown_size", "revision_count", "active"]
    list_filter = ["game"]
    list_select_related = ["device"]
    search_fields = ["device__id", "device__name", "game", "slot"]
    readonly_fields = ["size", "updated_at", "archived_at"]
    raw_id_fields = ["device"]
    inlines = [RevisionInline]

    @admin.display(description="Size", ordering="size")
    def shown_size(self, obj):
        return human_size(obj.size)

    @admin.display(description="Revisions")
    def revision_count(self, obj):
        return obj.revisions.count()

    def get_urls(self):
        extra = [
            path(
                "<int:save_id>/restore/<int:revision_id>/",
                self.admin_site.admin_view(self.restore_view),
                name="saves_cloudsave_restore",
            )
        ]
        return extra + super().get_urls()

    def restore_view(self, request, save_id, revision_id):
        revision = get_object_or_404(SaveRevision, id=revision_id, save_ref_id=save_id)
        if not self.has_change_permission(request, revision.save_ref):
            return redirect("admin:index")
        if request.method == "POST":
            restore_revision(revision)
            self.message_user(
                request, f"Restored the version from {revision.saved_at:%Y-%m-%d %H:%M}.", messages.SUCCESS
            )
            return redirect("admin:saves_cloudsave_change", save_id)
        context = {
            **self.admin_site.each_context(request),
            "title": "Restore this version?",
            "revision": revision,
            "save": revision.save_ref,
            "size": human_size(revision.size),
            "opts": self.model._meta,
        }
        return TemplateResponse(request, "admin/saves/restore_revision.html", context)


@admin.register(SaveRevision)
class SaveRevisionAdmin(NoDeleteMixin, admin.ModelAdmin):
    list_display = ["save_ref", "version", "saved_at", "shown_size"]
    list_select_related = ["save_ref__device"]
    search_fields = ["save_ref__device__id", "save_ref__device__name", "save_ref__game", "save_ref__slot"]
    readonly_fields = ["save_ref", "version", "saved_at", "size", "data"]
    actions = ["restore_selected"]

    def has_add_permission(self, request):
        return False

    @admin.display(description="Size", ordering="size")
    def shown_size(self, obj):
        return human_size(obj.size)

    @admin.action(description="Restore selected version (one per save)")
    def restore_selected(self, request, queryset):
        done = set()
        for rev in queryset.order_by("-saved_at"):
            if rev.save_ref_id not in done:
                restore_revision(rev)
                done.add(rev.save_ref_id)
        self.message_user(request, f"Restored {len(done)} save(s).", messages.SUCCESS)
