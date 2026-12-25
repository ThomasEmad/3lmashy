"""Build Django database settings from a PostgreSQL connection string."""

from __future__ import annotations

from urllib.parse import parse_qsl, unquote, urlparse

from django.core.exceptions import ImproperlyConfigured

PASSTHROUGH_QUERY_OPTIONS = {
    "sslmode",
    "channel_binding",
    "connect_timeout",
    "application_name",
    "options",
    "target_session_attrs",
    "keepalives",
    "keepalives_idle",
    "keepalives_interval",
    "keepalives_count",
}


def database_from_url(
    url: str | None,
    *,
    test_name: str,
    conn_max_age: int = 0,
    conn_health_checks: bool = True,
) -> dict:
    """Return a Django DATABASES['default'] mapping for *url*.

    PostgreSQL is the only supported engine. There is deliberately no SQLite
    fallback: a broken connection string must fail loudly, not silently move the
    project onto a different database engine.
    """
    if not url:
        raise ImproperlyConfigured(
            "DATABASE_URL is not set. PostgreSQL is required for this project; "
            "set DATABASE_URL (see .env.example)."
        )

    parsed = urlparse(url)
    if parsed.scheme not in {"postgres", "postgresql"}:
        raise ImproperlyConfigured(
            f"DATABASE_URL must use the postgres:// or postgresql:// scheme, got {parsed.scheme!r}."
        )

    database_name = unquote(parsed.path.lstrip("/"))
    if not database_name:
        raise ImproperlyConfigured("DATABASE_URL is missing a database name.")

    query = dict(parse_qsl(parsed.query))
    options: dict[str, str] = {}
    for key, value in parse_qsl(parsed.query):
        if key in PASSTHROUGH_QUERY_OPTIONS:
            options[key] = value

    # A PostgreSQL host may also be a unix socket directory (``?host=/tmp/pg``),
    # which libpq accepts and a URL's authority cannot express. The local test
    # rig runs Postgres that way, so honour the query parameter when present.
    host = query.get("host") or parsed.hostname or ""
    # Neon's pooled endpoint runs PgBouncer in transaction mode, where
    # server-side cursors are not supported.
    disable_cursors = "-pooler" in host

    return {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": database_name,
        "USER": unquote(parsed.username or ""),
        "PASSWORD": unquote(parsed.password or ""),
        "HOST": host,
        "PORT": str(parsed.port or ""),
        "CONN_MAX_AGE": conn_max_age,
        "CONN_HEALTH_CHECKS": conn_health_checks,
        "DISABLE_SERVER_SIDE_CURSORS": disable_cursors,
        "ATOMIC_REQUESTS": False,
        "OPTIONS": options,
        "TEST": {"NAME": test_name},
    }
