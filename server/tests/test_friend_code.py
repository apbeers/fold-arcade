"""The friend code (5 words, safe to share): one stable code per player until reset, adding by it makes
both players friends (an explicit add also brings back a removed friend), and it gives nothing else."""

import pytest

from accounts import codes
from tests.conftest import App

pytestmark = pytest.mark.django_db


def names(app):
    return [f["name"] for f in app.get("/api/me/friends")[1]["friends"]]


def test_each_player_has_one_stable_five_word_code_different_from_the_private_one():
    ann = App.new_player("Ann")
    status, body = ann.get("/api/me/friend-code")
    assert status == 200 and codes.normalize(body["code"], codes.FRIEND_WORDS) == body["code"]
    assert ann.get("/api/me/friend-code")[1]["code"] == body["code"]
    assert body["code"] != ann.code and len(ann.code.split("-")) == 6


def test_adding_by_friend_code_makes_friends_both_ways():
    ann, bob = App.new_player("Ann"), App.new_player("Bob", ip="10.0.0.2")
    code = ann.get("/api/me/friend-code")[1]["code"]
    status, body = bob.post("/api/friends/add", {"code": code.upper().replace("-", " ")})
    assert status == 200 and body["friend"]["name"] == "Ann" and body["already"] is False
    assert "code" not in body["friend"] and names(ann) == ["Bob"] and names(bob) == ["Ann"]
    assert bob.post("/api/friends/add", {"code": code})[1]["already"] is True  # harmless twice


def test_reset_makes_a_new_code_and_the_old_one_stops_working():
    ann, bob = App.new_player("Ann"), App.new_player("Bob", ip="10.0.0.2")
    old = ann.get("/api/me/friend-code")[1]["code"]
    new = ann.post("/api/me/friend-code")[1]["code"]
    assert new != old and ann.get("/api/me/friend-code")[1]["code"] == new
    status, body = bob.post("/api/friends/add", {"code": old})
    assert (status, body["error"]) == (404, "code_invalid") and names(bob) == []
    assert bob.post("/api/friends/add", {"code": new})[0] == 200


def test_a_removed_friend_comes_back_only_when_the_remover_adds_them():
    ann, bob = App.new_player("Ann"), App.new_player("Bob", ip="10.0.0.2")
    code = ann.get("/api/me/friend-code")[1]["code"]
    bob.post("/api/friends/add", {"code": code})
    assert ann.delete(f"/api/me/friends/{bob.player}")[0] == 200
    assert names(ann) == [] and names(bob) == []
    # Bob still has Ann's code: it no longer works for him
    assert bob.post("/api/friends/add", {"code": code})[1]["error"] == "code_invalid"
    assert bob.post("/api/friends/peek", {"code": code})[1]["error"] == "code_invalid"
    assert names(ann) == [] and names(bob) == []
    his = bob.get("/api/me/friend-code")[1]["code"]
    assert ann.post("/api/friends/add", {"code": his})[1]["already"] is False
    assert names(ann) == ["Bob"] and names(bob) == ["Ann"]
    # the other way round: whoever removed can use the other's code again
    ann.delete(f"/api/me/friends/{bob.player}")
    ann.post("/api/friends/add", {"code": his})
    bob.delete(f"/api/me/friends/{ann.player}")
    assert bob.post("/api/friends/add", {"code": code})[0] == 200 and names(bob) == ["Ann"]


def test_an_old_invite_doesnt_bring_back_a_removed_friend_a_new_one_does():
    ann, bob = App.new_player("Ann"), App.new_player("Bob", ip="10.0.0.2")

    def world(name):
        w = ann.post("/api/worlds", {"game": "cragmoor", "name": name})[1]["world"]["id"]
        return ann.get(f"/api/worlds/{w}/invite")[1]["invite"]["code"]

    first, second = world("One"), world("Two")
    bob.post("/api/join", {"code": first})
    assert names(ann) == ["Bob"]
    ann.delete(f"/api/me/friends/{bob.player}")
    assert bob.post("/api/join", {"code": second})[0] == 200 and names(ann) == []
    assert bob.post("/api/join", {"code": world("Three")})[0] == 200 and names(ann) == ["Bob"]


def test_adding_yourself_and_unknown_or_wrong_kind_codes():
    ann = App.new_player("Ann")
    mine = ann.get("/api/me/friend-code")[1]["code"]
    assert ann.post("/api/friends/add", {"code": mine})[1]["error"] == "self"
    assert ann.post("/api/friends/add", {"code": "otter-maple-ruby-cedar-acorn"})[1]["error"] == "code_invalid"
    # a private player code (6 words) or an invite (4 words) is not a friend code
    assert ann.post("/api/friends/add", {"code": ann.code})[1]["error"] == "code_invalid"
    assert ann.post("/api/friends/add", {"code": "otter-maple-ruby-cedar"})[1]["error"] == "code_invalid"
    assert ann.post("/api/friends/add", {})[1]["error"] == "code_invalid"
    assert ann.post("/api/friends/add", {"code": 5})[1]["error"] == "code_invalid"


def test_the_friend_code_gives_no_access_to_saves_or_sign_in():
    ann, bob = App.new_player("Ann"), App.new_player("Bob", ip="10.0.0.2")
    ann.post("/api/me/saves/cragmoor", {"pieces": [{"key": "save", "data": {"secret": 1}}]})
    code = ann.get("/api/me/friend-code")[1]["code"]
    stranger = App(ip="10.0.0.3")
    assert stranger.post("/api/signin", {"code": code})[0] == 404
    assert stranger.post("/api/signin/peek", {"code": code})[0] == 404
    assert stranger.get("/api/me/saves/cragmoor")[0] == 401
    bob.post("/api/friends/add", {"code": code})  # even as a friend: Bob's saves are his own
    assert bob.get("/api/me/saves/cragmoor")[1]["pieces"] == []
    assert "friend_code" not in ann.get("/api/me")[1]["player"] and ann.get("/api/me/code")[1]["code"] == ann.code


def test_friend_code_tries_are_rate_limited():
    ann = App.new_player("Ann")
    bob = App.new_player("Bob", ip="10.0.0.2")
    answers = [bob.post("/api/friends/add", {"code": "otter-maple-ruby-cedar-acorn"})[0] for _ in range(12)]
    assert answers[:10] == [404] * 10 and answers[-1] == 429
    assert ann.get("/api/me/friend-code")[0] == 200


def test_peeking_a_friend_code_names_the_player_and_adds_nobody():
    ann, bob = App.new_player("Ann"), App.new_player("Bob", ip="10.0.0.2")
    code = ann.get("/api/me/friend-code")[1]["code"]
    status, body = bob.post("/api/friends/peek", {"code": code})
    assert status == 200 and body["player"]["name"] == "Ann" and body["already"] is False
    assert "code" not in body["player"] and names(ann) == [] and names(bob) == []
    assert ann.post("/api/friends/peek", {"code": code})[1]["error"] == "self"
    assert bob.post("/api/friends/peek", {"code": "otter-maple-ruby-cedar-acorn"})[1]["error"] == "code_invalid"
