"""Every URL of the platform server: the JSON API under /api/ (server/API.md) and the staff admin."""

import json

from django.conf import settings
from django.contrib import admin
from django.http import JsonResponse
from django.urls import path

from accounts import views as accounts
from diag import views as diag
from friends import views as friends
from saves import views as saves
from worlds import views as worlds

admin.site.site_header = "Fold Arcade platform"
admin.site.site_title = "Fold Arcade admin"
admin.site.index_title = "Players, worlds and cloud saves"


try:  # written by the deploy workflow: which commit is live
    BUILD = json.loads((settings.BASE_DIR / "build.json").read_text())
except (OSError, ValueError):
    BUILD = {}


def health(request):
    return JsonResponse({"ok": True, "service": "fold-arcade-platform", "api": 1, "build": BUILD.get("sha")})


urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/health", health),
    path("api/debug", diag.page),
    path("api/debug/page.js", diag.script),
    path("api/debug/page.css", diag.style),
    path("api/debug/log", diag.ingest),
    path("api/debug/events", diag.events),
    path("api/players", accounts.create_player),
    path("api/signin", accounts.sign_in),
    path("api/signin/peek", accounts.sign_in_peek),
    path("api/link", accounts.link_retired),
    path("api/link/poll", accounts.link_retired),
    path("api/me", accounts.me),
    path("api/me/code", accounts.my_code),
    path("api/me/friend-code", friends.friend_code),
    path("api/me/devices", accounts.my_devices),
    path("api/me/devices/<uuid:device_id>", accounts.my_device),
    path("api/me/link/approve", accounts.link_retired),
    path("api/me/friends", friends.friends),
    path("api/me/friends/<uuid:player_id>", friends.friend),
    path("api/me/friends/join", friends.join_friend),
    path("api/friends/add", friends.add_friend),
    path("api/friends/peek", friends.peek_friend),
    path("api/asks", friends.asks),
    path("api/asks/<int:ask_id>", friends.ask),
    path("api/me/stores", saves.stores),
    path("api/me/saves/<str:game>", saves.store),
    path("api/worlds", worlds.worlds),
    path("api/worlds/archived", worlds.archived),
    path("api/worlds/<uuid:world_id>", worlds.world),
    path("api/worlds/<uuid:world_id>/restore", worlds.restore),
    path("api/worlds/<uuid:world_id>/members", worlds.members),
    path("api/worlds/<uuid:world_id>/members/<uuid:player_id>", worlds.member),
    path("api/worlds/<uuid:world_id>/invite", worlds.invite),
    path("api/worlds/<uuid:world_id>/invites", worlds.invites),
    path("api/worlds/<uuid:world_id>/invites/reset", worlds.invites_reset),
    path("api/worlds/<uuid:world_id>/saves", worlds.world_saves),
    path("api/worlds/<uuid:world_id>/points", worlds.points_list),
    path("api/worlds/<uuid:world_id>/points/<int:point_id>/restore", worlds.point_restore),
    path("api/worlds/<uuid:world_id>/host/claim", worlds.host_claim),
    path("api/worlds/<uuid:world_id>/host/renew", worlds.host_renew),
    path("api/worlds/<uuid:world_id>/host/release", worlds.host_release),
    path("api/invites/peek", worlds.invite_peek),
    path("api/join", worlds.join),
]
