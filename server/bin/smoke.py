"""Smoke test against a running server: health, a new player, a second device by player code, a save
round trip between them, a room with an invite, and the socket's hello/enter/chat.
Usage: uv run python bin/smoke.py https://<app>.herokuapp.com   (makes throwaway players named "Smoke Test")"""

import asyncio
import json
import sys
import urllib.error
import urllib.request

import websockets

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8000").rstrip("/")
ORIGIN = "https://andrewbeers.me"


def call(method, path, body=None, token=None):
    req = urllib.request.Request(BASE + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Content-Type": "application/json", "Origin": ORIGIN,
                                          **({"Authorization": f"Bearer {token}"} if token else {})})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status, json.loads(r.read() or b"null"), r.headers
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"null"), e.headers


def check(cond, what):
    print(("ok   " if cond else "FAIL ") + what)
    if not cond:
        sys.exit(1)


async def socket(token, room):
    url = BASE.replace("http", "ws", 1) + "/ws"
    async with websockets.connect(url, origin=ORIGIN) as ws:
        await ws.send(json.dumps({"t": "hello", "token": token}))
        check(json.loads(await ws.recv())["t"] == "welcome", "socket hello")
        await ws.send(json.dumps({"t": "enter", "world": room}))
        check(json.loads(await ws.recv())["t"] == "entered", "socket enter room")
        await ws.send(json.dumps({"t": "chat", "text": "smoke"}))
        frames = [json.loads(await ws.recv()) for _ in range(2)]
        check(any(f["t"] == "chat" and f["text"] == "smoke" for f in frames), "chat passes through")


def main():
    status, health, headers = call("GET", "/api/health")
    check(status == 200 and health["ok"], f"health {health}")
    check(headers.get("Access-Control-Allow-Origin") == ORIGIN, "CORS for the arcade")
    status, a, _ = call("POST", "/api/players", {"name": "Smoke Test", "label": "smoke"})
    check(status == 201, f"new player {a['player']['name']}")
    status, b, _ = call("POST", "/api/signin", {"code": a["code"], "label": "smoke 2"})
    check(status == 200 and b["player"]["id"] == a["player"]["id"], "second device by player code")
    status, pushed, _ = call("POST", "/api/me/saves/smoke", {"pieces": [{"key": "save", "data": {"n": 1}}]}, a["token"])
    check(status == 200 and pushed["saved"][0]["rev"] == 1, "push a save")
    status, pulled, _ = call("GET", "/api/me/saves/smoke?since=0", token=b["token"])
    check(pulled["pieces"][0]["data"] == {"n": 1}, "pull it on the other device")
    status, room, _ = call("POST", "/api/worlds", {"game": "smoke", "name": "Smoke room", "persistent": False},
                           a["token"])
    check(status == 201, "make a room")
    status, inv, _ = call("GET", f"/api/worlds/{room['world']['id']}/invite", token=a["token"])
    check(status == 200 and len(inv["invite"]["code"].split("-")) == 4, "invite code")
    asyncio.run(socket(a["token"], room["world"]["id"]))
    for t, d in ((a["token"], b["device"]["id"]), (a["token"], a["device"]["id"])):
        call("DELETE", f"/api/me/devices/{d}", token=t)  # sign the throwaway devices out
    print("smoke test passed")


main()
