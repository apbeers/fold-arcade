"""Shared test setup: plain HTTP (no HTTPS redirect), empty caches, presence and socket layers for every
test, and small helpers that act as one device of a player (sync `App`, async `AApp`)."""

import json

import pytest
from channels.layers import channel_layers
from django.core.cache import cache
from django.test import AsyncClient, Client

from diag import events, record
from worlds import presence


@pytest.fixture(autouse=True)
def fresh_state(settings):
    settings.SECURE_SSL_REDIRECT = False
    settings.STORAGES = {**settings.STORAGES,
                         "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"}}
    cache.clear()
    presence.reset()
    presence.started = -1e9  # the server has been up for long (rooms.py)
    channel_layers.backends.clear()
    settings.TIDY_EVERY_SECS = 0
    settings.DEBUG_LOG_BACKGROUND = False  # events wait in the queue until a test flushes them (test_debug_log.py)
    record.reset()
    events._seen.clear()
    yield
    cache.clear()
    presence.reset()
    channel_layers.backends.clear()


def _headers(token):
    return {"headers": {"Authorization": f"Bearer {token}"}} if token else {}


def _decode(resp):
    return resp.status_code, (json.loads(resp.content) if resp.content else None)


class App:
    """One device talking to the API (sync)."""

    def __init__(self, token=None, ip="10.0.0.1"):
        self.client, self.token, self.ip = Client(REMOTE_ADDR=ip), token, ip
        self.player = self.device = self.code = None

    def call(self, method, path, body=None):
        kw = {"content_type": "application/json", "data": json.dumps(body)} if body is not None else {}
        return _decode(getattr(self.client, method)(path, **kw, **_headers(self.token)))

    def get(self, path):
        return self.call("get", path)

    def post(self, path, body=None):
        return self.call("post", path, body if body is not None else {})

    def patch(self, path, body):
        return self.call("patch", path, body)

    def delete(self, path):
        return self.call("delete", path)

    def adopt(self, answer):
        self.token, self.player, self.device, self.code = (answer["token"], answer["player"]["id"],
                                                          answer["device"]["id"], answer["code"])
        return self

    @classmethod
    def new_player(cls, name=None, ip="10.0.0.1"):
        app = cls(ip=ip)
        status, body = app.post("/api/players", {"name": name, "label": "Phone"} if name else {"label": "Phone"})
        assert status == 201, body
        return app.adopt(body)


class AApp(App):
    """One device talking to the API from async tests."""

    def __init__(self, token=None, ip="10.0.0.1"):
        super().__init__(token, ip)
        self.client = AsyncClient(REMOTE_ADDR=ip)

    async def call(self, method, path, body=None):
        kw = {"content_type": "application/json", "data": json.dumps(body)} if body is not None else {}
        return _decode(await getattr(self.client, method)(path, **kw, **_headers(self.token)))

    async def get(self, path):
        return await self.call("get", path)

    async def post(self, path, body=None):
        return await self.call("post", path, body if body is not None else {})

    async def patch(self, path, body):
        return await self.call("patch", path, body)

    async def delete(self, path):
        return await self.call("delete", path)

    @classmethod
    async def new_player(cls, name=None, ip="10.0.0.1"):
        app = cls(ip=ip)
        status, body = await app.post("/api/players", {"name": name} if name else {})
        assert status == 201, body
        return app.adopt(body)
