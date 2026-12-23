"""The codes in the admin: a world's invite and a player's friend code with their QR on the page; the private code only
behind Show, noted, and never for anyone but staff who may change players."""

import re
from pathlib import Path

import pytest
from django.contrib.admin.models import LogEntry
from django.contrib.auth.models import Permission, User
from django.test import Client

from accounts.models import Player
from fold.admin_tools import SITE, TAGS, code_with_qr
from tests.conftest import App

pytestmark = pytest.mark.django_db


def who(name, staff=True, perms=(), root=False):
    u = User.objects.create_user(name, password="pw-for-tests-only", is_staff=staff, is_superuser=root)
    u.user_permissions.set(Permission.objects.filter(codename__in=perms))
    c = Client()
    c.force_login(u)
    return c


def test_the_link_in_a_qr_is_the_apps_own():
    js = (Path(__file__).resolve().parents[2] / "kit" / "codes.js").read_text()
    assert re.search(r"SITE = '([^']+)'", js)[1] == SITE
    assert {k: re.search(rf"{k}: {{ words: \d, tag: '(\w)'", js)[1] for k in TAGS} == TAGS
    assert 'class="segno"' in code_with_qr("invite", "otter-maple") and "http" not in code_with_qr("invite", "otter-maple")


def test_friend_and_invite_codes_are_on_their_pages():
    boss, a = who("boss", root=True), App.new_player("Ann")
    world = a.post("/api/worlds", {"game": "cragmoor", "name": "Ours"})[1]["world"]["id"]
    assert b"None yet" in boss.get(f"/admin/accounts/player/{a.player}/change/").content
    assert b"None yet" in boss.get(f"/admin/worlds/world/{world}/change/").content
    friend = a.get("/api/me/friend-code")[1]["code"]
    invite = a.get(f"/api/worlds/{world}/invite")[1]["invite"]["code"]
    page = boss.get(f"/admin/accounts/player/{a.player}/change/").content.decode()
    assert friend in page and 'class="segno"' in page
    page = boss.get(f"/admin/worlds/world/{world}/change/").content.decode()
    assert f"<strong>{invite}</strong>" in page and 'class="segno"' in page


def test_the_private_code_is_only_behind_show_and_noted(caplog):
    boss, a = who("boss", root=True), App.new_player("Ann")
    url = f"/admin/accounts/player/{a.player}/private-code/"
    boss.get(f"/admin/accounts/player/?q={a.code}")
    for page in ("/admin/", "/admin/accounts/player/", f"/admin/accounts/player/?q={a.player}", "/admin/accounts/device/",
                 f"/admin/accounts/player/{a.player}/change/", url, url + "reset/"):
        r = boss.get(page)
        assert r.status_code == 200 and a.code not in r.content.decode(), page
    assert f"player/{a.player}/change" not in boss.get(f"/admin/accounts/player/?q={a.code}").content.decode(), "not searchable"
    assert not LogEntry.objects.exists()
    caplog.clear()
    r = boss.post(url)
    assert a.code in r.content.decode() and 'class="segno"' in r.content.decode() and "no-store" in r.headers["Cache-Control"]
    e = LogEntry.objects.get()
    assert (e.user.username, e.object_id, a.code in e.change_message + e.object_repr) == ("boss", a.player, False)
    assert a.code not in caplog.text
    history = boss.get(f"/admin/accounts/player/{a.player}/history/").content.decode()
    assert "Looked at the private code" in history and a.code not in history


def test_reset_gives_a_new_code_and_keeps_devices():
    boss, a = who("boss", root=True), App.new_player("Ann")
    r = boss.post(f"/admin/accounts/player/{a.player}/private-code/reset/", follow=True)
    new = Player.objects.get(pk=a.player).code
    assert new != a.code and new not in r.content.decode()
    assert App(ip="10.0.0.2").post("/api/signin", {"code": a.code})[0] == 404
    assert App(ip="10.0.0.3").post("/api/signin", {"code": new})[0] == 200
    assert a.get("/api/me")[0] == 200


def test_only_staff_who_may_change_players():
    a = App.new_player("Ann")
    out = [Client(), who("visitor", staff=False), who("viewer", perms=["view_player"]), who("nobody")]
    for c in out:
        for url in (f"/admin/accounts/player/{a.player}/private-code/", f"/admin/accounts/player/{a.player}/private-code/reset/"):
            for r in (c.get(url), c.post(url)):
                assert r.status_code in (302, 403) and a.code.encode() not in r.content
    assert Player.objects.get(pk=a.player).code == a.code and not LogEntry.objects.exists()
    # a player's own sign-in is nothing to the admin
    assert Client().get("/admin/accounts/player/", headers={"Authorization": f"Bearer {a.token}"}).status_code == 302
    assert who("helper", perms=["view_player", "change_player"]).post(f"/admin/accounts/player/{a.player}/private-code/").status_code == 200
