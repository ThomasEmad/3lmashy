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

Suite: **95 tests, all passing** against PostgreSQL — run in full locally (29s) and
verified on Neon across the same suite in chunks (95 passed, 0 failed).

Neon: `threelmashy_stage1` on the 3LMashy project, Frankfurt, Postgres 17. All 24
migrations applied from empty through the pooled endpoint; the schema is 22 public
tables. The pre-existing `neondb` database from the earlier z.ai build was left
untouched.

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

1. ~~Transition-table gaps~~ — closed by decision (DECISIONS.md D5): staff can intervene
   from any live status, and intervention, dispute, expiry and failed delivery all have
   exits. Eleven tests cover the new edges and the staff-only policy.
2. One role per account; PRD implies a user may be customer and executor (D3).
3. Neon carries a pre-existing schema in `neondb` from the earlier z.ai build (18 tables,
   UUID primary keys, one user row). It was left untouched; the stage-1 schema lives in a
   separate database, `threelmashy_stage1`, on the same project.

## Next concrete tasks

1. Run the same migrations and suite against the Neon database (blocked on vault approval).
2. Frontend stage: Next.js Arabic RTL customer and executor views against this API.
3. Offers stage: submit/rank/select offers, then tighten `accept` to an offer id.
