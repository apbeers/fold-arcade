"""A whole player, archived in the admin and restored: everything comes back; meanwhile the others play on. And
nothing in the admin deletes a player, a world or a save."""

import re
from pathlib import Path

import pytest
from django.apps import apps
from django.contrib import admin
from django.contrib.auth.models import User
from django.db.models import ProtectedError
from django.test import Client

from accounts.models import Device, Player
from friends.models import Friend
from tests.conftest import App
from worlds import presence

pytestmark = pytest.mark.django_db
SERVER = Path(__file__).resolve().parent.parent


@pytest.fixture
def staff():
    c = Client()
    c.force_login(User.objects.create_superuser("staff", "staff@example.com", "pw-for-tests-only"))
    return c


def act(staff, model, action, pk):
    r = staff.post(f"/admin/{model}/", {"action": action, "_selected_action": [str(pk)]})
    assert r.status_code == 302, r.content


def everything(app):
    """What a player has, as their app sees it."""
    out = [app.get("/api/me")[1]["player"], app.get("/api/me/code")[1], app.get("/api/me/saves/snake?since=0")[1]["pieces"]]
    out.append(sorted(d["id"] for d in app.get("/api/me/devices")[1]["devices"]))
    out.append([(w["id"], w["role"], w["members"]) for w in app.get("/api/worlds?game=cragmoor")[1]["worlds"]])
    out.append([f["id"] for f in app.get("/api/me/friends")[1]["friends"]])
    return out + [app.get("/api/me/friend-code")[1]]


@pytest.fixture
def two():
    a, b = App.new_player("Ann"), App.new_player("Bob", ip="10.0.0.2")
    assert a.post("/api/me/saves/snake", {"pieces": [{"key": "save", "data": {"v": 7}}]})[0] == 200
    world = a.post("/api/worlds", {"game": "cragmoor", "name": "Ours", "open_without_owner": False})[1]["world"]["id"]
    code = a.get(f"/api/worlds/{world}/invite")[1]["invite"]["code"]
    assert b.post("/api/join", {"code": code})[0] == 200
    assert a.post(f"/api/worlds/{world}/saves", {"pieces": [{"key": "meta", "data": {"v": {"seed": 1}}}]})[0] == 200
    Friend.objects.get_or_create(player_id=a.player, friend_id=b.player)
    Friend.objects.get_or_create(player_id=b.player, friend_id=a.player)
    return a, b, world


def test_archived_then_restored_everything_is_back(staff, two, monkeypatch):
    a, b, world = two
    tablet = App(ip="10.0.0.3")
    tablet.adopt(tablet.post("/api/signin", {"code": a.code, "label": "Tablet"})[1])
    was = everything(a)
    out, told = [], []
    monkeypatch.setattr(presence, "sign_out", out.append)
    monkeypatch.setattr(presence, "to_player", lambda pid, msg: told.append((str(pid), msg["t"])))
    act(staff, "accounts/player", "archive_selected", a.player)
    assert sorted(map(str, out)) == sorted([a.device, tablet.device]), "signed out everywhere, at once"
    assert (b.player, "friends") in told
    assert a.get("/api/me")[0] == 401 and tablet.get("/api/me")[0] == 401
    assert App(ip="10.0.0.4").post("/api/signin", {"code": a.code})[1]["error"] == "code_invalid"
    assert b.get("/api/me/friends")[1]["friends"] == []
    # their world is still Bob's to play, though it was only open while its owner was there
    assert [w["id"] for w in b.get("/api/worlds?game=cragmoor")[1]["worlds"]] == [world]
    assert b.get(f"/api/worlds/{world}/saves?since=0")[1]["pieces"][0]["data"] == {"v": {"seed": 1}}
    monkeypatch.setattr(presence, "device_in", lambda *a: True)
    status, answer = b.post(f"/api/worlds/{world}/host/claim", {})
    assert status == 200, answer
    told.clear()
    act(staff, "accounts/player", "restore_selected", a.player)
    assert (b.player, "friends") in told
    assert everything(a) == was and tablet.get("/api/me")[0] == 200
    again = App(ip="10.0.0.5")
    assert again.adopt(again.post("/api/signin", {"code": a.code})[1]).player == a.player
    assert [f["id"] for f in b.get("/api/me/friends")[1]["friends"]] == [a.player]


def test_a_device_signed_out_by_the_player_stays_out(staff, two):
    a, _, _ = two
    tablet = App(ip="10.0.0.3")
    tablet.adopt(tablet.post("/api/signin", {"code": a.code, "label": "Tablet"})[1])
    a.delete(f"/api/me/devices/{tablet.device}")
    act(staff, "accounts/player", "archive_selected", a.player)
    act(staff, "accounts/player", "restore_selected", a.player)
    assert a.get("/api/me")[0] == 200 and tablet.get("/api/me")[0] == 401


def test_archiving_a_device_signs_it_out_at_once(staff, two, monkeypatch):
    out = []
    monkeypatch.setattr(presence, "sign_out", out.append)
    act(staff, "accounts/device", "archive_selected", two[0].device)
    assert [str(d) for d in out] == [two[0].device]


def test_nothing_in_the_admin_deletes(staff, two, rf):
    request = rf.get("/admin/")
    request.user = User.objects.get(username="staff")
    ours = {m for a in ("accounts", "worlds", "saves", "friends") for m in apps.get_app_config(a).get_models()}
    for model, page in admin.site._registry.items():
        if model in ours:
            assert not page.has_delete_permission(request), model
            assert "delete_selected" not in page.get_actions(request), model
            for inline in page.inlines:
                assert not inline(model, admin.site).has_delete_permission(request), inline
    f = Friend.objects.first()
    assert staff.post(f"/admin/friends/friend/{f.pk}/delete/", {"post": "yes"}).status_code == 403
    assert Friend.objects.filter(pk=f.pk).exists()


def test_the_saves_pages_hold_nothing_to_edit(staff, two):
    from saves.models import Piece, Store

    for url in (f"/admin/saves/store/{Store.objects.first().pk}/change/", f"/admin/saves/piece/{Piece.objects.first().pk}/change/"):
        form = staff.get(url).context["adminform"].form
        assert not form.fields, (url, list(form.fields))
    assert staff.get("/admin/accounts/player/add/").status_code == 403


def test_saving_a_worlds_page_cannot_make_it_a_room(staff, two):
    from worlds.models import World

    url = f"/admin/worlds/world/{two[2]}/change/"
    form = {f"{p}-{k}": "0" for p in ("members", "invites") for k in ("TOTAL_FORMS", "INITIAL_FORMS")}
    r = staff.post(url, {**form, "name": "Ours still", "max_members": "16", "game": "snake"})
    assert r.status_code == 302, r.content
    w = World.objects.get(pk=two[2])
    assert (w.name, w.persistent, w.game) == ("Ours still", True, "cragmoor")


def test_delete_archives_and_only_tidying_deletes():
    a = App.new_player("Ann")
    p = Player.objects.get(pk=a.player)
    p.delete()
    with pytest.raises(ProtectedError):  # (a query can't either: they have devices)
        Player.all_objects.filter(pk=a.player).delete()
    assert Player.all_objects.get(pk=a.player).archived and Device.objects.filter(pk=a.device).exists()
    # old versions past their time, old days, idle rooms and asks, and the debug log: nothing else is ever deleted
    here = {str(f.relative_to(SERVER)) for f in SERVER.rglob("*.py")
            if not {".venv", "tests", "migrations"} & set(f.relative_to(SERVER).parts) and re.search(r"\.delete\(", f.read_text())}
    assert here == {"diag/record.py", "saves/tidy.py", "saves/points.py"}
