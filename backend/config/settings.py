"""Django settings for the 3LMashy (عالماشي) backend.

Configuration is environment driven. Secrets never live in the repository.
"""

from __future__ import annotations

from pathlib import Path

from django.core.exceptions import ImproperlyConfigured

from .database import database_from_url
from .env import env, env_bool, env_int, env_list, load_env_file

BASE_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BASE_DIR.parent

load_env_file(REPO_ROOT / ".env")

DEBUG = env_bool("DJANGO_DEBUG", True)

SECRET_KEY = env("DJANGO_SECRET_KEY")
if not SECRET_KEY:
    if not DEBUG:
        raise ImproperlyConfigured("DJANGO_SECRET_KEY must be set when DJANGO_DEBUG is false.")
    SECRET_KEY = "dev-only-insecure-secret-key-do-not-use-in-production"

ALLOWED_HOSTS = env_list(
    "DJANGO_ALLOWED_HOSTS",
    ["localhost", "127.0.0.1", "testserver"] if DEBUG else [],
)
#: The deployed site's own origins. A browser posting to the API from the app's
#: domain must not need to spoof its host; anything else is added by env.
CSRF_TRUSTED_ORIGINS = list(
    dict.fromkeys(
        [
            *env_list("DJANGO_CSRF_TRUSTED_ORIGINS", []),
            #: The deployed site's own origins, always: a browser posting from
            #: the app's domain must not have to spoof its host, and a machine's
            #: .env must not be able to take them away.
            "https://3lmashy.vercel.app",
            "https://threelmashy.onrender.com",
        ]
    )
)

INSTALLED_APPS = [
    "django.contrib.contenttypes",
    "django.contrib.auth",
    "django.contrib.sessions",
    "rest_framework",
    "apps.accounts",
    "apps.catalog",
    "apps.marketplace",
    "apps.ledger",
    "apps.trips",
    "apps.trust",
    "apps.notifications",
    "apps.audit",
]

APPEND_SLASH = False

MIDDLEWARE = [
    "core.middleware.RequestIDMiddleware",
    "core.middleware.ApiSlashMiddleware",
    "core.middleware.StructuredRequestLogMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "core.middleware.RequestBodyLimitMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

TEMPLATES: list[dict] = []

DATABASES = {
    "default": database_from_url(
        env("DATABASE_URL"),
        test_name=env("DB_TEST_NAME", "test_3lmashy"),
        # A free-tier Postgres spends real time on every new connection. Keep a
        # connection for a minute, and let Django check it is still alive before
        # reusing it: the pooler in front of a serverless database drops idle
        # connections without telling us.
        conn_max_age=env_int("DB_CONN_MAX_AGE", 60),
        conn_health_checks=True,
    )
}

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

AUTH_USER_MODEL = "accounts.User"

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 8}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# --- Sessions -------------------------------------------------------------
SESSION_ENGINE = "django.contrib.sessions.backends.db"
SESSION_COOKIE_NAME = "3lmashy_session"
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
SESSION_COOKIE_SECURE = env_bool("DJANGO_SECURE_COOKIES", not DEBUG)
SESSION_COOKIE_AGE = env_int("SESSION_COOKIE_AGE", 60 * 60 * 24 * 14)
SESSION_EXPIRE_AT_BROWSER_CLOSE = False
CSRF_COOKIE_HTTPONLY = False
CSRF_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SECURE = env_bool("DJANGO_SECURE_COOKIES", not DEBUG)

# --- Transport security ---------------------------------------------------
SECURE_SSL_REDIRECT = env_bool("DJANGO_SECURE_SSL_REDIRECT", False)
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "same-origin"
X_FRAME_OPTIONS = "DENY"
SECURE_HSTS_SECONDS = env_int("DJANGO_SECURE_HSTS_SECONDS", 0)

LANGUAGE_CODE = "ar"
TIME_ZONE = "Africa/Cairo"
USE_I18N = True
USE_TZ = True

# --- Domain configuration -------------------------------------------------
# PRD 6.2: the maximum economic order value is EGP 1,000. The same number is
# enforced by a database check constraint (see apps/marketplace/migrations),
# and a test asserts both agree.
MAX_ORDER_VALUE_PIASTERS = 100_000
EGP = "EGP"

# Commission basis, service fee and deposit rules are open business decisions
# (PRD 23). They are configuration, not hardcoded policy.
#: The site's cut of the agreed amount, taken from the executor's side. The
#: customer pays the agreed amount and nothing on top of it for the commission.
COMMISSION_RATE_BPS = env_int("COMMISSION_RATE_BPS", 2_500)
SERVICE_FEE_PIASTERS = env_int("SERVICE_FEE_PIASTERS", 0)

# --- Offers (PRD 7) -------------------------------------------------------
# The reverse auction is configuration, not hardcoded policy: bounds, the
# window, expiry and the ranking weights all move without a code change. The
# weights are validated in apps.marketplace.offers, which refuses a setup that
# would rank on price alone.
OFFER_MIN_PIASTERS = env_int("OFFER_MIN_PIASTERS", 2_000)
OFFER_MAX_PIASTERS = env_int("OFFER_MAX_PIASTERS", 100_000)
OFFER_WINDOW_HOURS = env_int("OFFER_WINDOW_HOURS", 24)
#: How long a customer has to confirm a delivery before the task is considered
#: stale. Nothing closes the task automatically yet; the number is the promise
#: the interface makes to the customer and the executor, and it is the owner's
#: to change.
DELIVERY_CONFIRM_HOURS = env_int("DELIVERY_CONFIRM_HOURS", 72)
#: How long a finished task's money stays holdable before it is the executor's.
#: The window exists for the customer to raise a dispute over something he only
#: noticed after confirming; it is not a hold the platform keeps.
ESCROW_HOLD_HOURS = env_int("ESCROW_HOLD_HOURS", 6)
#: The InstaPay address customers transfer to. Empty until the owner gives a
#: real one: the interface then says the transfer is not set up yet instead of
#: sending anybody's money to an address nobody owns.
PLATFORM_INSTAPAY_ADDRESS = env("PLATFORM_INSTAPAY_ADDRESS", "")
OFFER_TTL_MINUTES = env_int("OFFER_TTL_MINUTES", 720)
OFFER_MAX_ACTIVE_PER_EXECUTOR = env_int("OFFER_MAX_ACTIVE_PER_EXECUTOR", 10)
OFFER_MAX_ETA_MINUTES = env_int("OFFER_MAX_ETA_MINUTES", 240)
OFFER_NEW_EXECUTOR_BOOST = 0.05

# Hand-over codes (pickup and delivery). The customer reads the code out; the
# executor types it to prove the hand-over. Configuration, not policy.
TASK_CODE_TTL_MINUTES = env_int("TASK_CODE_TTL_MINUTES", 240)
TASK_CODE_MAX_ATTEMPTS = env_int("TASK_CODE_MAX_ATTEMPTS", 5)
OFFER_RANKING_WEIGHTS = {
    "price": 0.40,
    "speed": 0.20,
    "reliability": 0.20,
    "trust": 0.10,
    "verification": 0.10,
}

OTP_CODE_LENGTH = 6
OTP_TTL_SECONDS = env_int("OTP_TTL_SECONDS", 300)
OTP_MAX_ATTEMPTS = env_int("OTP_MAX_ATTEMPTS", 5)
OTP_PROVIDER = env("OTP_PROVIDER", "apps.accounts.otp.DevOTPProvider")
EMAIL_OTP_PROVIDER = env("EMAIL_OTP_PROVIDER", "apps.accounts.otp.VercelRelayEmailProvider")
MAIL_RELAY_SECRET = env("MAIL_RELAY_SECRET", "")
EMAIL_HOST = env("EMAIL_HOST", "smtp.gmail.com")
EMAIL_PORT = int(env("EMAIL_PORT", "587"))
EMAIL_HOST_USER = env("EMAIL_HOST_USER", "")
EMAIL_HOST_PASSWORD = env("EMAIL_HOST_PASSWORD", "")
EMAIL_USE_TLS = True
# A blocked SMTP port otherwise hangs until the worker is killed.
EMAIL_TIMEOUT = 10

# Sign in with Google (OAuth 2.0 / OpenID Connect, basic scopes only).
GOOGLE_CLIENT_ID = env("GOOGLE_CLIENT_ID", "")
GOOGLE_CLIENT_SECRET = env("GOOGLE_CLIENT_SECRET", "")
FRONTEND_URL = env("FRONTEND_URL", "https://3lmashy.vercel.app")
GOOGLE_REDIRECT_URI = env(
    "GOOGLE_REDIRECT_URI", "https://3lmashy.vercel.app/api/v1/auth/google/callback"
)
DEFAULT_FROM_EMAIL = env("DEFAULT_FROM_EMAIL", "عالماشي <no-reply@3lmashy.app>")
OTP_RESEND_COOLDOWN_SECONDS = env_int("OTP_RESEND_COOLDOWN_SECONDS", 30)

# --- Sign-in attempts -----------------------------------------------------
#: Wrong passwords an account may take before each further wrong answer waits.
#: Counted on the user row (accounts_user.failed_login_count), not in the cache,
#: because the cache is this process's memory and a restart would hand a
#: guessing script a fresh allowance. Ten misses is far above a person
#: mistyping and far below a script.
#:
#: The wait doubles from the base and stops at the cap. It is not a lock: a
#: right password is never refused, so nobody can shut the owner of a number
#: out of his own account by guessing at it.
LOGIN_MAX_ATTEMPTS = env_int("LOGIN_MAX_ATTEMPTS", 10)
LOGIN_DELAY_BASE_SECONDS = env_int("LOGIN_DELAY_BASE_SECONDS", 30)
LOGIN_DELAY_CAP_SECONDS = env_int("LOGIN_DELAY_CAP_SECONDS", 900)

# --- REST framework -------------------------------------------------------
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework.authentication.SessionAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
    "DEFAULT_RENDERER_CLASSES": [
        "rest_framework.renderers.JSONRenderer",
    ],
    "DEFAULT_PAGINATION_CLASS": "core.pagination.DefaultPagination",
    "PAGE_SIZE": 20,
    "EXCEPTION_HANDLER": "core.errors.exception_handler",
    # Render puts one proxy in front of the app, so the client address is the
    # last hop of X-Forwarded-For. Without this DRF keys every anonymous
    # throttle bucket on the proxy's own address, which turns a per-IP limit
    # into one shared bucket for the whole site.
    "NUM_PROXIES": 1,
    # Every endpoint gets a ceiling, not just the auth ones. A free instance is
    # one small process: a client that loops, or a script that scrapes, would
    # take the site down for everyone. These are far above what a person does -
    # the busiest screen polls once every 12 seconds - and far below what a
    # runaway client does.
    "DEFAULT_THROTTLE_CLASSES": [
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "anon": "60/min",
        "user": "300/min",
        "otp_send": "10/hour",
        "otp_verify": "30/hour",
        "login": "30/hour",
        "register": "10/hour",
    },
    "TEST_REQUEST_DEFAULT_FORMAT": "json",
}

CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
        "LOCATION": "3lmashy-default",
    }
}

# --- Logging --------------------------------------------------------------
LOG_LEVEL = env("LOG_LEVEL", "INFO")

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "json": {"()": "core.logging.JsonFormatter"},
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "formatter": "json",
            "stream": "ext://sys.stdout",
        },
    },
    "root": {"handlers": ["console"], "level": LOG_LEVEL},
    "loggers": {
        "django.request": {"handlers": ["console"], "level": "WARNING", "propagate": False},
        "3lmashy": {"handlers": ["console"], "level": LOG_LEVEL, "propagate": False},
        "apps.accounts.otp": {"handlers": ["console"], "level": "INFO", "propagate": False},
    },
}
