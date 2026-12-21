"""CORS for /api/: the arcade's pages (another origin) may call the API with a device token.
Allowed: settings.CORS_ORIGINS exactly, and settings.CORS_ORIGIN_PATTERNS (local test servers).
No cookies cross origins (no Allow-Credentials): the API authenticates by the Authorization header only."""

import re

from django.conf import settings
from django.http import HttpResponse


def origin_allowed(origin):
    if not origin:
        return False
    if origin in settings.CORS_ORIGINS:
        return True
    return any(re.match(p, origin) for p in settings.CORS_ORIGIN_PATTERNS)


class CorsMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if not request.path.startswith("/api/"):
            return self.get_response(request)
        origin = request.headers.get("Origin")
        preflight = request.method == "OPTIONS" and "Access-Control-Request-Method" in request.headers
        response = HttpResponse(status=204) if preflight else self.get_response(request)
        response.headers["Vary"] = "Origin"
        if origin_allowed(origin):
            response.headers["Access-Control-Allow-Origin"] = origin
            response.headers["Access-Control-Expose-Headers"] = "Retry-After"
            if preflight:
                response.headers["Access-Control-Allow-Methods"] = "GET, POST, PATCH, DELETE, OPTIONS"
                response.headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type"
                response.headers["Access-Control-Max-Age"] = "86400"
        return response
