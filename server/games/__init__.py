"""The games that can be played online, one module each (games/<id>.py).

A game module defines:
    ID            the game's id in the arcade (games/<id>/ on the site)
    TITLE         its name
    MAX_PLAYERS   how many phones may be connected to one server at once
    WORLD_HOST    True if its world runs on the server (a world host in server/world/<id>.mjs)
    clean_settings(raw: dict) -> dict    checks/fills a new server's settings; raise ValueError if bad
    default_server_name(owner_name: str) -> str

Adding a game = adding one module here; it is found automatically.
"""

import importlib
import pkgutil

_GAMES = {}


def _load():
    if not _GAMES:
        for info in pkgutil.iter_modules(__path__):
            if info.name.startswith("_"):
                continue
            mod = importlib.import_module(f"{__name__}.{info.name}")
            _GAMES[mod.ID] = mod
    return _GAMES


def get(game_id):
    """The module for an online game, or None."""
    return _load().get(game_id)


def all_games():
    return dict(_load())


def choices():
    return [(g.ID, g.TITLE) for g in _load().values()]
