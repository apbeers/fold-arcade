"""The host lease and joining under real concurrency: many devices claim (or join) at the same moment from
separate threads (separate database connections); exactly one hosts, and no room goes over its limit. Runs on SQLite here and on Postgres in CI."""

import threading

import pytest
from django.db import connection

from tests.conftest import App
from worlds import lease, presence
from worlds.models import Invite, Member, World, new_invite_code

pytestmark = pytest.mark.django_db(transaction=True)


def present(app, world_id):
    presence.enter(world_id, {"device": app.device, "player": app.player, "name": "x", "color": "#000000",
                              "icon": "x", "channel": f"test-{app.device}"})


@pytest.mark.parametrize("round_", range(3))
def test_concurrent_claims_have_exactly_one_winner(round_, settings):
    owner = App.new_player()
    w = owner.post("/api/worlds", {"game": "cragmoor", "name": "Race to host"})[1]["world"]
    code = owner.get(f"/api/worlds/{w['id']}/invite")[1]["invite"]["code"]
    players = [owner]
    for i in range(7):
        p = App.new_player(ip=f"10.1.0.{i}")
        assert p.post("/api/join", {"code": code})[0] == 200
        players.append(p)
    for p in players:
        present(p, w["id"])
    barrier, results = threading.Barrier(len(players)), {}

    def claim(p):
        try:
            barrier.wait()
            results[p.device] = p.post(f"/api/worlds/{w['id']}/host/claim")
        finally:
            connection.close()

    threads = [threading.Thread(target=claim, args=(p,)) for p in players]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    winners = [d for d, (status, _) in results.items() if status == 200]
    assert len(winners) == 1, results
    losers = [body for status, body in results.values() if status != 200]
    assert all(b["error"] == "host_taken" and b["host"]["device"] == winners[0] for b in losers)
    world = World.objects.get(id=w["id"])
    assert str(world.host_device_id) == winners[0] and world.host_epoch == 1


def test_a_host_must_be_present_to_renew():
    owner = App.new_player()
    wid = owner.post("/api/worlds", {"game": "cragmoor", "name": "Hill"})[1]["world"]["id"]
    present(owner, wid)
    assert owner.post(f"/api/worlds/{wid}/host/claim")[0] == 200
    assert owner.post(f"/api/worlds/{wid}/host/renew", {"epoch": 1})[0] == 200
    presence.leave(owner.device)  # its socket is gone, though it still reaches the server
    assert owner.post(f"/api/worlds/{wid}/host/renew", {"epoch": 1})[1]["error"] == "not_present"


@pytest.mark.parametrize("round_", range(3))
def test_joins_at_the_same_moment_never_pass_the_limit(round_):
    owner = App.new_player()
    room = {"game": "karts", "name": "Race", "persistent": False, "max_members": 3}
    wid = owner.post("/api/worlds", room)[1]["world"]["id"]
    # each with a code of their own in the table (the same code would queue on its row), half of them straight from the friends list
    players = [App.new_player(ip=f"10.2.0.{i}") for i in range(6)]
    codes = [new_invite_code() for _ in players]
    Invite.objects.bulk_create(Invite(world_id=wid, code=c) for c in codes)
    # (friends of the owner: through another game of theirs)
    other = owner.post("/api/worlds", {**room, "max_members": 8})[1]["world"]["id"]
    mine = owner.get(f"/api/worlds/{other}/invite")[1]["invite"]["code"]
    for p in players[3:]:
        assert p.post("/api/join", {"code": mine})[0] == 200
    barrier, results = threading.Barrier(len(players)), {}

    def join(i, p):
        try:
            barrier.wait()
            results[i] = (p.post("/api/join", {"code": codes[i]}) if i < 3
                          else p.post("/api/me/friends/join", {"world": wid}))
        finally:
            connection.close()

    threads = [threading.Thread(target=join, args=x) for x in enumerate(players)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(status for status, _ in results.values()) == [200, 200, 409, 409, 409, 409], results
    assert all(b["error"] == "world_full" for status, b in results.values() if status == 409)
    assert Member.objects.filter(world_id=wid).count() == 3


def test_a_host_already_back_keeps_its_lease(settings, monkeypatch):
    """The server can get to a dropped connection after the phone has come back on a new one."""
    settings.LEASE_SECS, settings.HOST_GONE_SECS = 30, 2
    owner = App.new_player()
    wid = owner.post("/api/worlds", {"game": "cragmoor", "name": "Blink"})[1]["world"]["id"]
    present(owner, wid)
    assert owner.post(f"/api/worlds/{wid}/host/claim")[0] == 200
    until = World.objects.get(id=wid).lease_until
    lease.host_left(wid, owner.device)
    assert World.objects.get(id=wid).lease_until == until  # it's here: nothing is cut

    # back, and renewed, between our look and our cut
    def back(*_):
        presence.enter(wid, entry)
        assert owner.post(f"/api/worlds/{wid}/host/renew", {"epoch": 1})[0] == 200
        return False

    entry = {"device": owner.device, "player": owner.player, "name": "x", "color": "#000000", "icon": "x", "channel": "new"}
    presence.leave(owner.device)
    with monkeypatch.context() as m:
        m.setattr(lease.presence, "device_in", lambda *a: False if m.undo() else back())
        lease.host_left(wid, owner.device)
    assert World.objects.get(id=wid).lease_until > until
    # gone: only a moment more
    presence.leave(owner.device)
    lease.host_left(wid, owner.device)
    assert World.objects.get(id=wid).lease_until < until
