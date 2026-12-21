"""The database thread pool (fold/pool.py): a slow request must not hold up a quick one."""

import asyncio
import json
import threading
import time

import pytest
from asgiref.testing import ApplicationCommunicator
from django.db import connection
from django.urls import path

from fold import pool
from fold.api import api
from fold.urls import urlpatterns as real_urls

DELAY = 1.5


@api(("GET"), auth=False)
def slow(request):
    time.sleep(DELAY)  # stands for a big save holding its thread
    with connection.cursor() as c:
        c.execute("select 1")
    return {"ok": "slow"}


@api(("GET"), auth=False)
def quick(request):
    with connection.cursor() as c:
        c.execute("select 1")
    return {"ok": "quick", "thread": threading.current_thread().name}


urlpatterns = [path("t/slow", slow), path("t/quick", quick), *real_urls]


async def fetch(app, url):
    scope = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": "GET", "path": url,
             "raw_path": url.encode(), "query_string": b"", "headers": [(b"host", b"testserver")],
             "client": ("10.0.0.9", 1), "server": ("testserver", 80), "scheme": "http"}
    comm = ApplicationCommunicator(app, scope)
    await comm.send_input({"type": "http.request", "body": b"", "more_body": False})
    start = await comm.receive_output(10)
    body = await comm.receive_output(10)
    assert start["status"] == 200, body
    return body["body"]


@pytest.mark.django_db(transaction=True)
async def test_slow_request_does_not_block_a_quick_one(settings):
    settings.ROOT_URLCONF = "tests.test_pool"
    app = pool.PooledASGIHandler()
    t0 = time.monotonic()
    slow_task = asyncio.create_task(fetch(app, "/t/slow"))
    await asyncio.sleep(0.3)  # the slow one is now running on its thread
    t1 = time.monotonic()
    assert b"quick" in await fetch(app, "/t/quick")
    quick_took = time.monotonic() - t1
    assert not slow_task.done(), "the slow request should still be running"
    assert quick_took < DELAY / 2, f"quick request waited {quick_took:.2f}s behind the slow one"
    assert b"slow" in await slow_task
    assert time.monotonic() - t0 < DELAY * 1.5


@pytest.mark.django_db(transaction=True)
async def test_more_requests_than_threads_all_finish_and_stay_within_the_pool(settings):
    settings.ROOT_URLCONF = "tests.test_pool"
    app = pool.PooledASGIHandler()
    n = pool.DB_THREADS * 4
    results = await asyncio.gather(*(fetch(app, "/t/quick") for _ in range(n)))
    assert all(b"quick" in r for r in results)
    threads = {json.loads(r)["thread"] for r in results}
    assert len(threads) <= pool.DB_THREADS and all(t.startswith("db") for t in threads), threads
