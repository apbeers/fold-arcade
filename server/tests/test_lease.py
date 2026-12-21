"""The host lease under real concurrency: many devices claim at the same moment from separate threads
(separate database connections); exactly one wins. Runs on SQLite here and on Postgres in CI."""

import threading

import pytest
from django.db import connection

from tests.conftest import App
from worlds import presence
from worlds.models import World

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
