"""Presence and socket groups live in memory, so the server must be one process. uvicorn takes its worker count
from WEB_CONCURRENCY (Heroku sets it) unless the start script says otherwise."""

from pathlib import Path


def test_start_script_pins_one_worker():
    start = (Path(__file__).resolve().parent.parent / "bin" / "start").read_text()
    run = next(line for line in start.splitlines() if line.startswith("exec uvicorn")) + start.split("exec uvicorn", 1)[1]
    assert "--workers 1" in run
