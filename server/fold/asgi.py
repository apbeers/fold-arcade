"""ASGI entry: HTTP goes to Django, websockets to the relay (servers/consumers.py)."""

import os

from django.core.asgi import get_asgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "fold.settings")
django_app = get_asgi_application()

from channels.routing import ProtocolTypeRouter, URLRouter  # noqa: E402
from django.urls import path  # noqa: E402

from servers import consumers  # noqa: E402

websocket_urls = [
    path("ws/play/<str:server_id>/", consumers.PlayConsumer.as_asgi()),
    path("ws/host/", consumers.HostConsumer.as_asgi()),
]

application = ProtocolTypeRouter({"http": django_app, "websocket": URLRouter(websocket_urls)})
