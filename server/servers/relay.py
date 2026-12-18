"""Names shared by the websocket relay (consumers.py), the API and the admin."""

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer

HOST_GROUP = "world-host"  # the one world worker connection joins this group
WORKER_KEY = "world-worker"  # cache key: set while a worker is connected (for /api/health and players)
WORKER_TTL = 120  # seconds; refreshed every 30 s while connected


def online_key(server_id):
    """Cache key: the names of the players connected to a server right now."""
    return f"online:{server_id}"


def notify_archived(server_ids):
    """Tell the worker to save and stop these servers' worlds, and disconnect their players."""
    layer = get_channel_layer()
    if layer is None:
        return
    for sid in server_ids:
        async_to_sync(layer.group_send)(HOST_GROUP, {"type": "server.archived", "room": str(sid)})
