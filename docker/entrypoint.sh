#!/usr/bin/env sh
set -e

if [ -z "${DATABASE_URL:-}" ]; then
  echo "DATABASE_URL is not set. PostgreSQL is required." >&2
  exit 1
fi

python manage.py migrate --noinput

if [ "${SEED_STAGE1:-true}" = "true" ]; then
  python manage.py seed_stage1
fi

exec "$@"
