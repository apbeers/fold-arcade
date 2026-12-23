"""Staff admin for cloud saves: stores (a player's game, or a world), their pieces, and every archived
version with "Restore this version" (written as a new revision, so all devices pull it; the replaced
version is archived too, so a restore can itself be undone)."""

from django.contrib import admin, messages
from django.core.exceptions import PermissionDenied
from django.shortcuts import get_object_or_404, redirect
from django.template.response import TemplateResponse
from django.urls import path, reverse
from django.utils.html import format_html, format_html_join

from fold.admin_tools import NoDeleteMixin, ask, human_size
from worlds import presence

from . import points
from .models import Piece, PieceRevision, Store
from .services import restore_revision


class ReadOnly(NoDeleteMixin):
    def has_add_permission(self, request, obj=None):
        return False


@admin.register(Store)
class StoreAdmin(ReadOnly, admin.ModelAdmin):
    list_display = ["__str__", "game", "seq", "shown_size", "updated_at"]
    list_filter = ["game"]
    search_fields = ["player__name", "player__id", "world__name", "world__id", "game"]
    readonly_fields = ["player", "world", "game", "seq", "size", "updated_at", "point_seq", "rewound", "rewound_at", "back_to"]

    @admin.display(description="Size", ordering="size")
    def shown_size(self, obj):
        return human_size(obj.size)

    @admin.display(description="Go back to")
    def back_to(self, obj):
        return format_html_join("", '<div><a href="{}">{}</a> {}</div>', (
            (reverse("admin:saves_store_back", args=[obj.pk, p.pk]), f"{p.at:%Y-%m-%d %H:%M}", p.get_why_display()) for p in obj.points.all())) or "Nothing yet"

    def get_urls(self):
        return [path("<int:pk>/back/<int:point_id>/", self.admin_site.admin_view(self.back), name="saves_store_back"), *super().get_urls()]

    def back(self, request, pk, point_id):
        store = get_object_or_404(Store, pk=pk)
        if not self.has_change_permission(request):
            raise PermissionDenied
        point = get_object_or_404(store.points, pk=point_id)
        if request.method == "POST":
            busy = store.world.playing() if store.world_id else [store.player.name] if presence.status_of(store.player_id) else []
            if busy:
                self.message_user(request, f"{' and '.join(busy)} is playing now. Try again later. Nothing was changed.", messages.ERROR)
            else:
                points.go_back(point, None)
                self.log_change(request, store, f"Went back to {point}.")
                self.message_user(request, "Done. How it was a moment ago is in the list too.", messages.SUCCESS)
            return redirect("admin:saves_store_change", pk)
        return ask(self, request, store, f"Go back to {point.at:%Y-%m-%d %H:%M}?", [
            f"{store} becomes what it was then, on every device. How it is now is kept in the same list, so this can be undone."],
            "Go back")


class RevisionInline(ReadOnly, admin.TabularInline):
    model = PieceRevision
    fields = ["rev", "saved_at", "archived_at", "deleted", "shown_size", "restore_link"]
    readonly_fields = fields
    extra = 0
    can_delete = False

    @admin.display(description="Size")
    def shown_size(self, obj):
        return human_size(obj.size)

    @admin.display(description="Restore")
    def restore_link(self, obj):
        url = reverse("admin:saves_piece_restore", args=[obj.piece_id, obj.id])
        return format_html('<a class="button" href="{}">Restore this version</a>', url)


@admin.register(Piece)
class PieceAdmin(ReadOnly, admin.ModelAdmin):
    list_display = ["key", "store", "rev", "deleted", "shown_size", "updated_at"]
    list_select_related = ["store__player", "store__world"]
    search_fields = ["key", "store__player__name", "store__player__id", "store__world__id", "store__game"]
    readonly_fields = ["store", "key", "rev", "deleted", "size", "updated_at", "device", "archived_last", "data"]
    inlines = [RevisionInline]

    @admin.display(description="Size", ordering="size")
    def shown_size(self, obj):
        return human_size(obj.size)

    def get_urls(self):
        return [path("<int:piece_id>/restore/<int:revision_id>/", self.admin_site.admin_view(self.restore_view),
                     name="saves_piece_restore"), *super().get_urls()]

    def restore_view(self, request, piece_id, revision_id):
        revision = get_object_or_404(PieceRevision, id=revision_id, piece_id=piece_id)
        if not self.has_view_permission(request, revision.piece) or not request.user.is_staff:
            return redirect("admin:index")
        if request.method == "POST":
            restore_revision(revision)
            self.message_user(request, f"Restored the version from {revision.saved_at:%Y-%m-%d %H:%M}.",
                              messages.SUCCESS)
            return redirect("admin:saves_piece_change", piece_id)
        context = {**self.admin_site.each_context(request), "title": "Restore this version?", "revision": revision,
                   "piece": revision.piece, "size": human_size(revision.size), "opts": self.model._meta}
        return TemplateResponse(request, "admin/saves/restore_revision.html", context)


@admin.register(PieceRevision)
class PieceRevisionAdmin(ReadOnly, admin.ModelAdmin):
    list_display = ["piece", "rev", "saved_at", "archived_at", "deleted"]
    search_fields = ["piece__key", "piece__store__player__name", "piece__store__world__id"]
    readonly_fields = ["piece", "rev", "data", "deleted", "size", "saved_at", "archived_at", "device"]
    actions = ["restore_selected"]

    @admin.action(description="Restore selected version (one per piece)")
    def restore_selected(self, request, queryset):
        done = set()
        for rev in queryset.order_by("-saved_at"):
            if rev.piece_id not in done:
                restore_revision(rev)
                done.add(rev.piece_id)
        self.message_user(request, f"Restored {len(done)} piece(s).", messages.SUCCESS)
