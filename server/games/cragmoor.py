"""Cragmoor online: an always-on block world, hosted by server/world/cragmoor.mjs."""

import secrets

ID = "cragmoor"
TITLE = "Cragmoor"
MAX_PLAYERS = 8
WORLD_HOST = True

MODES = ("survival", "creative")
SEED_MAX = 2**31 - 1


def clean_settings(raw):
    raw = raw or {}
    if not isinstance(raw, dict):
        raise ValueError("settings must be an object")
    unknown = set(raw) - {"seed", "mode"}
    if unknown:
        raise ValueError(f"unknown settings: {', '.join(sorted(unknown))}")
    seed = raw.get("seed")
    if seed is None:
        seed = secrets.randbelow(SEED_MAX)
    if isinstance(seed, bool) or not isinstance(seed, int) or not 0 <= seed <= SEED_MAX:
        raise ValueError(f"seed must be a whole number from 0 to {SEED_MAX}")
    mode = raw.get("mode", "survival")
    if mode not in MODES:
        raise ValueError(f"mode must be one of: {', '.join(MODES)}")
    return {"seed": seed, "mode": mode}


def default_server_name(owner_name):
    return f"{owner_name}'s world"[:40]
