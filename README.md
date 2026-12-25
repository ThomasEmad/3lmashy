# 3LMashy — عالماشي

Peer-to-peer task marketplace and route-based delivery network for Egypt.
This repository contains the **stage 1 backend**: Django 5 + Django REST Framework + PostgreSQL.

The Next.js frontend is a separate deliverable and is not in this repository yet;
`frontend/` is reserved for it.

## What stage 1 delivers

- Phone + password registration, login, logout and session records.
- OTP delivery behind a provider interface, with a development provider that writes the
  code to the server log (no paid SMS service).
- Three roles — customer, executor, staff — enforced in the API layer *and* in the service layer.
- Four seeded service categories with server-validated, category-specific fields;
  staff can activate and deactivate a category.
- Task creation with the EGP 1,000 all-in ceiling enforced in the service layer and in the database.
- Task list and detail APIs with role-based visibility and full state history.
- A staff admin API: dashboard counters, user list, task list/detail with history, and an
  intervention action that requires a written reason and writes both an `AuditLog` row and a
  `TaskStateHistory` row.
- The complete domain schema from the project specification, including tables later stages need
  (offers, trips, ledger, disputes, risk signals, notifications, evidence).
- One module owns the task state machine; every status change goes through it.

## Requirements

- Python 3.10+ (the Docker image uses 3.12)
- PostgreSQL 14+ (developed and tested against PostgreSQL; there is no SQLite path)

## Local setup

```bash
cp .env.example .env          # then set DATABASE_URL and DJANGO_SECRET_KEY
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt

cd backend
python manage.py migrate
python manage.py seed_stage1 --staff-password 'choose-a-strong-one'
python manage.py runserver
```

`seed_stage1` creates the four categories and one staff account
(default phone `+201000000001`, override with `--staff-phone`). If you omit
`--staff-password` it generates one and prints it once.

### Docker

```bash
docker compose up --build
```

Compose starts PostgreSQL 16 and the API, runs migrations, and seeds stage 1.
Set `STAFF_PASSWORD` in the environment (or let the seed generate one and read it
from the container log).

## Tests

```bash
cd backend
pytest                       # the whole suite, against PostgreSQL
pytest tests/test_concurrency.py -v
```

The suite covers the eight stage-1 acceptance criteria, including a real
concurrency test: two threads, two connections, two simultaneous acceptances of
the same task, one winner.

## API map

| Method | Path | Who |
| --- | --- | --- |
| POST | `/api/v1/auth/register/` | anyone |
| POST | `/api/v1/auth/otp/send/` | anyone |
| POST | `/api/v1/auth/otp/verify/` | anyone |
| POST | `/api/v1/auth/login/` | anyone |
| POST | `/api/v1/auth/logout/` | authenticated |
| GET | `/api/v1/auth/me/` | authenticated |
| GET | `/api/v1/categories/` | anyone |
| GET | `/api/v1/tasks/` | authenticated (role-scoped) |
| POST | `/api/v1/tasks/` | customer |
| GET | `/api/v1/tasks/{id}/` | owner, assigned executor, staff |
| POST | `/api/v1/tasks/{id}/publish/` | owning customer |
| POST | `/api/v1/tasks/{id}/accept/` | executor |
| POST | `/api/v1/tasks/{id}/transitions/` | policy-checked |
| GET | `/api/v1/admin/dashboard/` | staff |
| GET | `/api/v1/admin/users/` | staff |
| GET | `/api/v1/admin/tasks/` | staff |
| GET | `/api/v1/admin/tasks/{id}/` | staff |
| POST | `/api/v1/admin/tasks/{id}/intervene/` | staff |
| POST | `/api/v1/admin/categories/{id}/activation/` | staff |
| GET | `/api/v1/admin/audit-log/` | staff |
| GET | `/healthz`, `/readyz` | anyone |

Errors always come back in one envelope:

```json
{"error": {"code": "invalid_transition", "message": "A task cannot move from PUBLISHED to DELIVERED.", "details": {"from": "PUBLISHED", "to": "DELIVERED", "allowed": ["..."]}}}
```

## Documentation

- `ARCHITECTURE.md` — module boundaries and the flow of a request
- `DECISIONS.md` — every decision the specification left open, and the open questions
- `PROJECT_STATUS.md` — what is done, what is not, what is next
- `SECURITY.md` — controls in place and the deployment checklist
- `DEVELOPMENT.md` — day-to-day workflow
- `API_CONVENTIONS.md` — envelope, pagination, money, dates
