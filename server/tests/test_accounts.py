"""Players and devices: start, sign in with the player code, New code, the "add me" flow, profile,
device list and signing a device out."""

import pytest

from accounts import codes
from tests.conftest import App

pytestmark = pytest.mark.django_db


def test_new_player_gets_friendly_name_token_and_six_word_code():
    a = App.new_player()
    status, me = a.get("/api/me")
    assert status == 200
    assert len(me["player"]["name"].split()) == 2
    assert me["player"]["icon"] == me["player"]["name"].split()[-1].lower()
    assert me["player"]["color"].startswith("#") and me["ice_servers"]
    assert codes.normalize(a.code, 6) == a.code
    assert a.get("/api/me/code")[1]["code"] == a.code


def test_unknown_token_is_401():
    assert App("nope").get("/api/me")[0] == 401
    assert App().get("/api/me")[1]["error"] == "unauthorized"


def test_sign_in_with_code_links_a_second_device_and_new_code_revokes_old():
    phone = App.new_player("Ada")
    status, body = App().post("/api/signin", {"code": phone.code.upper().replace("-", "  "), "label": "PC"})
    assert status == 200 and body["player"]["id"] == phone.player
    pc = App().adopt(body)
    devices = pc.get("/api/me/devices")[1]["devices"]
    assert {d["label"] for d in devices} == {"Phone", "PC"}
    assert [d["current"] for d in devices if d["label"] == "PC"] == [True]
    # New code: the old one stops working, devices stay signed in
    new = phone.post("/api/me/code")[1]["code"]
    assert new != phone.code
    assert App().post("/api/signin", {"code": phone.code})[1]["error"] == "code_invalid"
    assert App().post("/api/signin", {"code": new})[0] == 200
    assert pc.get("/api/me")[0] == 200


def test_rename_any_time_names_not_unique():
    a, b = App.new_player(), App.new_player()
    assert a.patch("/api/me", {"name": "  Sam   the  Brave "})[1]["player"]["name"] == "Sam the Brave"
    assert b.patch("/api/me", {"name": "Sam the Brave"})[0] == 200
    assert a.patch("/api/me", {"name": ""})[0] == 400
    assert a.patch("/api/me", {"color": "#00ff00", "icon": "fox"})[1]["player"]["icon"] == "fox"
    assert a.patch("/api/me", {"color": "red"})[0] == 400


def test_add_me_flow():
    phone = App.new_player()
    laptop = App()
    status, req = laptop.post("/api/link", {"label": "Laptop"})
    assert status == 201 and len(req["code"].split("-")) == 3
    assert laptop.post("/api/link/poll", {"secret": req["secret"]})[1]["status"] == "waiting"
    assert phone.post("/api/me/link/approve", {"code": "otter-otter-otter"})[1]["error"] in ("code_invalid",)
    status, ok = phone.post("/api/me/link/approve", {"code": req["code"].replace("-", " ")})
    assert status == 200 and ok["label"] == "Laptop"
    status, got = laptop.post("/api/link/poll", {"secret": req["secret"]})
    assert got["status"] == "approved" and got["player"]["id"] == phone.player
    laptop.adopt(got)
    assert laptop.get("/api/me")[1]["device"]["label"] == "Laptop"
    # used once
    assert laptop.post("/api/link/poll", {"secret": req["secret"]})[1]["error"] == "code_expired"
    assert phone.post("/api/me/link/approve", {"code": req["code"]})[0] == 404


def test_sign_out_a_device():
    phone = App.new_player()
    pc = App().adopt(App().post("/api/signin", {"code": phone.code})[1])
    assert phone.delete(f"/api/me/devices/{pc.device}")[0] == 200
    assert pc.get("/api/me")[0] == 401
    assert pc.delete(f"/api/me/devices/{phone.device}")[0] == 401


def test_code_attempts_are_rate_limited():
    App.new_player()
    guesser = App(ip="10.9.9.9")
    answers = [guesser.post("/api/signin", {"code": "acorn-acorn-acorn-acorn-acorn-acorn"})[0] for _ in range(12)]
    assert answers[:10] == [404] * 10 and answers[-1] == 429


def test_codes_normalize():
    assert codes.normalize("Otter. Maple  BRAVE", None) is None  # brave isn't a word
    assert codes.normalize("Otter. Maple  ruby", 3) == "otter-maple-ruby"
    assert codes.normalize("otter maple", 3) is None


def test_peek_a_player_code_before_signing_in():
    ann = App.new_player("Ann")
    status, body = App().post("/api/signin/peek", {"code": ann.code.upper().replace("-", " ")})
    assert status == 200 and body["player"]["name"] == "Ann" and "code" not in body["player"]
    assert App().post("/api/signin/peek", {"code": "otter-maple-ruby"})[1]["error"] == "code_invalid"
    # peeking signs nothing in
    assert len(ann.get("/api/me/devices")[1]["devices"]) == 1
