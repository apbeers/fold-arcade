"""A small fixed pool of database threads, shared by HTTP requests and websocket calls.

Django's own ASGI handler gives every request a thread of its own (and so a new database connection each time
and no limit), while Channels runs every websocket database call on one shared thread. Here each of `DB_THREADS`
(default 4) long-lived threads owns one database connection that is kept between requests. A request borrows a
thread once its body has arrived, so a slow upload never holds one, and waits (without blocking the event loop)
when all are busy. Keep it well under the Postgres plan's connection limit (Heroku Essential: 20).
Still one process: presence and socket groups live in memory."""

import asyncio
import contextvars
import functools
import os
import weakref
from concurrent.futures import ThreadPoolExecutor

from asgiref.sync import ThreadSensitiveContext
from channels.db import database_sync_to_async
from django.core.handlers.asgi import ASGIHandler

DB_THREADS = max(1, int(os.environ.get("DB_THREADS", "4")))
_executors = [ThreadPoolExecutor(max_workers=1, thread_name_prefix=f"db{i}") for i in range(DB_THREADS)]
_free = weakref.WeakKeyDictionary()  # event loop -> asyncio.Queue of idle executors (a queue belongs to one loop)


async def _acquire():
    loop = asyncio.get_running_loop()
    q = _free.get(loop)
    if q is None:
        q = _free[loop] = asyncio.Queue()
        for ex in _executors:
            q.put_nowait(ex)
    return q, await q.get()


def submit(fn):
    """Run fn later on a pool thread (with its kept connection), from any thread, without waiting: for work
    nobody waits on (the debug log). It queues behind whatever that thread is doing."""
    _executors[-1].submit(fn)


def pooled(fn):
    """Like channels' database_sync_to_async, but on one of the pool's threads."""

    @functools.wraps(fn)
    async def run(*args, **kwargs):
        q, ex = await _acquire()
        try:
            async with ThreadSensitiveContext(executor=ex):
                return await database_sync_to_async(fn)(*args, **kwargs)
        finally:
            q.put_nowait(ex)

    return run


_lease = contextvars.ContextVar("db_lease")


class PooledASGIHandler(ASGIHandler):
    """Django's ASGI handler, with request threads taken from the pool (see the module note)."""

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            raise ValueError(f"Django can only handle ASGI/HTTP connections, not {scope['type']}.")
        lease = {}
        token = _lease.set(lease)
        try:
            await self.handle(scope, receive, send)
        finally:
            _lease.reset(token)
            if "ctx" in lease:
                try:
                    await lease["ctx"].__aexit__(None, None, None)
                finally:
                    lease["queue"].put_nowait(lease["ex"])

    async def read_body(self, receive):
        body = await super().read_body(receive)  # the whole body first: waiting on a client holds no thread
        lease = _lease.get()
        lease["queue"], lease["ex"] = await _acquire()
        ctx = ThreadSensitiveContext(executor=lease["ex"])
        await ctx.__aenter__()
        lease["ctx"] = ctx
        return body
