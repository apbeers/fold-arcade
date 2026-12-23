"""A deleted world is only archived: its owner brings it back for everyone in it, and a delete decided before that
(a phone that was offline, or an older app) doesn't take it away again."""

import pytest

from tests.conftest import App
from worlds.models import World

pytestmark = pytest.mark.django_db


def shared_world():
    ann, bob = App.new_player("Ann"), App.new_player("Bob", ip="10.0.0.2")
    w = ann.post("/api/worlds", {"game": "cragmoor", "name": "Riverside"})[1]["world"]["id"]
    code = ann.get(f"/api/worlds/{w}/invite")[1]["invite"]["code"]
    assert bob.post("/api/join", {"code": code})[0] == 200
    ann.post(f"/api/worlds/{w}/saves", {"pieces": [{"key": "meta", "data": {"day": 3}}, {"key": "0,0", "data": [1]}]})
    return ann, bob, w


def saved(app, w):
    return {p["key"]: p["data"] for p in app.get(f"/api/worlds/{w}/saves")[1]["pieces"] if not p["deleted"]}


def ids(app):
    return [w["id"] for w in app.get("/api/worlds")[1]["worlds"]]


def test_the_owner_restores_a_deleted_world_for_everyone():
    ann, bob, w = shared_world()
    assert ann.get("/api/worlds/archived")[1]["worlds"] == []
    assert ann.delete(f"/api/worlds/{w}")[1] == {"ok": True}
    assert ids(ann) == ids(bob) == [] and bob.get("/api/worlds")[1]["gone"] == [w]
    listed = ann.get("/api/worlds/archived")[1]["worlds"]
    assert [(x["id"], x["name"], x["members"]) for x in listed] == [(w, "Riverside", 2)] and listed[0]["archived"]
    # only the owner: a member neither sees it there nor restores it
    assert bob.get("/api/worlds/archived")[1]["worlds"] == []
    assert bob.post(f"/api/worlds/{w}/restore")[0] == 404 and ids(ann) == []
    status, body = ann.post(f"/api/worlds/{w}/restore")
    assert status == 200 and body["world"]["restores"] == 1
    assert ids(ann) == ids(bob) == [w] and bob.get("/api/worlds")[1]["gone"] == []
    assert saved(ann, w) == saved(bob, w) == {"meta": {"day": 3}, "0,0": [1]}
    assert ann.post(f"/api/worlds/{w}/restore")[1]["world"]["restores"] == 1  # again: harmless


def test_a_delete_from_before_the_restore_does_nothing():
    ann, bob, w = shared_world()
    ann.delete(f"/api/worlds/{w}?restores=0")
    ann.post(f"/api/worlds/{w}/restore")
    # her other phone was offline since it was deleted there too; an older app says no number
    assert ann.delete(f"/api/worlds/{w}?restores=0")[1] == {"ok": True, "kept": True}
    assert ann.delete(f"/api/worlds/{w}")[1] == {"ok": True, "kept": True}
    assert ids(ann) == ids(bob) == [w]
    assert ann.delete(f"/api/worlds/{w}?restores=1")[1] == {"ok": True} and ids(bob) == []  # meant now
    assert ann.delete(f"/api/worlds/{w}?restores=x")[0] in (400, 404)


def test_a_delete_meant_only_for_a_world_of_ones_own():
    ann, bob, w = shared_world()
    assert ann.delete(f"/api/worlds/{w}?alone=1")[1] == {"ok": True, "kept": True} and ids(bob) == [w]
    bob.delete(f"/api/worlds/{w}/members/{bob.player}")
    assert ann.delete(f"/api/worlds/{w}?alone=1")[1] == {"ok": True} and ids(ann) == []


def test_restored_by_staff_counts_too():
    ann, _, w = shared_world()
    ann.delete(f"/api/worlds/{w}")
    World.all_objects.get(pk=w).restore()
    assert ann.delete(f"/api/worlds/{w}")[1]["kept"] and ids(ann) == [w]
