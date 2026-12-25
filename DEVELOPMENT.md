# Development

## Everyday loop

```bash
cd backend
pytest -q                      # full suite
pytest tests/test_tasks.py -q  # one module
python manage.py makemigrations --check --dry-run
python manage.py runserver 0.0.0.0:8000
```

## Adding a rule

1. Business rule → `apps/<app>/services.py` (never in a view or serializer).
2. Status change → `apps/marketplace/state_service.py`, and if the table must change,
   change `core/state_machine.py` **and** its test together.
3. Database guarantee → a model constraint plus a migration; then a test in
   `tests/test_schema.py`.
4. Every new endpoint: a permission class, a service-level guard, and a test that the
   wrong role is refused.

## Environment

`.env` at the repository root. Required: `DATABASE_URL`. Recommended locally:
`DJANGO_DEBUG=true`, a throwaway `DJANGO_SECRET_KEY`.

## Seeding

`python manage.py seed_stage1 --staff-phone +201000000001 --staff-password '...'`
is idempotent: it updates category definitions and never resets an existing staff
password.

## Git

`main` is the deployable branch. Commit messages describe the behaviour change, not the
file list.
