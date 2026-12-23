"""Save files in the admin: taking one, putting one back, what is refused, and who may. (What a phone makes of them:
tools/tests/bots/kit-save-files.mjs.)"""

import json

import pytest
from django.contrib.admin.models import LogEntry
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client

from saves.models import Piece, PieceRevision, Store
from tests.conftest import App
from tests.test_admin_codes import who
from worlds import presence

pytestmark = pytest.mark.django_db


@pytest.fixture
def boss():
    return who("boss", root=True)


def piece(key, v, at=1000):
    return {"key": key, "data": {"v": v, "at": at, "sv": 1}}


@pytest.fixture
def ann():
    a = App.new_player("Ann")
    a.post("/api/me/saves/snake", {"pieces": [piece("save/slot", {"score": 7}), piece("scores/list", [40]), piece("~save%2Fodd%20%C3%A9", 1)]})
    a.post("/api/me/saves/platform", {"pieces": [piece("settings/theme", "dusk")]})
    a.world = a.post("/api/worlds", {"game": "cragmoor", "name": "Ours"})[1]["world"]["id"]
    a.post(f"/api/worlds/{a.world}/saves", {"pieces": [piece("meta", {"seed": 1, "savedAt": 5}), piece("0,0", "house"), piece(f"player.{a.player}", "bag 1")]})
    a.get(f"/api/worlds/{a.world}/invite"), a.get("/api/me/friend-code")
    return a


def take(c, url):
    r = c.get(url)
    assert r.status_code == 200 and "attachment" in r.headers["Content-Disposition"]
    return json.loads(b"".join(r))


def put(c, url, data, **form):
    raw = data if isinstance(data, bytes) else json.dumps(data).encode()
    r = c.post(url, {"file": SimpleUploadedFile("f.json", raw, "application/json"), **form}, follow=True)
    assert r.status_code == 200
    return " ".join(str(m) for m in r.context["messages"])


def world_url(a, what):
    return f"/admin/worlds/world/{a.world}/{what}/"


def player_url(a, what):
    return f"/admin/accounts/player/{a.player}/{what}/"


def now_in(a, path):
    return {p["key"]: p["data"]["v"] for p in a.get(f"{path}?since=0")[1]["pieces"] if not p["deleted"]}


def test_files_hold_the_saves_and_no_secrets(boss, ann):
    left = ann.post("/api/worlds", {"game": "cragmoor", "name": "Old"})[1]["world"]["id"]
    ann.delete(f"/api/worlds/{left}")
    d = take(boss, player_url(ann, "save-file"))
    assert (d["kind"], d["version"]) == ("fold-arcade-backup", 2)
    assert dict(d["small"]) == {"snake/scores/list": [40], "platform/settings/theme": "dusk"}
    assert dict(d["big"])["snake/save/slot"] == {"score": 7} and dict(d["big"])["snake/save/odd é"] == 1
    assert dict(d["big"])[f"cragmoor/world.{ann.world}/0,0"] == "house"
    [[cid, meta]] = d["archived"]
    assert cid == f"w:cragmoor/world.{left}" and meta["name"] == "Old" and meta["gone"] and meta["role"] == "owner"
    one = take(boss, player_url(ann, "save-file") + "?game=snake")
    assert {n.split("/")[0] for n, _ in one["small"] + one["big"]} == {"snake"}
    world = take(boss, world_url(ann, "save-file"))
    assert {n.split("/", 2)[2] for n, _ in world["big"]} == {"meta", "0,0", f"player.{ann.player}"} and not world["small"]
    secrets = [ann.token, ann.code, ann.get("/api/me/friend-code")[1]["code"], ann.get(f"/api/worlds/{ann.world}/invite")[1]["invite"]["code"]]
    assert not [s for s in secrets if s in json.dumps([d, one, world])]
    assert LogEntry.objects.filter(change_message__startswith="Took a save file").count() == 3


def test_a_world_put_back_is_the_files_and_can_be_undone(boss, ann):
    path = f"/api/worlds/{ann.world}/saves"
    was, d = now_in(ann, path), take(boss, world_url(ann, "save-file"))
    ann.post(path, {"pieces": [piece("0,0", "lava", 2000), piece("9,9", "new", 2000), piece(f"player.{ann.player}", "bag 2", 2000)]})
    lava = now_in(ann, path)
    assert "is back" in put(boss, world_url(ann, "put-back"), d)
    got = now_in(ann, path)
    assert (got["0,0"], "9,9" in got, got["meta"]["seed"], got[f"player.{ann.player}"]) == ("house", False, 1, "bag 2")
    assert got["meta"]["savedAt"] > was["meta"]["savedAt"], "the newest save there is, to every phone"
    # an old phone's change from before doesn't get over it
    ann.post(path, {"pieces": [piece("0,0", "lava again", 3000)]})
    assert now_in(ann, path)["0,0"] == "house"
    store = Store.objects.get(world_id=ann.world)
    assert b"Before going back" in boss.get(f"/admin/saves/store/{store.pk}/change/").content
    point = store.points.first()
    url = f"/admin/saves/store/{store.pk}/back/{point.pk}/"
    assert b"Go back" in boss.get(url).content and now_in(ann, path)["0,0"] == "house"
    boss.post(url)
    back = now_in(ann, path)
    assert back["0,0"] == "lava" and back["9,9"] == "new" and back["meta"]["seed"] == lava["meta"]["seed"]


def test_a_players_saves_put_back_take_nothing_away(boss, ann):
    d = take(boss, player_url(ann, "save-file"))
    ann.post("/api/me/saves/snake", {"pieces": [piece("save/slot", {"score": 99}, 2000), piece("db/new", "kept", 2000)]})
    ann.post("/api/me/saves/rivet", {"pieces": [piece("save/slot", "rivet")]})
    ann.post(f"/api/worlds/{ann.world}/saves", {"pieces": [piece("0,0", "lava", 2000)]})
    assert "platform, snake" in put(boss, player_url(ann, "put-back"), d)
    got = now_in(ann, "/api/me/saves/snake")
    assert (got["save/slot"], got["db/new"], got["scores/list"]) == ({"score": 7}, "kept", [40])
    assert now_in(ann, "/api/me/saves/rivet") == {"save/slot": "rivet"}
    assert now_in(ann, f"/api/worlds/{ann.world}/saves")["0,0"] == "lava", "a world only on its own page"
    store = Store.objects.get(player_id=ann.player, game="snake")
    boss.post(f"/admin/saves/store/{store.pk}/back/{store.points.first().pk}/")
    got = now_in(ann, "/api/me/saves/snake")
    assert (got["save/slot"], got["db/new"]) == ({"score": 99}, "kept")
    # onto a player who has none of it: a new phone, say
    b = App.new_player("Bob", ip="10.0.0.2")
    put(boss, player_url(b, "put-back"), d)
    assert now_in(b, "/api/me/saves/snake")["save/slot"] == {"score": 7}


def test_what_is_refused_changes_nothing(boss, ann, settings, monkeypatch):
    d, url = take(boss, world_url(ann, "save-file")), world_url(ann, "put-back")
    mine = player_url(ann, "put-back")
    before = (list(Piece.objects.order_by("pk").values_list("pk", "rev", "data")), PieceRevision.objects.count())
    other = {**d, "big": [[n.replace(ann.world, "11111111-1111-4111-8111-111111111111"), v] for n, v in d["big"]]}
    two = {**d, "big": other["big"] + [["cragmoor/world.x/meta", {}]]}
    head = {"kind": "fold-arcade-backup", "version": 2, "small": [], "big": []}
    for u, data, says in [
        (url, b"\xff\x00", "isn't a Fold Arcade"), (url, b"[]", "isn't a Fold Arcade"), (url, b"[" * 100000, "isn't a Fold Arcade"),
        (url, {**d, "version": 1}, "older version"), (url, head, "no cragmoor world"), (url, other, "isn't this one"),
        (url, two, "2 worlds"), (url, {**d, "big": [x for x in d["big"] if "meta" not in x[0]]}, "isn't whole"),
        (mine, d, "no games' saves"), (mine, {**head, "small": [["../x", 1]]}, "isn't a save"),
        (mine, {**head, "small": ["snake"]}, "isn't a save"), (mine, {**head, "big": [["snake/save/" + "k" * 300, 1]]}, "isn't a save"),
        (mine, {**head, "big": [["snake/save/slot", "\ud800"]]}, "isn't a save"),
        (mine, json.dumps({**head, "big": [["snake/save/slot", float("nan")]]}).encode(), "isn't a Fold Arcade"),
        (mine, {**head, "big": [["snake/save/slot", "x" * settings.PIECE_MAX_BYTES]]}, "too big to be a save"),
        (mine, {**head, "small": [["platform/device/cloud", {"token": "x"}]]}, "no games' saves"),
    ]:
        assert says in put(boss, u, data), says
    limits = settings.WORLD_QUOTA_BYTES, settings.PLAYER_QUOTA_BYTES, settings.IMPORT_MAX_BYTES
    settings.WORLD_QUOTA_BYTES = 40
    assert "too big" in put(boss, url, d)
    settings.PLAYER_QUOTA_BYTES = 40
    assert "doesn't fit" in put(boss, mine, {**head, "big": [["snake/save/slot", "x" * 100]]})
    settings.IMPORT_MAX_BYTES = 10
    assert "too big" in put(boss, url, d)
    settings.WORLD_QUOTA_BYTES, settings.PLAYER_QUOTA_BYTES, settings.IMPORT_MAX_BYTES = limits
    monkeypatch.setattr(presence, "here", lambda w: [{"name": "Bob"}])
    assert "Bob is in this world now" in put(boss, url, d)
    monkeypatch.setattr(presence, "status_of", lambda p: {"game": None})
    assert "has the arcade open" in put(boss, mine, {**head, "big": [["snake/save/slot", 1]]})
    monkeypatch.undo()
    after = (list(Piece.objects.order_by("pk").values_list("pk", "rev", "data")), PieceRevision.objects.count())
    assert after == before
    assert "is back" in put(boss, url, other, other="on"), "a copy of it, when said so"


def test_only_staff_who_may(ann, boss):
    d = json.dumps(take(boss, world_url(ann, "save-file"))).encode()
    ann.post(f"/api/worlds/{ann.world}/saves", {"pieces": [piece("0,0", "lava", 2000)]})
    put(boss, world_url(ann, "put-back"), d)
    store = Store.objects.get(world_id=ann.world)
    LogEntry.objects.all().delete()
    seq = store.seq
    view = ["view_player", "view_world", "view_store"]
    urls = [f(ann, w) for f in (world_url, player_url) for w in ("save-file", "put-back")] + [f"/admin/saves/store/{store.pk}/back/{store.points.first().pk}/"]
    token = Client(headers={"Authorization": f"Bearer {ann.token}"})
    for c in (Client(), token, who("visitor", staff=False), who("nobody"), who("viewer", perms=view)):
        for url in urls:
            for r in (c.get(url), c.post(url, {"file": SimpleUploadedFile("f.json", d)})):
                assert r.status_code in (302, 403) and b"house" not in b"".join(r), url
    store.refresh_from_db()
    assert store.seq == seq and not LogEntry.objects.exists()
