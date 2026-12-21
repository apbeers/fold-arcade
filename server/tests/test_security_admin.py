"""Security headers, CORS for the arcade's origins only, and the staff admin (login required; restore)."""

import pytest
from django.contrib.auth.models import User

from saves.models import Piece
from tests.conftest import App

pytestmark = pytest.mark.django_db


def test_health_and_headers(client):
    r = client.get("/api/health")
    assert r.json()["ok"] is True
    assert r.headers["X-Frame-Options"] == "DENY" and r.headers["X-Content-Type-Options"] == "nosniff"
    assert "default-src 'self'" in r.headers["Content-Security-Policy"]


def test_cors_allows_the_arcade_and_localhost_only(client):
    pre = client.options("/api/me", headers={"Origin": "https://andrewbeers.me", "Access-Control-Request-Method": "POST"})
    assert pre.status_code == 204 and pre.headers["Access-Control-Allow-Origin"] == "https://andrewbeers.me"
    assert "Authorization" in pre.headers["Access-Control-Allow-Headers"]
    assert "DELETE" in pre.headers["Access-Control-Allow-Methods"]
    local = client.get("/api/health", headers={"Origin": "http://localhost:8765"})
    assert local.headers["Access-Control-Allow-Origin"] == "http://localhost:8765"
    evil = client.get("/api/health", headers={"Origin": "https://evil.example"})
    assert "Access-Control-Allow-Origin" not in evil.headers


def test_admin_needs_staff_and_can_restore(client):
    assert client.get("/admin/").status_code == 302
    a = App.new_player()
    a.post("/api/me/saves/snake", {"pieces": [{"key": "save", "data": {"v": 1}}]})
    a.post("/api/me/saves/snake", {"pieces": [{"key": "save", "data": {"v": 2}}]})
    piece = Piece.objects.get(key="save")
    rev = piece.revisions.get()
    staff = User.objects.create_superuser("staff", "staff@example.com", "pw-for-tests-only")
    client.force_login(staff)
    for url in ["/admin/", "/admin/accounts/player/", f"/admin/accounts/player/{a.player}/change/",
                "/admin/worlds/world/", "/admin/saves/store/", f"/admin/saves/piece/{piece.id}/change/",
                "/admin/saves/piecerevision/"]:
        assert client.get(url).status_code == 200, url
    url = f"/admin/saves/piece/{piece.id}/restore/{rev.id}/"
    assert b"Yes, restore it" in client.get(url).content
    assert client.post(url).status_code == 302
    assert a.get("/api/me/saves/snake?since=2")[1]["pieces"][0]["data"] == {"v": 1}
