"""Cloud saves: push and pull incrementally across a player's devices, compare-and-set conflicts,
deletes as tombstones, archiving and staff restore, limits and quotas, paging."""

import pytest
from django.test import override_settings

from saves.models import Piece, PieceRevision
from saves.services import restore_revision
from tests.conftest import App
from worlds import presence

pytestmark = pytest.mark.django_db


def two_devices():
    phone = App.new_player()
    pc = App().adopt(App().post("/api/signin", {"code": phone.code})[1])
    return phone, pc


def test_push_then_pull_incrementally_on_another_device():
    phone, pc = two_devices()
    status, r = phone.post("/api/me/saves/snake", {"pieces": [{"key": "save", "data": {"score": 3}},
                                                             {"key": "hi", "data": [10, 9]}]})
    assert status == 200 and r["seq"] == 2 and not r["conflicts"]
    first = pc.get("/api/me/saves/snake?since=0")[1]
    assert first["until"] == 2 and not first["more"]
    assert {p["key"]: p["data"] for p in first["pieces"]} == {"save": {"score": 3}, "hi": [10, 9]}
    # only what changed since
    pc.post("/api/me/saves/snake", {"pieces": [{"key": "save", "data": {"score": 5}}]})
    later = phone.get(f"/api/me/saves/snake?since={2}")[1]
    assert [(p["key"], p["rev"], p["data"]) for p in later["pieces"]] == [("save", 3, {"score": 5})]
    assert phone.get("/api/me/saves/snake?since=3")[1]["pieces"] == []
    # unchanged data doesn't bump the revision
    assert phone.post("/api/me/saves/snake", {"pieces": [{"key": "save", "data": {"score": 5}}]})[1]["seq"] == 3
    stores = phone.get("/api/me/stores")[1]["stores"]
    assert [(s["game"], s["seq"]) for s in stores] == [("snake", 3)]


def test_platform_settings_and_unknown_store():
    phone, pc = two_devices()
    assert pc.get("/api/me/saves/platform")[1] == {"seq": 0, "until": 0, "more": False, "reset": False, "pieces": []}
    phone.post("/api/me/saves/platform", {"pieces": [{"key": "favourites", "data": ["snake"]}]})
    assert pc.get("/api/me/saves/platform")[1]["pieces"][0]["data"] == ["snake"]
    assert pc.get("/api/me/saves/Bad Game!")[0] in (400, 404)


def test_compare_and_set_conflict_returns_server_copy():
    phone, pc = two_devices()
    phone.post("/api/me/saves/cragmoor", {"pieces": [{"key": "opts", "data": {"fov": 70}}]})
    status, r = pc.post("/api/me/saves/cragmoor", {"pieces": [{"key": "opts", "data": {"fov": 90}, "base": 0},
                                                             {"key": "new", "data": 1, "base": 0}]})
    assert status == 200
    assert [c["key"] for c in r["conflicts"]] == ["opts"] and r["conflicts"][0]["data"] == {"fov": 70}
    assert [s["key"] for s in r["saved"]] == ["new"]
    # merge and push against the revision seen
    r = pc.post("/api/me/saves/cragmoor", {"pieces": [{"key": "opts", "data": {"fov": 80}, "base": 1}]})[1]
    assert not r["conflicts"] and r["saved"][0]["rev"] == 3


def test_delete_is_a_tombstone_and_archived():
    phone, pc = two_devices()
    phone.post("/api/me/saves/snake", {"pieces": [{"key": "save", "data": {"a": 1}}]})
    r = phone.post("/api/me/saves/snake", {"pieces": [{"key": "save", "deleted": True}]})[1]
    assert r["saved"][0]["rev"] == 2
    got = pc.get("/api/me/saves/snake?since=1")[1]["pieces"]
    assert got == [{"key": "save", "rev": 2, "updated": got[0]["updated"], "deleted": True, "data": None}]
    assert PieceRevision.objects.filter(piece__key="save", deleted=False).count() == 1


@override_settings(ARCHIVE_EVERY_SECS=3600)
def test_archive_keeps_old_versions_at_most_every_gap_and_restore_works():
    phone, pc = two_devices()
    for v in range(5):
        phone.post("/api/me/saves/snake", {"pieces": [{"key": "save", "data": {"v": v}}]})
    piece = Piece.objects.get(key="save")
    assert [r.data for r in piece.revisions.all()] == ['{"v":0}']  # one archived within the hour
    restore_revision(piece.revisions.get())
    got = pc.get("/api/me/saves/snake?since=5")[1]["pieces"]
    assert got[0]["data"] == {"v": 0} and got[0]["rev"] == 6
    assert sorted(r.data for r in piece.revisions.all()) == ['{"v":0}', '{"v":4}']  # the replaced one kept


def test_players_cannot_see_each_others_saves():
    a, b = App.new_player(), App.new_player()
    a.post("/api/me/saves/snake", {"pieces": [{"key": "save", "data": 1}]})
    assert b.get("/api/me/saves/snake")[1]["pieces"] == []


@override_settings(PIECE_MAX_BYTES=100, PLAYER_QUOTA_BYTES=250)
def test_limits():
    a = App.new_player()
    assert a.post("/api/me/saves/x", {"pieces": [{"key": "big", "data": "x" * 200}]})[1]["error"] == "too_big"
    assert a.post("/api/me/saves/x", {"pieces": [{"key": "has space", "data": 1}]})[0] == 400
    assert a.post("/api/me/saves/x", {"pieces": [{"key": "a", "data": 1}, {"key": "a", "data": 2}]})[0] == 400
    assert a.post("/api/me/saves/x", {"pieces": []})[0] == 400
    assert a.post("/api/me/saves/x", {"pieces": [{"key": "a", "data": "x" * 90}]})[0] == 200
    assert a.post("/api/me/saves/y", {"pieces": [{"key": "b", "data": "x" * 90}]})[0] == 200
    assert a.post("/api/me/saves/z", {"pieces": [{"key": "c", "data": "x" * 90}]})[1]["error"] == "quota_full"
    # shrinking is always allowed
    assert a.post("/api/me/saves/x", {"pieces": [{"key": "a", "data": 1}]})[0] == 200


@override_settings(PULL_MAX_PIECES=3)
def test_pull_pages_and_reset():
    a = App.new_player()
    a.post("/api/me/saves/cragmoor", {"pieces": [{"key": f"c:{i}", "data": i} for i in range(7)]})
    since, keys = 0, []
    while True:
        page = a.get(f"/api/me/saves/cragmoor?since={since}")[1]
        keys += [p["key"] for p in page["pieces"]]
        since = page["until"]
        if not page["more"]:
            break
    assert keys == [f"c:{i}" for i in range(7)] and since == 7
    assert a.get("/api/me/saves/cragmoor?since=99")[1]["reset"] is True


# ---------------------------------------------------------------- who may write in a shared world


def shared_world():
    """An owner and a friend in a world with two chunks, and what each sends."""
    ann, bob = App.new_player("Ann"), App.new_player("Bob", ip="10.0.0.2")
    w = ann.post("/api/worlds", {"game": "cragmoor", "name": "Ours"})[1]["world"]["id"]
    assert bob.post("/api/join", {"code": ann.get(f"/api/worlds/{w}/invite")[1]["invite"]["code"]})[0] == 200
    r = ann.post(f"/api/worlds/{w}/saves", {"pieces": [{"key": "meta", "data": {"day": 3}}, {"key": "0,0", "data": "land"}]})[1]
    assert r["seq"] == 2
    return ann, bob, w


def host(app, w):
    """This device is in the world and hosts it."""
    presence.enter(w, {"device": app.device, "player": app.player, "name": "x", "color": "#000000", "icon": "x",
                       "channel": f"test-{app.device}"})
    status, r = app.post(f"/api/worlds/{w}/host/claim")
    assert status == 200, r
    return r["epoch"]


def pieces(app, w):
    return {p["key"]: p["data"] for p in app.get(f"/api/worlds/{w}/saves")[1]["pieces"] if not p["deleted"]}


def test_a_member_cannot_delete_from_a_shared_world_but_the_owner_can():
    ann, bob, w = shared_world()
    r = bob.post(f"/api/worlds/{w}/saves", {"pieces": [{"key": k, "deleted": True, "base": i + 1}
                                                       for i, k in enumerate(["meta", "0,0"])]})[1]
    # an older app is told it's done (so it stops asking); a newer one gets the pieces back in `kept`
    assert [s["key"] for s in r["saved"]] == ["meta", "0,0"] and not r["conflicts"]
    assert {p["key"]: p["data"] for p in r["kept"]} == {"meta": {"day": 3}, "0,0": "land"}
    assert pieces(ann, w) == {"meta": {"day": 3}, "0,0": "land"}
    # playing alone he may still save changes to it; the owner may delete
    assert bob.post(f"/api/worlds/{w}/saves", {"pieces": [{"key": "0,0", "data": "dug", "base": 2}]})[1]["saved"]
    ann.post(f"/api/worlds/{w}/saves", {"pieces": [{"key": "0,0", "deleted": True}]})
    assert pieces(ann, w) == {"meta": {"day": 3}}


def test_while_someone_hosts_only_the_host_saves_the_world():
    ann, bob, w = shared_world()
    epoch = host(bob, w)
    late = {"pieces": [{"key": "meta", "data": {"day": 1}, "base": 1}]}
    r = ann.post(f"/api/worlds/{w}/saves", late)[1]
    assert r["hosted"] is True and not r["saved"] and r["conflicts"][0]["data"] == {"day": 3}
    ok = {"pieces": [{"key": "meta", "data": {"day": 4}, "base": 1}, {"key": "0,0", "deleted": True, "base": 2}]}
    assert bob.post(f"/api/worlds/{w}/saves", {**ok, "epoch": epoch - 1})[1]["hosted"] is True  # an old hosting
    assert len(bob.post(f"/api/worlds/{w}/saves", {**ok, "epoch": epoch})[1]["saved"]) == 2  # deletes too
    # nobody hosting: anyone who played alone uploads again
    bob.post(f"/api/worlds/{w}/host/release", {"epoch": epoch})
    r = ann.post(f"/api/worlds/{w}/saves", {"pieces": [{"key": "meta", "data": {"day": 5}, "base": 3}]})[1]
    assert not r["hosted"] and r["saved"]


def test_a_players_own_record_is_theirs_alone():
    ann, bob, w = shared_world()
    host(ann, w)
    mine = f"player.{bob.player}"
    assert bob.post(f"/api/worlds/{w}/saves", {"pieces": [{"key": mine, "data": {"bag": 1}, "base": 0}]})[1]["saved"]
    r = ann.post(f"/api/worlds/{w}/saves", {"pieces": [{"key": mine, "data": {"bag": 0}}]})[1]
    assert r["kept"][0]["data"] == {"bag": 1} and pieces(ann, w)[mine] == {"bag": 1}


def test_each_player_finds_the_last_version_they_wrote_themselves():
    ann, bob, w = shared_world()
    path = f"/api/worlds/{w}/saves"
    assert bob.get(f"{path}?mine=meta")[1] == {"piece": None}
    bob.post(path, {"pieces": [{"key": "meta", "data": {"day": 4, "bag": "bob"}, "base": 1}]})
    ann.post(path, {"pieces": [{"key": "meta", "data": {"day": 5, "bag": "ann"}, "base": 3}]})  # seconds later
    assert bob.get(f"{path}?mine=meta")[1]["piece"]["data"]["bag"] == "bob"
    assert ann.get(f"{path}?mine=meta")[1]["piece"]["data"]["bag"] == "ann"


def test_worlds_gone_are_said_outright():
    ann, bob, w = shared_world()
    assert bob.get("/api/worlds")[1]["gone"] == []
    bob.delete(f"/api/worlds/{w}/members/{bob.player}")
    assert bob.get("/api/worlds")[1]["gone"] == [w] and ann.get("/api/worlds")[1]["gone"] == []
    ann.delete(f"/api/worlds/{w}")
    got = ann.get("/api/worlds")[1]
    assert got["gone"] == [w] and got["worlds"] == []
