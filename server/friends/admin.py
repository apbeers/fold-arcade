"""Staff admin for friendships and ask-to-join requests (read only: players manage their own)."""

from django.contrib import admin

from fold.admin_tools import NoDeleteMixin

from .models import Ask, Friend


@admin.register(Friend)
class FriendAdmin(NoDeleteMixin, admin.ModelAdmin):
    list_display = ["player", "friend", "created_at", "removed_at"]
    search_fields = ["player__name", "friend__name", "player__id"]
    readonly_fields = ["player", "friend", "created_at", "removed_at"]


@admin.register(Ask)
class AskAdmin(NoDeleteMixin, admin.ModelAdmin):
    list_display = ["player", "world", "created_at", "answer", "answered_at"]
    readonly_fields = ["player", "world", "created_at", "answer", "answered_at"]
