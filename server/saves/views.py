"""A player's own cloud saves over HTTP: the list of their stores and pull/push for one game's store
("platform" holds arcade-wide settings). A world's store is served by worlds.views.world_saves."""

from fold.api import api, check_game
from worlds.views import since_of

from . import services
from .tidy import maybe_tidy
from .models import Store


@api("GET")
def stores(request):
    maybe_tidy()
    rows = Store.objects.filter(player=request.player, world=None).order_by("game")
    return {"stores": [services.store_json(s) for s in rows]}


@api("GET", "POST")
def store(request, game):
    check_game(game)
    if request.method == "GET":
        s = services.player_store(request.player, game)
        if s is None:
            since = since_of(request)
            return {"seq": 0, "until": 0, "more": False, "reset": since > 0, "pieces": []}
        return services.json_response(services.pull(s, since_of(request)))
    s = services.player_store(request.player, game, create=True)
    return services.json_response(services.push(s, request.device, request.data.get("pieces")))
