# Project status — stage 1 (backend)

Updated: 2026-12-25

## Done and verified

| Area | State | Evidence |
| --- | --- | --- |
| Schema (16 tables, full domain) | Done | `migrate` on an empty PostgreSQL database, 0 errors |
| State machine module | Done | `tests/test_state_machine.py` pins the table |
| Auth: register / OTP / verify / login / logout / sessions | Done | `tests/test_auth_flow.py` |
| Roles and guards (API + service) | Done | `tests/test_tasks.py`, `tests/test_admin.py` |
| Categories seeded + staff activation | Done | `seed_stage1`, `tests/test_admin.py` |
| Task creation + EGP 1,000 all-in limit | Done | `tests/test_tasks.py`, `tests/test_schema.py` |
| Task list/detail with history, role visibility | Done | `tests/test_tasks.py` |
| Admin API: dashboard, users, tasks, intervention | Done | `tests/test_admin.py` |
| Audit trail + append-only triggers | Done | `tests/test_schema.py` |
| Concurrency: simultaneous acceptance | Done | `tests/test_concurrency.py` (2 threads, Postgres) |

Suite: **81 tests, all passing** against PostgreSQL.

## Not built yet (out of stage-1 scope)

- Next.js frontend (Arabic RTL) — separate deliverable.
- Offers: submission, ranking, selection UI, offer windows.
- Payments, deposits, ledger writers, reconciliation (tables exist, no workflows).
- Notifications delivery (table exists, no writer).
- Disputes workflow, risk scoring, trips/route matching (tables exist).
- File uploads / evidence storage (table stores references only).
- Distributed rate limiting (locmem throttles in place), MFA for staff, Sentry, Redis/QStash.
- Load testing (k6/Locust) and a performance baseline.

## Known issues / open questions

1. `INTERVENTION_REQUIRED`, `DISPUTED`, `EXPIRED`, `FAILED_DELIVERY` have no outgoing
   transitions in the specified table — see DECISIONS.md D5. Needs a product decision.
2. Staff cannot intervene before a task is accepted (same D5).
3. One role per account; PRD implies a user may be customer and executor (D3).
4. Neon has not been exercised yet: the pooled `DATABASE_URL` in the vault needs the
   user's sandbox-approval before the agent can read it. All results above are from a
   local PostgreSQL 16 instance. The Neon run is the remaining verification step.

## Next concrete tasks

1. Run the same migrations and suite against the Neon database (blocked on vault approval).
2. Frontend stage: Next.js Arabic RTL customer and executor views against this API.
3. Offers stage: submit/rank/select offers, then tighten `accept` to an offer id.
