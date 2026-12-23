"""Worlds and rooms over HTTP: create, list, owner-only settings and invites, invite codes and
New code, joining, removing members, saves only for worlds, rooms closing when idle."""

import time
import uuid
from datetime import timedelta

import pytest
from django.utils import timezone

from tests.conftest import App
from worlds import presence
from worlds.models import World

pytestmark = pytest.mark.django_db


def make_world(owner, **extra):
    status, body = owner.post("/api/worlds", {"game": "cragmoor", "name": "Riverside", **extra})
    assert status == 201, body
    return body["world"]


def test_create_list_and_register_offline_world_id():
    owner = App.new_player()
    wid = str(uuid.uuid4())
    w = make_world(owner, id=wid)
    assert w["id"] == wid and w["role"] == "owner" and w["open_without_owner"] and w["persistent"]
    assert owner.post("/api/worlds", {"game": "cragmoor", "name": "Riverside", "id": wid})[0] == 200  # idempotent
    other = App.new_player()
    assert other.post("/api/worlds", {"game": "cragmoor", "name": "X", "id": wid})[1]["error"] == "id_taken"
    assert [x["id"] for x in owner.get("/api/worlds?game=cragmoor")[1]["worlds"]] == [wid]
    assert owner.get("/api/worlds?game=karts")[1]["worlds"] == []
    assert other.get(f"/api/worlds/{wid}")[0] == 404


def test_invite_new_code_and_owner_only():
    owner, a, b, c = (App.new_player() for _ in range(4))
    w = make_world(owner)
    always = owner.get(f"/api/worlds/{w['id']}/invite")[1]["invite"]
    assert always["mode"] == "always" and len(always["code"].split("-")) == 4
    assert owner.get(f"/api/worlds/{w['id']}/invite")[1]["invite"]["code"] == always["code"]  # same until New code
    peek = a.post("/api/invites/peek", {"code": always["code"]})[1]
    assert peek["world"]["name"] == "Riverside" and peek["world"]["member"] is False
    assert a.post("/api/join", {"code": always["code"]})[1]["world"]["role"] == "member"
    assert b.post("/api/join", {"code": always["code"]})[0] == 200  # Always: again and again
    # anyone in it can invite, with the same code; New code and the settings are the owner's, and outsiders see nothing
    assert a.get(f"/api/worlds/{w['id']}/invite")[1]["invite"]["code"] == always["code"]
    assert a.post(f"/api/worlds/{w['id']}/invites", {"mode": "always"})[1]["invite"]["code"] == always["code"]
    assert a.post(f"/api/worlds/{w['id']}/invites/reset")[1]["error"] == "owner_only"
    assert c.get(f"/api/worlds/{w['id']}/invite")[0] == 404
    assert a.patch(f"/api/worlds/{w['id']}", {"name": "Mine"})[1]["error"] == "owner_only"
    assert c.post("/api/join", {"code": always["code"]})[0] == 200
    d = App.new_player()
    # an older app's one-time code: refused, never answered with one that keeps working
    assert owner.post(f"/api/worlds/{w['id']}/invites", {"mode": "once"})[1]["error"] == "retired"
    assert owner.post(f"/api/worlds/{w['id']}/invites", {"mode": "always"})[1]["invite"]["code"] == always["code"]
    # New code revokes every older code
    fresh = owner.post(f"/api/worlds/{w['id']}/invites/reset")[1]["invite"]
    assert fresh["code"] != always["code"]
    assert d.post("/api/join", {"code": always["code"]})[1]["error"] == "code_invalid"
    assert d.post("/api/join", {"code": fresh["code"]})[0] == 200
    members = owner.get(f"/api/worlds/{w['id']}/members")[1]["members"]
    assert len(members) == 5 and members[0]["role"] == "owner"


def test_membership_is_permanent_on_every_device_and_owner_can_remove():
    owner, guest = App.new_player(), App.new_player()
    w = make_world(owner)
    guest.post("/api/join", {"code": owner.get(f"/api/worlds/{w['id']}/invite")[1]["invite"]["code"]})
    guest_pc = App().adopt(App().post("/api/signin", {"code": guest.code})[1])
    assert [x["id"] for x in guest_pc.get("/api/worlds")[1]["worlds"]] == [w["id"]]
    assert guest.delete(f"/api/worlds/{w['id']}/members/{owner.player}")[1]["error"] == "owner_only"
    assert owner.delete(f"/api/worlds/{w['id']}/members/{guest.player}")[0] == 200
    assert guest_pc.get("/api/worlds")[1]["worlds"] == []
    assert owner.delete(f"/api/worlds/{w['id']}/members/{owner.player}")[1]["error"] == "owner_stays"


def test_settings_and_delete():
    owner, guest = App.new_player(), App.new_player()
    w = make_world(owner)
    code = owner.get(f"/api/worlds/{w['id']}/invite")[1]["invite"]["code"]
    guest.post("/api/join", {"code": code})
    r = owner.patch(f"/api/worlds/{w['id']}", {"open_without_owner": False, "name": "Hilltop"})[1]["world"]
    assert r["open_without_owner"] is False and r["name"] == "Hilltop"
    assert owner.delete(f"/api/worlds/{w['id']}")[0] == 200
    assert guest.get("/api/worlds")[1]["worlds"] == []
    assert App.new_player().post("/api/join", {"code": code})[1]["error"] == "code_invalid"


def test_world_saves_are_shared_by_members_only():
    owner, guest, stranger = App.new_player(), App.new_player(), App.new_player()
    w = make_world(owner)
    guest.post("/api/join", {"code": owner.get(f"/api/worlds/{w['id']}/invite")[1]["invite"]["code"]})
    owner.post(f"/api/worlds/{w['id']}/saves", {"pieces": [{"key": "meta", "data": {"seed": 7}},
                                                          {"key": "chunk:0:0", "data": "AAEC"}]})
    got = guest.get(f"/api/worlds/{w['id']}/saves?since=0")[1]
    assert got["seq"] == 2 and {p["key"] for p in got["pieces"]} == {"meta", "chunk:0:0"}
    assert stranger.get(f"/api/worlds/{w['id']}/saves")[0] == 404
    assert owner.get("/api/worlds")[1]["worlds"][0]["seq"] == 2


def test_rooms_have_no_saves_and_close_when_idle():
    host, racer = App.new_player(), App.new_player()
    status, body = host.post("/api/worlds", {"game": "karts", "name": "Race", "persistent": False, "max_members": 2})
    room = body["world"]
    assert status == 201 and room["persistent"] is False and room["max_members"] == 2
    assert host.get(f"/api/worlds/{room['id']}/saves")[1]["error"] == "not_persistent"
    code = host.get(f"/api/worlds/{room['id']}/invite")[1]["invite"]["code"]
    assert racer.post("/api/invites/peek", {"code": code})[0] == 200
    # nobody present for ROOM_IDLE_SECS: the room is gone, its codes with it
    World.objects.filter(id=room["id"]).update(updated_at=timezone.now() - timedelta(seconds=121))
    assert racer.post("/api/invites/peek", {"code": code})[1]["error"] == "code_invalid"
    assert host.get(f"/api/worlds/{room['id']}")[0] == 404
    assert host.get("/api/worlds")[1]["worlds"] == []


def test_room_is_full_at_max_members():
    host, a, b = App.new_player(), App.new_player(), App.new_player()
    room = host.post("/api/worlds", {"game": "karts", "name": "Race", "persistent": False, "max_members": 2})[1]["world"]
    code = host.get(f"/api/worlds/{room['id']}/invite")[1]["invite"]["code"]
    assert a.post("/api/join", {"code": code})[0] == 200
    assert b.post("/api/join", {"code": code})[1]["error"] == "world_full"


def test_a_restarted_server_gives_a_room_time_to_fill_again(monkeypatch):
    host = App.new_player()
    room = host.post("/api/worlds", {"game": "karts", "name": "Race", "persistent": False})[1]["world"]
    World.objects.filter(id=room["id"]).update(updated_at=timezone.now() - timedelta(minutes=10))
    monkeypatch.setattr(presence, "started", time.monotonic())  # just started: nobody seems to be anywhere
    assert [w["id"] for w in host.get("/api/worlds")[1]["worlds"]] == [room["id"]]
    monkeypatch.setattr(presence, "started", time.monotonic() - 121)
    assert host.get("/api/worlds")[1]["worlds"] == []


def test_a_removed_player_stays_out_until_the_owner_invites_them_again():
    owner, guest, other = App.new_player(), App.new_player(), App.new_player()
    w = make_world(owner, persistent=False)
    code = owner.get(f"/api/worlds/{w['id']}/invite")[1]["invite"]["code"]
    guest.post("/api/join", {"code": code})
    # leaving by yourself: the same code still works
    assert guest.delete(f"/api/worlds/{w['id']}/members/{guest.player}")[0] == 200
    assert guest.post("/api/join", {"code": code})[0] == 200
    assert owner.delete(f"/api/worlds/{w['id']}/members/{guest.player}")[0] == 200
    assert guest.post("/api/join", {"code": code})[1]["error"] == "code_invalid"
    # still the owner's friend, but a room of theirs isn't open to them any more: they must ask
    assert guest.post("/api/me/friends/join", {"world": w["id"]})[1]["error"] == "ask_needed"
    fresh = owner.get(f"/api/worlds/{w['id']}/invite")[1]["invite"]["code"]
    assert fresh != code and other.post("/api/join", {"code": fresh})[0] == 200
    assert guest.post("/api/join", {"code": fresh})[0] == 200
    assert guest.post("/api/me/friends/join", {"world": w["id"]})[0] == 200


def test_a_member_invites_anyone_but_whoever_the_owner_removed():
    owner, guest, other, late = (App.new_player() for _ in range(4))
    w = make_world(owner)
    path = f"/api/worlds/{w['id']}/invite"
    code = owner.get(path)[1]["invite"]["code"]
    for p in (guest, other):
        assert p.post("/api/join", {"code": code})[0] == 200
    assert owner.delete(f"/api/worlds/{w['id']}/members/{guest.player}")[0] == 200
    # a member's code, before or after the owner's: friends yes, the removed one no
    theirs = other.get(path)[1]["invite"]["code"]
    for path2 in ("/api/invites/peek", "/api/join"):
        assert guest.post(path2, {"code": theirs})[1]["error"] == "removed"
    assert late.post("/api/join", {"code": theirs})[0] == 200
    mine = owner.get(path)[1]["invite"]["code"]
    assert mine != theirs and other.get(path)[1]["invite"]["code"] == theirs
    assert guest.post("/api/join", {"code": theirs})[1]["error"] == "removed"
    # the owner's: back in, and one code for everyone again
    assert guest.post("/api/join", {"code": mine})[0] == 200
    codes = {p.get(path)[1]["invite"]["code"] for p in (owner, other, guest)}
    assert len(codes) == 1 and codes <= {mine, theirs}


def test_bad_input():
    owner = App.new_player()
    assert owner.post("/api/worlds", {"game": "Crag Moor", "name": "x"})[0] == 400
    assert owner.post("/api/worlds", {"game": "cragmoor", "name": ""})[0] == 400
    assert owner.post("/api/worlds", {"game": "cragmoor", "name": "x", "max_members": 99})[0] == 400
    assert owner.post("/api/join", {"code": 5})[1]["error"] == "code_invalid"


@pytest.mark.django_db(transaction=True)
def test_one_time_codes_from_before_never_become_codes_that_keep_working():
    from django.db import connection
    from django.db.migrations.executor import MigrationExecutor

    app = App.new_player()
    w = make_world(app)
    def to(name):
        ex = MigrationExecutor(connection)
        name = name or ex.loader.graph.leaf_nodes("worlds")[0][1]  # None: the newest
        ex.migrate([("worlds", name)])
        return ex.loader.project_state([("worlds", name)]).apps.get_model("worlds", "Invite")
    try:
        old = to("0002_removed")
        old.objects.create(world_id=w["id"], code="acorn-amber-anchor-apple", mode="once")
        old.objects.create(world_id=w["id"], code="acorn-amber-anchor-arrow", mode="always")
    finally:
        to(None)
    late = App.new_player(ip="10.0.0.9")
    assert late.post("/api/join", {"code": "acorn-amber-anchor-apple"})[1]["error"] == "code_invalid"
    assert late.post("/api/join", {"code": "acorn-amber-anchor-arrow"})[0] == 200
