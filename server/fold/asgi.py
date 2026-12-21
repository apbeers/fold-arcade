"""ASGI entry: HTTP goes to Django, the websocket at /ws to worlds.consumers.Socket."""

import os

import django

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "fold.settings")
django.setup(set_prefix=False)

from fold.pool import PooledASGIHandler

django_app = PooledASGIHandler()  # request threads come from a small pool: fold/pool.py

from channels.routing import ProtocolTypeRouter, URLRouter
from django.urls import path

from worlds.consumers import Socket

application = ProtocolTypeRouter({"http": django_app, "websocket": URLRouter([path("ws", Socket.as_asgi())])})
