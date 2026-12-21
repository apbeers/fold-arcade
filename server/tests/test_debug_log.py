"""The debug log (diag/): the join path is recorded from both sides, nothing secret gets in (table or stdout),
it is bounded, and it can only be read with the key."""

import io
import logging

import pytest
from channels.testing import WebsocketCommunicator

from diag import record
from diag.models import DebugEvent
from diag.redact import redact
from diag.views import derived_key
from fold.asgi import application

from .conftest import AApp, App

SECRET = "a-long-test-secret-not-used-anywhere-0123456789"


def rows():
    record.flush()
    return list(DebugEvent.objects.order_by("id"))


def everything():
    return "\n".join(f"{e.kind} {e.player} {e.world} {e.join} {e.detail}" for e in rows())


async def socket(app, world, join):
    ws = WebsocketCommunicator(application, "/ws", headers=[(b"origin", b"http://localhost:1234")])
    assert (await ws.connect())[0]
    await ws.send_json_to({"t": "hello", "token": app.token})
    assert (await ws.receive_json_from())["t"] == "welcome"
    await ws.send_json_to({"t": "enter", "world": world, "join": join})
    while (await ws.receive_json_from())["t"] != "entered":
        pass
    return ws


@pytest.mark.django_db(transaction=True)
async def test_the_join_path_is_recorded_and_nothing_secret_is(settings):
    console = io.StringIO()
    handler = next(h for h in logging.getLogger().handlers if type(h) is logging.StreamHandler)
    old = handler.setStream(console)
    try:
        ann, bob = await AApp.new_player("Ann"), await AApp.new_player("Bob", ip="10.0.0.2")
        _, w = await ann.post("/api/worlds", {"game": "cragmoor", "name": "Moor"})
        wid = w["world"]["id"]
        _, inv = await ann.get(f"/api/worlds/{wid}/invite")
        code = inv["invite"]["code"]
        status, _ = await bob.post("/api/join?j=j-abc123", {"code": "otter otter otter otter"})
        assert status == 404
        assert (await bob.post("/api/invites/peek?j=j-abc123", {"code": code}))[0] == 200
        assert (await bob.post("/api/join?j=j-abc123", {"code": code}))[0] == 200
        a = await socket(ann, wid, "")
        b = await socket(bob, wid, "j-abc123")
        sdp = "v=0\r\no=- 1 2 IN IP4 203.0.113.9\r\na=candidate:1 1 udp 1 203.0.113.9 5 typ host"
        await b.send_json_to({"t": "signal", "to": ann.device, "data": {"sdp": {"type": "offer", "sdp": sdp}}})
        await b.send_json_to({"t": "signal", "to": ann.device, "data": {"c": {"candidate": "candidate:1 1 udp 1 203.0.113.9 5"}}})
        await b.send_json_to({"t": "signal", "to": "nobody", "data": {"c": {}}})
        await b.send_json_to({"t": "chat", "text": "meet me at the secret cave"})
        await b.send_json_to({"t": "relay", "to": ann.device, "data": {"p": ["x" * 9000]}})
        await b.send_json_to({"t": "relay", "to": ann.device, "data": {"p": ["hello"]}})
        await b.send_json_to({"t": "ping"})
        while (await b.receive_json_from())["t"] != "pong":
            pass
        await b.disconnect(code=1006)
        await a.disconnect()
        # something going wrong, with secrets in its message
        log = logging.getLogger("worlds.something")
        friend = "otter-maple-ruby-cedar-wren-fox"
        try:
            raise ValueError(f"bad {code} #w={code} {friend} Bearer {ann.token} {ann.token} 198.51.100.7 2001:db8::1")
        except ValueError:
            log.exception("could not use %s", code)
        from asgiref.sync import sync_to_async

        text = await sync_to_async(everything)()
        found = await sync_to_async(rows)()
    finally:
        handler.setStream(old)
    kinds = {e.kind for e in found}
    for kind in ("world.created", "invite.shown", "invite.refused", "invite.peek", "invite.redeemed", "api.error",
                 "ws.hello", "room.enter", "ws.signal", "ws.target_absent", "ws.relay_refused", "ws.relay_start",
                 "room.leave", "ws.disconnect", "host.gone" if "host.gone" in kinds else "ws.error",
                 "log.worlds.something"):
        assert kind in kinds, (kind, sorted(kinds))
    joined = [e for e in found if e.join == "j-abc123"]
    assert {"invite.refused", "invite.redeemed", "room.enter", "ws.signal", "ws.disconnect"} <= {e.kind for e in joined}
    assert any(e.kind == "ws.disconnect" and e.detail["close"] == 1006 for e in found)
    assert any(e.kind == "api.error" and e.detail["error"] == "code_invalid" for e in found)
    signals = [e.detail["type"] for e in found if e.kind == "ws.signal"]
    assert signals == ["offer", "first candidate"]
    assert "ValueError" in text and "[code]" in text and wid in text
    for where, out in (("table", text), ("stdout", console.getvalue())):
        for secret in (code, ann.code, ann.token, bob.token, friend, "203.0.113.9", "198.51.100.7", "2001:db8",
                       "a=candidate", "secret cave", "otter otter"):
            assert secret not in out, (where, secret)
    assert "invite.redeemed" in console.getvalue()


@pytest.mark.django_db
def test_redact_keeps_ids_and_times():
    keep = "world 3f2b8c1a-9d4e-4a2b-8c1d-0123456789ab at 12:34:56 in 250 ms, epoch 3, commit 1e89da7"
    assert redact(keep) == keep
    assert redact("Join my world: Otter maple, ruby CEDAR!") == "Join my world: [code]!"
    assert redact("https://andrewbeers.me/fold-arcade/#w=otter-maple-ruby-cedar").endswith("[link]")


@pytest.mark.django_db
def test_phones_send_their_events_capped_and_cleaned(settings):
    ann = App.new_player("Ann")
    body = {"kit": "kit 70", "platform": "ios", "events": [
        {"kind": "room.link", "ago": 5, "join": "j-zz99", "detail": {"via": "relay", "token": "abc", "message":
                                                                     "no otter-maple-ruby-cedar"}},
        {"kind": "js.error", "level": "error", "detail": {"message": "x" * 5000}},
        {"nonsense": 1},
    ]}
    status, out = ann.post("/api/debug/log", body)
    assert (status, out["kept"]) == (200, 2)
    first, second = [e for e in rows() if e.source == "client"]
    assert first.player == ann.player and first.join == "j-zz99" and first.detail["platform"] == "ios"
    assert "token" not in first.detail and first.detail["message"] == "no [code]"
    assert len(str(second.detail)) < 1600
    assert App().post("/api/debug/log", {"events": []})[0] == 200  # signed out phones too
    assert App().post("/api/debug/log", {"events": [{"kind": "x"}] * 51})[0] == 400
    assert App().post("/api/debug/log", {"events": [], "pad": "x" * 50000})[0] == 413
    settings.RATE_DEBUG_LOG = (1, 60)
    anon = App(ip="10.9.9.9")
    anon.post("/api/debug/log", {"events": []})
    assert anon.post("/api/debug/log", {"events": []})[0] == 429


@pytest.mark.django_db
def test_reading_needs_the_key(settings, client):
    record.add("test.one", world="3f2b8c1a-9d4e-4a2b-8c1d-0123456789ab", join="j-abcd")
    record.add("test.two")
    record.flush()

    def get(key=None, query=""):
        return client.get(f"/api/debug/events{query}", headers={"X-Debug-Key": key} if key else {})

    settings.SECRET_KEY = "dev-only-not-secret"  # unset: nothing opens it
    assert get("dev-only-not-secret").status_code == 404
    settings.SECRET_KEY = SECRET
    for bad in (None, "wrong", SECRET[:-1]):
        assert get(bad).status_code == 404
    assert client.get(f"/api/debug/events?key={SECRET}").status_code == 404  # never from the URL
    assert client.post("/api/debug/events", headers={"X-Debug-Key": SECRET}).status_code == 404
    for key in (SECRET, derived_key(SECRET)):
        assert [e["kind"] for e in get(key).json()["events"]] == ["test.one", "test.two"]
    assert [e["kind"] for e in get(SECRET, "?join=j-abcd&minutes=5").json()["events"]] == ["test.one"]
    assert len(get(SECRET, "?world=3f2b8c1a").json()["events"]) == 1
    settings.DEBUG_LOG_KEY = "another-key-of-some-length"
    assert get("another-key-of-some-length").status_code == 200
    assert client.get("/api/debug").status_code == 200
    assert b"X-Debug-Key" in client.get("/api/debug/page.js").content


@pytest.mark.django_db
def test_bounded(settings, monkeypatch):
    settings.DEBUG_LOG_MAX_ROWS = 10
    for i in range(30):
        record.add("n", detail={"i": i})
    record.add("phone", source="client")
    record.flush()
    record.prune()
    assert DebugEvent.objects.filter(source="server").count() == 10
    assert DebugEvent.objects.filter(source="client").count() == 1
    monkeypatch.setitem(record.RATES, "server", (5, 0))
    record.reset()
    assert sum(record.add("flood") for _ in range(50)) == 5 and record.dropped == 45


@pytest.mark.django_db
def test_a_broken_log_breaks_nothing(monkeypatch, capsys):
    def boom(*a, **k):
        raise RuntimeError("database gone")

    monkeypatch.setattr(DebugEvent.objects, "bulk_create", boom)
    ann = App.new_player("Ann")
    status, _ = ann.post("/api/worlds", {"game": "cragmoor", "name": "Moor"})
    record.flush()
    assert status == 201 and "not saved" in capsys.readouterr().err


@pytest.mark.django_db(transaction=True)
def test_written_in_the_background(settings):
    import time

    settings.DEBUG_LOG_BACKGROUND = True
    logging.getLogger("fold.something").warning("in the background")
    for _ in range(100):
        if DebugEvent.objects.filter(kind="log.fold.something").exists():
            return
        time.sleep(0.05)
    raise AssertionError("never written")
