"""Django's logging → stdout (Heroku's "View logs") and the debug table. Imported while logging is being set
up, before the apps are ready, so it touches no models at import."""

import logging
import traceback

from .redact import redact


class Redact(logging.Filter):
    """Every line, on the console too: no codes, tokens or addresses (redact.py)."""

    def filter(self, record):
        try:
            record.msg, record.args = redact(record.getMessage()), ()
            if record.exc_info and not record.exc_text:
                record.exc_text = redact("".join(traceback.format_exception(*record.exc_info)))
            record.fa_exc, record.exc_info = record.exc_text, None
        except Exception:  # noqa: BLE001
            record.msg, record.args, record.exc_info = "(a log line that couldn't be read)", (), None
        return True


class DbHandler(logging.Handler):
    """Events (diag.events) at any level; anything else from our own code or Django at warning and above."""

    def emit(self, record):
        try:
            if record.name.startswith(("django.db", "django.security.DisallowedHost")):
                return
            event = getattr(record, "fa", None)
            if event is None:
                if record.levelno < logging.WARNING:
                    return
                if record.name == "django.request" and getattr(record, "status_code", 500) < 500:
                    return  # 4xx: our API records its own, and scanners would fill the table
                detail = {"message": record.getMessage()}
                trace = getattr(record, "fa_exc", None) or record.exc_text
                if trace:
                    detail["trace"] = trace[-1400:]
                event = {"kind": f"log.{record.name}"[:60], "detail": detail}
            from . import record as recorder

            recorder.add(event["kind"], record.levelname.lower(), **{k: v for k, v in event.items() if k != "kind"})
        except Exception:  # noqa: BLE001 - never raise from logging
            pass
