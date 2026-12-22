"""Old versions of saves, spent asks, codes and closed rooms go after a while (saves/tidy.py); what's current,
the newest versions of each piece and anything recent stays."""

from datetime import timedelta

import pytest
from django.utils import timezone

from accounts.models import LinkRequest
from friends.models import Ask
from saves.models import Piece, PieceRevision
from saves.tidy import tidy
from tests.conftest import App
from worlds.models import World

pytestmark = pytest.mark.django_db


def versions(app, game, key, n, days_old, size=10):
    app.post(f"/api/me/saves/{game}", {"pieces": [{"key": key, "data": "now"}]})
    piece = Piece.objects.get(store__player_id=app.player, store__game=game, key=key)
    at = timezone.now() - timedelta(days=days_old)
    PieceRevision.objects.bulk_create([PieceRevision(piece=piece, rev=i, data='"x"', size=size, saved_at=at, archived_at=at)
                                       for i in range(n)])
    return piece


def test_old_versions_go_but_the_newest_five_and_the_recent_stay():
    a = App.new_player()
    old, new, few = versions(a, "snake", "save", 8, 31), versions(a, "karts", "save", 8, 29), versions(a, "rivet", "save", 3, 90)
    assert tidy()["versions"] == 3
    assert sorted(old.revisions.values_list("rev", flat=True)) == [3, 4, 5, 6, 7]
    assert new.revisions.count() == 8 and few.revisions.count() == 3
    assert a.get("/api/me/saves/snake")[1]["pieces"][0]["data"] == "now"


def test_history_counts_against_the_quota_but_never_blocks_a_save(settings):
    settings.PLAYER_QUOTA_BYTES = 700
    a = App.new_player()
    piece = versions(a, "snake", "save", 9, 1, size=100)
    assert a.post("/api/me/saves/snake", {"pieces": [{"key": "b", "data": "x" * 300}]})[0] == 200
    tidy()
    assert sorted(piece.revisions.values_list("rev", flat=True))[-5:] == [4, 5, 6, 7, 8] and piece.revisions.count() == 5


def test_spent_asks_codes_and_rooms_go():
    a, b = App.new_player(), App.new_player(ip="10.0.0.2")
    w = a.post("/api/worlds", {"game": "cragmoor", "name": "Kept"})[1]["world"]["id"]
    room = a.post("/api/worlds", {"game": "karts", "name": "Race", "persistent": False})[1]["world"]["id"]
    gone = a.post("/api/worlds", {"game": "cragmoor", "name": "Deleted"})[1]["world"]["id"]
    a.delete(f"/api/worlds/{gone}")
    now, old = timezone.now(), timezone.now() - timedelta(days=2)
    Ask.objects.create(world_id=w, player_id=b.player, created_at=old)
    Ask.objects.create(world_id=w, player_id=b.player)
    LinkRequest.objects.create(code="a", secret_hash="a", expires_at=old)
    LinkRequest.objects.create(code="b", secret_hash="b", expires_at=now)
    World.all_objects.filter(pk__in=[room, gone]).update(archived_at=old)
    tidy()
    assert Ask.objects.count() == 1 and LinkRequest.objects.get().code == "b"
    assert set(map(str, World.all_objects.values_list("id", flat=True))) == {w, gone}  # deleted worlds can be restored
