"""Shared admin pieces: Archive / Restore actions, an Active/Archived filter, no deleting, a code with its QR,
and a page that asks before it does something."""

import asyncio

import segno
from django.contrib import admin, messages
from django.http import StreamingHttpResponse
from django.template.response import TemplateResponse
from django.utils import timezone
from django.utils.html import format_html
from django.utils.safestring import mark_safe
from django.utils.text import slugify

SITE = "https://andrewbeers.me/fold-arcade/"  # (with TAGS, the same link the app's own QR codes carry: kit/codes.js)
TAGS = {"player": "p", "friend": "f", "invite": "w"}


def code_with_qr(kind, code):
    """The words, and the QR a phone scans. Drawn here: the code goes to no other service."""
    svg = segno.make(f"{SITE}#{TAGS[kind]}={code}", error="m", micro=False).svg_inline(scale=5, dark="#000", light="#fff")
    return format_html("<div><strong>{}</strong></div>{}", code, mark_safe(svg))  # noqa: S308 (segno's own drawing)


def send_file(f, name):
    """A temporary file as a download, a bit at a time (a whole world needn't fit in memory), then closed."""
    async def parts():
        try:
            while part := await asyncio.to_thread(f.read, 256 * 1024):
                yield part
        finally:
            f.close()

    response = StreamingHttpResponse(parts(), content_type="application/json")
    day = timezone.now().strftime("%Y-%m-%d")
    response.headers["Content-Disposition"] = f'attachment; filename="fold-arcade-{slugify(name) or "saves"}-{day}.json"'
    return response


def ask(page, request, obj, title, lines=(), button=None, **more):
    """A page of its own: what is about to happen and one button to do it (none: just what is shown)."""
    context = {**page.admin_site.each_context(request), "title": title, "lines": lines, "button": button, "object": obj,
               "opts": page.model._meta, **more}
    return TemplateResponse(request, "admin/ask.html", context)  # (admin_view: never cached)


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

    def has_add_permission(self, request):  # (the apps make these, each with its codes)
        return False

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
