"""Security settings: headers on every response, and production settings when running on Heroku."""
import os
import subprocess
import sys


def test_security_headers(client):
    r = client.get("/api/health")
    csp = r.headers["Content-Security-Policy"]
    assert "default-src 'self'" in csp and "frame-ancestors 'none'" in csp and "object-src 'none'" in csp
    assert r.headers["X-Frame-Options"] == "DENY"
    assert r.headers["X-Content-Type-Options"] == "nosniff"
    assert r.headers["Referrer-Policy"] == "same-origin"
    assert r.headers["Cross-Origin-Opener-Policy"] == "same-origin"


def _settings_on_heroku(extra):
    env = {**os.environ, "DYNO": "web.1", "DJANGO_SECRET_KEY": "x" * 60, "DEBUG": "1", **extra}
    code = (
        "import django, json; django.setup(); from django.conf import settings as s; "
        "print(json.dumps([s.DEBUG, s.SECURE_SSL_REDIRECT, s.SESSION_COOKIE_SECURE, s.CSRF_COOKIE_SECURE, "
        "s.SECURE_HSTS_SECONDS, s.SECURE_HSTS_INCLUDE_SUBDOMAINS, s.SECURE_HSTS_PRELOAD, s.SECURE_PROXY_SSL_HEADER]))"
    )
    out = subprocess.run([sys.executable, "-c", code], env={**env, "DJANGO_SETTINGS_MODULE": "fold.settings"},
                         capture_output=True, text=True, check=True, cwd=os.path.dirname(os.path.dirname(__file__)))
    return out.stdout.strip().splitlines()[-1]


def test_heroku_is_never_in_debug_and_https_only():
    import json
    debug, ssl, sess, csrf, hsts, sub, preload, proxy = json.loads(_settings_on_heroku({}))
    assert debug is False                      # DEBUG=1 is ignored on a dyno
    assert ssl and sess and csrf and sub and preload
    assert hsts >= 365 * 24 * 3600
    assert proxy == ["HTTP_X_FORWARDED_PROTO", "https"]
