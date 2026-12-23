"""Restore points (saves/points.py): a whole world as it was on an earlier day, made as saves come in, and going back
to one: exactly that world for everyone, each player's own record as it is, undoable, and nothing older from a phone
(an old app's too) over it. They cost only what changed, and tidying keeps what they need."""

import random
from datetime import timedelta

import pytest
from django.conf import settings
from django.db.models import F, Sum
from django.utils import timezone

from saves.models import Piece, PieceRevision, RestorePoint, Store
from saves.tidy import tidy
from tests.conftest import App
from worlds import presence
from worlds.models import World

pytestmark = pytest.mark.django_db


def ms(ago=timedelta(0)):
    return int((timezone.now() - ago).timestamp() * 1000)


def put(key, v, ago=timedelta(0), base=None):
    return {"key": key, "data": {"v": v, "at": ms(ago)}, **({} if base is None else {"base": base})}


def world(name="Ours"):
    ann, bob = App.new_player("Ann"), App.new_player("Bob")
    _, a = ann.post("/api/worlds", {"game": "cragmoor", "name": name})
    wid = a["world"]["id"]
    _, i = ann.post(f"/api/worlds/{wid}/invites")
    assert bob.post("/api/join", {"code": i["invite"]["code"] if "invite" in i else i["code"]})[0] == 200
    return ann, bob, f"/api/worlds/{wid}"


def push(app, path, *pieces, **more):
    status, a = app.post(f"{path}/saves", {"pieces": list(pieces), **more})
    assert status == 200, a
    return a


def now(app, path):
    out, since = {}, 0
    while True:
        a = app.get(f"{path}/saves?since={since}")[1]
        for p in a["pieces"]:
            out[p["key"]] = None if p["deleted"] else p["data"]["v"]
        if not a["more"]:
            return {k: v for k, v in out.items() if v is not None}
        since = a["until"]


def a_day_passes(hours=24):
    """Everything that has happened so far was that much earlier."""
    gone = timedelta(hours=hours)
    Store.objects.update(updated_at=F("updated_at") - gone, rewound_at=F("rewound_at") - gone)
    World.all_objects.update(created_at=F("created_at") - gone)
    Piece.objects.update(updated_at=F("updated_at") - gone, archived_last=F("archived_last") - gone)
    PieceRevision.objects.update(saved_at=F("saved_at") - gone, archived_at=F("archived_at") - gone)
    RestorePoint.objects.update(at=F("at") - gone, made_at=F("made_at") - gone)


def days(app, path):
    status, a = app.get(f"{path}/points")
    assert status == 200, a
    return a["points"]


def test_a_day_is_a_point_and_going_back_is_that_world_and_can_be_undone():
    ann, bob, path = world()
    push(ann, path, put("meta", {"day": 1, "savedAt": 5}), put("0,0", "house"), put("1,0", "hill"), put(f"player.{ann.player}", "ann 1"))
    push(bob, path, put(f"player.{bob.player}", "bob 1"))
    assert days(ann, path) == []
    a_day_passes()
    push(ann, path, put("0,0", "ruin"), put("2,0", "new tower"), {"key": "1,0", "deleted": True}, put(f"player.{ann.player}", "ann 2"))
    push(bob, path, put("0,0", "worse ruin"))
    assert [p["why"] for p in days(ann, path)] == ["day"]
    today = now(bob, path)
    status, _ = ann.post(f"{path}/points/{days(ann, path)[0]['id']}/restore")
    assert status == 200
    w = now(bob, path)
    assert w["0,0"] == "house" and w["1,0"] == "hill" and "2,0" not in w and w["meta"]["day"] == 1
    assert w["meta"]["savedAt"] > ms() - 60000  # (or a phone would put its own newer-looking copy back)
    assert w[f"player.{ann.player}"] == "ann 2" and w[f"player.{bob.player}"] == "bob 1"  # bags stay
    points = days(ann, path)
    assert [p["why"] for p in points] == ["back", "day"]
    ann.post(f"{path}/points/{points[0]['id']}/restore")
    back = now(bob, path)
    assert {k: v for k, v in back.items() if k != "meta"} == {k: v for k, v in today.items() if k != "meta"}


def test_only_the_owner_and_only_when_nobody_is_in_it():
    ann, bob, path = world()
    push(ann, path, put("0,0", 1))
    a_day_passes()
    push(ann, path, put("0,0", 2))
    pid = days(ann, path)[0]["id"]
    assert bob.get(f"{path}/points")[0] == 403 and bob.post(f"{path}/points/{pid}/restore")[0] == 403
    assert App.new_player("Cat").get(f"{path}/points")[0] == 404
    other, _, elsewhere = world("Other")
    assert other.post(f"{elsewhere}/points/{pid}/restore")[0] == 404
    wid = path.rsplit("/", 1)[1]
    presence.enter(wid, {"device": bob.device, "player": bob.player, "name": "Bob", "color": "", "icon": "", "channel": "x"})
    status, a = ann.post(f"{path}/points/{pid}/restore")
    assert status == 409 and a["error"] == "playing" and a["names"] == ["Bob"]
    presence.leave(bob.device)
    World.objects.filter(pk=wid).update(host_device=bob.device, lease_until=timezone.now() + timedelta(seconds=30))
    assert ann.post(f"{path}/points/{pid}/restore")[0] == 409
    assert now(ann, path)["0,0"] == 2


def test_nothing_from_before_gets_over_the_restored_world():
    ann, bob, path = world()
    push(ann, path, put("0,0", "house"), put("1,0", "hill"))
    a_day_passes()
    push(ann, path, put("0,0", "ruin"))
    old = ann.get(f"{path}/saves?since=0")[1]
    base = {p["key"]: p["rev"] for p in old["pieces"]}
    ann.post(f"{path}/points/{days(ann, path)[0]['id']}/restore")
    # an old app that was offline: its unsent changes, of pieces it had and of one nobody has seen
    hour = timedelta(hours=1)
    a = push(bob, path, put("0,0", "bob's ruin", hour, base["0,0"]), put("1,0", "bob's hole", hour, base["1,0"]), put("9,9", "bob's hut", hour, 0),
             put(f"player.{bob.player}", "bob's bag", hour, 0))
    assert {p["key"] for p in a["kept"]} == {"0,0", "1,0", "9,9"} and a["conflicts"] == []
    # and its deletes: a conflict, answered with the piece
    a = push(ann, path, {"key": "1,0", "deleted": True, "base": base["1,0"]})
    assert [p["key"] for p in a["conflicts"]] == ["1,0"]
    # a newer app says how far it has read: refused until it has read past the going back
    status, e = bob.post(f"{path}/saves", {"pieces": [put("5,5", "built since, on the old world")], "since": old["seq"]})
    assert status == 409 and e["error"] == "rewound"
    w = now(ann, path)
    assert w["0,0"] == "house" and w["1,0"] == "hill" and "9,9" not in w and "5,5" not in w and w[f"player.{bob.player}"] == "bob's bag"
    got = bob.get(f"{path}/saves?since={old['seq']}")[1]
    assert old["seq"] < got["rewound"] <= got["until"]
    push(bob, path, put("5,5", "built on the restored one"), since=got["until"])
    assert now(ann, path)["5,5"] == "built on the restored one"


def test_an_update_makes_a_point_first():
    ann, _, path = world()
    push(ann, path, put("meta", {"sv": 1}))
    push(ann, path, put("meta", {"sv": 2}), point="update")
    push(ann, path, put("meta", {"sv": 2, "n": 1}))
    points = days(ann, path)
    assert [p["why"] for p in points] == ["update"]
    ann.post(f"{path}/points/{points[0]['id']}/restore")
    assert now(ann, path)["meta"] == {"sv": 1}


def test_every_point_stays_true_however_the_world_changes_and_is_tidied(settings):
    settings.KEEP_VERSIONS, settings.KEEP_DAYS, settings.ARCHIVE_EVERY_SECS = 1, 0, 600
    ann, bob, path = world()
    dice, was = random.Random(4), {}
    push(ann, path, put("0,0", 0))
    for day in range(6):
        a_day_passes()
        before = now(ann, path)
        for n in range(12):
            key = f"{dice.randrange(5)},0"
            push(dice.choice([ann, bob]), path, put(key, f"{day}.{n}")) if dice.random() < 0.75 else push(ann, path, {"key": key, "deleted": True})
            if n == 0:
                newest = days(ann, path)[0]
                was[newest["id"]] = before
        tidy()
    assert len(was) == 6
    for pid, then in was.items():
        assert ann.post(f"{path}/points/{pid}/restore")[0] == 200
        tidy()
        assert now(ann, path) == then
    store = Store.objects.get(world__isnull=False)
    assert store.size == Piece.objects.filter(store=store).aggregate(n=Sum("size"))["n"]


def test_points_cost_only_what_changed_and_go_after_two_weeks(settings):
    ann, _, path = world()
    big = "x" * 1000
    push(ann, path, *[put(f"{i},0", big) for i in range(50)])
    for day in range(20):
        a_day_passes()
        push(ann, path, put("0,0", f"{day}{big}"))
    assert len(days(ann, path)) == 20
    assert PieceRevision.objects.count() <= 20  # one piece a day changed: no copies of the other 49
    tidy()
    assert len(days(ann, path)) in (13, 14)
    a_day_passes(24 * 60)
    tidy()
    assert len(days(ann, path)) == settings.KEEP_POINTS
    # over its quota a world lets go of points, never of the newest, nor of a save
    push(ann, path, *[put(f"{i},0", f"new{big}") for i in range(50)])
    settings.WORLD_QUOTA_BYTES = 1000
    tidy()
    assert len(days(ann, path)) == settings.KEEP_POINTS and len(now(ann, path)) == 50
