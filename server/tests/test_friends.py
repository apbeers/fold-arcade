"""Friends: players in the same world at once become friends (unless either turned it off), a friend's list
shows who is online, the game and place they're in and whether you can join or must ask; hiding presence;
removing a friend (both sides, and playing again doesn't bring them back; an invite used does); asks to join
(only friends can ask, only the owner answers, yes makes a member); joining a friend's room directly."""

import pytest

from tests.conftest import AApp, App
from tests.test_three_clients import Sock

pytestmark = pytest.mark.django_db(transaction=True)


async def world(owner, persistent=True, **extra):
    status, body = await owner.post("/api/worlds", {"game": "cragmoor", "name": "Misty Heath",
                                                    "persistent": persistent, **extra})
    assert status == 201, body
    return body["world"]["id"]


async def friends_of(app):
    status, body = await app.get("/api/me/friends")
    assert status == 200, body
    return body


async def names(app):
    return [f["name"] for f in (await friends_of(app))["friends"]]


async def test_playing_together_makes_friends_and_shows_presence():
    ann, bob = await AApp.new_player("Ann"), await AApp.new_player("Bob", ip="10.0.0.2")
    wid = await world(ann)
    code = (await ann.get(f"/api/worlds/{wid}/invite"))[1]["invite"]["code"]
    # an invite used makes owner and joiner friends at once
    assert (await bob.post("/api/join", {"code": code}))[0] == 200
    assert await names(ann) == ["Bob"] and await names(bob) == ["Ann"]
    f = (await friends_of(ann))["friends"][0]
    assert f["online"] is False and f["playing"] is None

    s_ann, s_bob = Sock(ann), Sock(bob)
    await s_ann.open()
    await s_bob.open()
    await s_ann.expect("friends")  # Bob came online
    f = (await friends_of(ann))["friends"][0]
    assert f["online"] is True and f["playing"] is None  # on the home screen
    await s_bob.send(t="status", game="snake", detail="Level 3")
    await s_ann.expect("friends")
    f = (await friends_of(ann))["friends"][0]
    assert f["playing"] == {"game": "snake", "detail": "Level 3", "world": None}
    # in a world: which one, and Ann (the owner) can join it
    await s_bob.send(t="status", game="cragmoor", detail="Misty Heath")
    await s_bob.send(t="enter", world=wid)
    await s_bob.expect("entered")
    p = (await friends_of(ann))["friends"][0]["playing"]
    assert p["game"] == "cragmoor" and p["world"]["id"] == wid and p["world"]["name"] == "Misty Heath"
    assert p["world"]["join"] == "join"
    # bad status frames are refused
    await s_bob.send(t="status", game="Not A Game!", id=7)
    assert (await s_bob.expect("error", id=7))["code"] == "bad_request"
    await s_bob.close()
    await s_ann.expect("friends")
    assert (await friends_of(ann))["friends"][0]["online"] is False
    await s_ann.close()


async def test_auto_add_on_entering_together_hide_and_turn_off():
    ann = await AApp.new_player("Ann", ip="10.0.1.1")
    bob = await AApp.new_player("Bob", ip="10.0.1.2")
    cat = await AApp.new_player("Cat", ip="10.0.1.3")
    wid = await world(ann)
    # Bob and Cat join Ann's world by her code: each is Ann's friend, not yet each other's
    code = (await ann.get(f"/api/worlds/{wid}/invite"))[1]["invite"]["code"]
    for p in (bob, cat):
        assert (await p.post("/api/join", {"code": code}))[0] == 200
    assert await names(bob) == ["Ann"]  # Bob and Cat haven't played together yet
    s = {p: Sock(p) for p in (ann, bob, cat)}
    for x in s.values():
        await x.open()
    await s[bob].send(t="enter", world=wid)
    await s[bob].expect("entered")
    await s[cat].send(t="enter", world=wid)
    await s[cat].expect("entered")
    assert sorted(await names(bob)) == ["Ann", "Cat"] and sorted(await names(cat)) == ["Ann", "Bob"]

    # hiding presence: Bob's friends see him offline, and nothing of what he plays
    assert (await bob.patch("/api/me", {"show_presence": False}))[1]["settings"]["show_presence"] is False
    f = [x for x in (await friends_of(cat))["friends"] if x["name"] == "Bob"][0]
    assert f["online"] is False and f["playing"] is None
    assert (await bob.patch("/api/me", {"show_presence": "no"}))[0] == 400

    # removing: gone for both; playing together again doesn't bring it back
    bob_id = bob.player
    assert (await cat.delete(f"/api/me/friends/{bob_id}"))[0] == 200
    assert await names(cat) == ["Ann"] and await names(bob) == ["Ann"]
    assert (await cat.delete(f"/api/me/friends/{bob_id}"))[0] == 404
    await s[cat].send(t="leave")
    await s[cat].expect("left")
    await s[cat].send(t="enter", world=wid)
    await s[cat].expect("entered")
    assert "Bob" not in await names(cat)

    # auto add off: a new player who plays with Ann isn't added
    dan = await AApp.new_player("Dan", ip="10.0.1.9")
    assert (await dan.patch("/api/me", {"auto_friends": False}))[1]["settings"]["auto_friends"] is False
    rid = await world(ann, persistent=False)
    code = (await ann.get(f"/api/worlds/{rid}/invite"))[1]["invite"]["code"]
    assert (await dan.post("/api/join", {"code": code}))[0] == 200  # in, but nobody is added
    assert await names(dan) == []
    sd = Sock(dan)
    await sd.open()
    await s[ann].send(t="enter", world=rid)
    await s[ann].expect("entered")
    await sd.send(t="enter", world=rid)
    await sd.expect("entered")
    assert await names(dan) == []
    for x in [*s.values(), sd]:
        await x.close()


async def test_ask_to_join_and_join_a_friends_room():
    ann, bob = await AApp.new_player("Ann"), await AApp.new_player("Bob", ip="10.0.2.2")
    eve = await AApp.new_player("Eve", ip="10.0.2.3")
    wid = await world(ann)
    rid = await world(ann, persistent=False, max_members=4)
    # make Ann and Bob friends through another world they share
    other = await world(ann)
    code = (await ann.get(f"/api/worlds/{other}/invite"))[1]["invite"]["code"]
    assert (await bob.post("/api/join", {"code": code}))[0] == 200

    s_ann, s_bob = Sock(ann), Sock(bob)
    await s_ann.open()
    await s_bob.open()
    await s_ann.send(t="enter", world=wid)
    await s_ann.expect("entered")
    p = (await friends_of(bob))["friends"][0]["playing"]
    assert p["world"]["id"] == wid and p["world"]["join"] == "ask"
    # joining a world directly isn't allowed; a stranger can't even ask
    assert (await bob.post("/api/me/friends/join", {"world": wid}))[1]["error"] == "ask_needed"
    assert (await eve.post("/api/asks", {"world": wid}))[0] == 404
    # Bob asks; Ann's devices hear it, and see it in their list
    status, body = await bob.post("/api/asks", {"world": wid})
    assert status == 201 and body["ask"]["answer"] is None
    aid = body["ask"]["id"]
    pushed = await s_ann.expect("ask")
    assert pushed["ask"]["from"]["name"] == "Bob" and pushed["ask"]["world"]["name"] == "Misty Heath"
    assert [a["id"] for a in (await ann.get("/api/asks"))[1]["incoming"]] == [aid]
    assert (await bob.post("/api/asks", {"world": wid}))[1]["ask"]["id"] == aid  # asking again: the same ask
    # only the owner answers
    assert (await bob.post(f"/api/asks/{aid}", {"answer": "yes"}))[1]["error"] == "owner_only"
    assert (await ann.post(f"/api/asks/{aid}", {"answer": "maybe"}))[0] == 400
    status, body = await ann.post(f"/api/asks/{aid}", {"answer": "yes"})
    assert status == 200 and body["ask"]["answer"] == "yes"
    assert (await s_bob.expect("asked"))["ask"]["answer"] == "yes"
    assert wid in [w["id"] for w in (await bob.get("/api/worlds"))[1]["worlds"]]
    assert (await ann.get("/api/asks"))[1]["incoming"] == []
    assert (await friends_of(bob))["friends"][0]["playing"]["world"]["join"] == "join"
    assert (await bob.post("/api/asks", {"world": wid}))[1]["error"] == "already_member"
    # a "no": not a member
    cat = await AApp.new_player("Cat", ip="10.0.2.4")
    code = (await ann.get(f"/api/worlds/{other}/invite"))[1]["invite"]["code"]
    assert (await cat.post("/api/join", {"code": code}))[0] == 200
    aid = (await cat.post("/api/asks", {"world": wid}))[1]["ask"]["id"]
    assert (await ann.post(f"/api/asks/{aid}", {"answer": "no"}))[1]["ask"]["answer"] == "no"
    assert wid not in [w["id"] for w in (await cat.get("/api/worlds"))[1]["worlds"]]
    assert (await cat.get("/api/asks"))[1]["outgoing"][0]["answer"] == "no"

    # a room: a friend of someone in it joins straight in
    await s_ann.send(t="enter", world=rid)
    await s_ann.expect("entered")
    p = (await friends_of(bob))["friends"][0]["playing"]
    assert p["world"]["id"] == rid and p["world"]["join"] == "join"
    status, body = await bob.post("/api/me/friends/join", {"world": rid})
    assert status == 200 and body["world"]["id"] == rid and body["world"]["role"] == "member"
    assert (await eve.post("/api/me/friends/join", {"world": rid}))[1]["error"] == "ask_needed"
    assert (await bob.post("/api/me/friends/join", {"world": "nope"}))[0] == 400
    await s_ann.close()
    await s_bob.close()


def names_of(app):
    return [f["name"] for f in app.get("/api/me/friends")[1]["friends"]]


def invite_from(app, name="World"):
    w = app.post("/api/worlds", {"game": "cragmoor", "name": name})[1]["world"]["id"]
    return app.get(f"/api/worlds/{w}/invite")[1]["invite"]["code"]


def test_a_removed_friend_comes_back_only_when_the_remover_invites_them_and_they_join():
    ann, bob = App.new_player("Ann"), App.new_player("Bob", ip="10.0.0.2")
    first, second = invite_from(ann, "One"), invite_from(ann, "Two")
    bob.post("/api/join", {"code": first})
    assert names_of(ann) == ["Bob"]
    ann.delete(f"/api/me/friends/{bob.player}")
    assert names_of(ann) == [] and names_of(bob) == []
    # a code Ann gave out before that: Bob gets in, but isn't a friend again
    assert bob.post("/api/join", {"code": second})[0] == 200 and names_of(ann) == []
    # Bob's own invite, used by Ann, isn't Ann inviting him
    assert ann.post("/api/join", {"code": invite_from(bob, "Bob's")})[0] == 200
    assert names_of(ann) == [] and names_of(bob) == []
    # Ann invites him, and he joins
    assert bob.post("/api/join", {"code": invite_from(ann, "Three")})[0] == 200
    assert names_of(ann) == ["Bob"] and names_of(bob) == ["Ann"]


async def test_a_removed_friend_stays_removed_in_someone_elses_room_and_a_yes_brings_them_back():
    ann, bob = await AApp.new_player("Ann", ip="10.0.3.1"), await AApp.new_player("Bob", ip="10.0.3.2")
    cat = await AApp.new_player("Cat", ip="10.0.3.3")
    rid = await world(cat, persistent=False, max_members=4)
    code = (await cat.get(f"/api/worlds/{rid}/invite"))[1]["invite"]["code"]
    socks = [Sock(p) for p in (cat, ann, bob)]
    for p, x in zip((cat, ann, bob), socks, strict=True):
        assert (await p.post("/api/join", {"code": code}))[0] == 200 or p is cat
        await x.open()
        await x.send(t="enter", world=rid)
        await x.expect("entered")
    assert sorted(await names(ann)) == ["Bob", "Cat"]
    # who was added is said to both, for the "Added Bob" pill
    assert (await socks[1].expect("friends", added="Bob")) and (await socks[2].expect("friends", added="Ann"))
    await ann.delete(f"/api/me/friends/{bob.player}")
    await socks[2].send(t="leave")
    await socks[2].expect("left")
    await socks[2].send(t="enter", world=rid)
    await socks[2].expect("entered")
    assert await names(ann) == ["Cat"] and await names(bob) == ["Cat"]
    for x in socks:
        await x.close()


def test_a_friend_code_makes_friends_and_nothing_else():
    ann, bob, cat = (App.new_player(n, ip=f"10.0.4.{i}") for i, n in enumerate(("Ann", "Bob", "Cat"), 1))
    code = ann.get("/api/me/friend-code")[1]["code"]
    assert len(code.split("-")) == 5 and ann.get("/api/me/friend-code")[1]["code"] == code  # one per player
    ann.patch("/api/me", {"auto_friends": False})  # (about playing together: her code still works)
    assert bob.post("/api/friends/peek", {"code": code})[1]["player"]["name"] == "Ann" and names_of(ann) == []
    status, body = bob.post("/api/friends/add", {"code": code.upper().replace("-", " ")})
    assert status == 200 and body["friend"]["name"] == "Ann" and body["already"] is False
    assert names_of(ann) == ["Bob"] and names_of(bob) == ["Ann"]
    assert bob.post("/api/friends/add", {"code": code})[1]["already"] is True
    assert ann.post("/api/friends/add", {"code": code})[1]["error"] == "self"
    assert bob.post("/api/signin", {"code": code})[0] == 404 and bob.post("/api/join", {"code": code})[0] == 404
    # New code: the old one stops, friends stay
    fresh = ann.post("/api/me/friend-code")[1]["code"]
    assert fresh != code and cat.post("/api/friends/add", {"code": code})[1]["error"] == "code_invalid"
    assert names_of(ann) == ["Bob"]


def test_someone_removed_comes_back_when_shown_the_code_after_that():
    ann, bob = App.new_player("Ann", ip="10.0.5.1"), App.new_player("Bob", ip="10.0.5.2")
    code = ann.get("/api/me/friend-code")[1]["code"]
    bob.post("/api/friends/add", {"code": code})
    ann.delete(f"/api/me/friends/{bob.player}")
    assert bob.post("/api/friends/add", {"code": code})[1]["error"] == "code_invalid" and names_of(ann) == []  # an old picture of it
    # shown the one she has now, he's back
    assert bob.post("/api/friends/add", {"code": ann.get("/api/me/friend-code")[1]["code"]})[0] == 200
    assert names_of(ann) == ["Bob"] and names_of(bob) == ["Ann"]
    # and Ann scanning his is her say as much
    ann.delete(f"/api/me/friends/{bob.player}")
    assert ann.post("/api/friends/add", {"code": bob.get("/api/me/friend-code")[1]["code"]})[1]["already"] is False
    assert names_of(ann) == ["Bob"]
