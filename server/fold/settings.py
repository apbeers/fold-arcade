"""Settings for the platform server. Everything that differs between a laptop and Heroku comes from
environment variables (Heroku "config vars"); the limits players' apps rely on are at the bottom and are
listed in server/API.md ("Limits")."""

import os
from pathlib import Path

import dj_database_url
from django.core.exceptions import ImproperlyConfigured
from django.utils.csp import CSP

BASE_DIR = Path(__file__).resolve().parent.parent


def env(name, default=None):
    value = os.environ.get(name)
    return default if value in (None, "") else value


def env_bool(name, default=False):
    return str(env(name, "1" if default else "0")).lower() in ("1", "true", "yes", "on")


def env_int(name, default):
    return int(env(name, str(default)))


def env_list(name, default=""):
    return [x.strip() for x in env(name, default).split(",") if x.strip()]


# On a Heroku dyno the safe defaults always apply. Elsewhere DEBUG is on unless a real database is
# configured (so `manage.py runserver` and the tests just work on a laptop).
ON_HEROKU = "DYNO" in os.environ
DEBUG = False if ON_HEROKU else env_bool("DEBUG", default="DATABASE_URL" not in os.environ)

SECRET_KEY = env("DJANGO_SECRET_KEY")
if not SECRET_KEY:
    if not DEBUG:
        raise ImproperlyConfigured("Set the DJANGO_SECRET_KEY config var (a long random string).")
    SECRET_KEY = "dev-only-not-secret"

ALLOWED_HOSTS = env_list("ALLOWED_HOSTS", "*" if DEBUG else ".herokuapp.com")
CSRF_TRUSTED_ORIGINS = env_list("CSRF_TRUSTED_ORIGINS")

# Websites allowed to call the API and open the socket: the arcade, and local test servers on any port.
CORS_ORIGINS = ["https://andrewbeers.me", *env_list("CORS_EXTRA_ORIGINS")]
CORS_ORIGIN_PATTERNS = [r"^http://localhost(:\d+)?$", r"^http://127\.0\.0\.1(:\d+)?$"]

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "channels",
    "accounts",
    "worlds",
    "saves",
    "friends",
    "diag",
]

MIDDLEWARE = [
    "fold.cors.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "django.middleware.csp.ContentSecurityPolicyMiddleware",
]

ROOT_URLCONF = "fold.urls"
ASGI_APPLICATION = "fold.asgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

DATABASES = {
    "default": dj_database_url.config(
        default=f"sqlite:///{BASE_DIR / 'db.sqlite3'}", conn_max_age=env_int("DB_CONN_MAX_AGE", 600),
        conn_health_checks=True,
    )
}
if DATABASES["default"]["ENGINE"].endswith("sqlite3"):
    # Laptop and tests: a file (also for the test database, so threads in the tests share it), and
    # write transactions that wait for each other instead of failing.
    DATABASES["default"]["CONN_MAX_AGE"] = 0
    DATABASES["default"]["OPTIONS"] = {"transaction_mode": "IMMEDIATE", "timeout": 20}
    DATABASES["default"]["TEST"] = {"NAME": str(BASE_DIR / ".test-db.sqlite3")}
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# One web dyno, one process: socket groups, presence and rate-limit counters live in memory.
CHANNEL_LAYERS = {"default": {"BACKEND": "channels.layers.InMemoryChannelLayer", "CONFIG": {"capacity": 500}}}
CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "OPTIONS": {"MAX_ENTRIES": 50000}}}

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedStaticFilesStorage"},
}

# ---------------------------------------------------------------- security
SECURE_CSP = {
    "default-src": [CSP.SELF],
    "script-src": [CSP.SELF],
    "style-src": [CSP.SELF],
    "img-src": [CSP.SELF, "data:"],
    "connect-src": [CSP.SELF],
    "font-src": [CSP.SELF],
    "object-src": [CSP.NONE],
    "base-uri": [CSP.NONE],
    "form-action": [CSP.SELF],
    "frame-ancestors": [CSP.NONE],
}
X_FRAME_OPTIONS = "DENY"
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "same-origin"
SECURE_CROSS_ORIGIN_OPENER_POLICY = "same-origin"
SESSION_COOKIE_HTTPONLY = True
CSRF_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SAMESITE = "Lax"
SESSION_COOKIE_AGE = 8 * 3600
SESSION_EXPIRE_AT_BROWSER_CLOSE = True

if not DEBUG:
    # HTTPS only: Heroku's router terminates TLS and says so in X-Forwarded-Proto.
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SECURE_SSL_REDIRECT = True
    SECURE_REDIRECT_EXEMPT = [r"^api/health$"]
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_HSTS_SECONDS = env_int("SECURE_HSTS_SECONDS", 365 * 24 * 3600)
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_HSTS_PRELOAD = True

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    # Every line goes to stdout (Heroku's "View logs"); join events and warnings/errors also go to the debug
    # table (diag/, server/AGENTS.md "The debug log"). Codes, tokens and addresses are cut out of both.
    "filters": {"redact": {"()": "diag.handler.Redact"}},
    "handlers": {
        "console": {"class": "logging.StreamHandler", "filters": ["redact"]},
        "db": {"class": "diag.handler.DbHandler", "filters": ["redact"]},
    },
    "root": {"handlers": ["console", "db"], "level": env("LOG_LEVEL", "INFO")},
}

# The debug log (diag/): written in the background, pruned by age and count.
DEBUG_LOG_BACKGROUND = True  # tests turn it off and flush by hand
DEBUG_LOG_DAYS = env_int("DEBUG_LOG_DAYS", 14)
DEBUG_LOG_MAX_ROWS = env_int("DEBUG_LOG_MAX_ROWS", 20000)  # from the server, and as many again from phones
DEBUG_LOG_KEY = env("DEBUG_LOG_KEY", "")  # optional extra read key for /api/debug (16 characters or more)
RATE_DEBUG_LOG = (env_int("RATE_DEBUG_LOG", 30), 60)  # batches of phone events, per IP

# ---------------------------------------------------------------- limits (server/API.md, "Limits")
# Request bodies: a push of many save pieces at once.
DATA_UPLOAD_MAX_MEMORY_SIZE = env_int("BODY_MAX_BYTES", 4 * 1024 * 1024)
PIECE_MAX_BYTES = env_int("PIECE_MAX_BYTES", 1024 * 1024)  # one save piece's JSON
PUSH_MAX_PIECES = 200  # pieces in one push
PULL_MAX_BYTES = 2 * 1024 * 1024  # a pull answer stops after this much data (more: true)
PULL_MAX_PIECES = 500
PLAYER_QUOTA_BYTES = env_int("PLAYER_QUOTA_BYTES", 50 * 1024 * 1024)  # all of a player's own stores
IMPORT_MAX_BYTES = 64 * 1024 * 1024  # a backup file staff put back: read in memory
WORLD_QUOTA_BYTES = env_int("WORLD_QUOTA_BYTES", 100 * 1024 * 1024)  # one world's store
ARCHIVE_EVERY_SECS = env_int("ARCHIVE_EVERY_SECS", 600)  # a piece keeps an old version at most this often
MAX_DEVICES = 20  # linked devices per player
MAX_WORLDS_OWNED = 100
MAX_MEMBERS = 16  # players in one world (members, owner included)
KEEP_VERSIONS = env_int("KEEP_VERSIONS", 5)  # old versions of a piece always kept (saves/tidy.py)
KEEP_DAYS = env_int("KEEP_DAYS", 30)  # and everything replaced in the last this many days
POINT_DAYS = env_int("POINT_DAYS", 14)  # a world's restore points are kept this long (saves/points.py)
KEEP_POINTS = env_int("KEEP_POINTS", 3)  # and the newest ones however old
TIDY_EVERY_SECS = env_int("TIDY_EVERY_SECS", 86400)  # 0: never
ROOM_IDLE_SECS = env_int("ROOM_IDLE_SECS", 120)  # an empty room closes after this
ASK_SECS = 600  # an ask to join waits this long for the owner's answer

# Host lease (server/API.md, "Hosting")
LEASE_SECS = env_int("LEASE_SECS", 10)
HOST_GONE_SECS = env_int("HOST_GONE_SECS", 2)  # a host whose device left the world: its lease ends this soon
OWNER_GONE_SECS = env_int("OWNER_GONE_SECS", 10)  # owner-only world: the owner's dropped phone has this long to come back

# Rate limits: (requests, per seconds)
RATE_DEVICE = (600, 60)  # any authenticated request, per device
RATE_CODES = (env_int("RATE_CODES", 10), 60)  # attempts to use a code (sign in, join, peek), per IP and per device
RATE_NEW_PLAYERS = (30, 3600)  # new players, per IP
RATE_ASKS = (10, 60)  # asks to join, per player
WS_STATUS_RATE = (20, 10)  # "what I'm playing" updates per socket

# Socket limits
WS_MAX_BYTES = 64 * 1024  # one frame (uvicorn --ws-max-size too)
WS_RELAY_MAX_BYTES = 8 * 1024  # one relayed message
WS_RELAY_RATE = (150, 1)  # relayed frames per device: 150 a second (burst); all play goes through the relay
WS_CHAT_MAX_CHARS = 300
WS_CHAT_RATE = (5, 5)  # 5 chat lines per 5 seconds
WS_HELLO_SECS = 10  # a socket must say hello within this

