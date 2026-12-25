# Decisions

Every item below is something the specification left open, or a place where two
instructions pulled in different directions. Each records what was chosen, why, and
what still needs a human decision.

## D1. PostgreSQL only, no SQLite fallback

`config/database.py` raises at startup when `DATABASE_URL` is missing or not a
`postgres://` URL. The concurrency guarantee depends on row locking, and the
specification forbids an engine switch.

## D2. Pooled connections

For hosts containing `-pooler` (Neon's PgBouncer in transaction mode) server-side
cursors are disabled automatically and `CONN_MAX_AGE` defaults to 0. This keeps
Django safe behind a transaction-mode pooler.

## D3. One role per account

`User.role` is a single value (`CUSTOMER`, `EXECUTOR`, `STAFF`) plus `staff_role`.
The PRD says any eligible user can request tasks *and* execute them, which implies a
user may hold both roles. Stage 1 keeps one role because every visibility rule and
guard is written against it, and because switching to a role set later is a
mechanical migration (join table plus guard update) rather than a rewrite.
**Open question for the product owner: should one account be both customer and executor?**

## D4. Order value, commission and fees

`order_value = budget + approved_purchase_amount + commission + service_fee`.

- Commission rate is configuration (`COMMISSION_RATE_BPS`, default 0).
- Service fee is configuration (`SERVICE_FEE_PIASTERS`, default 0).
- Both default to zero because PRD 23 lists the commission basis and provider fees as
  unapproved business decisions. The computation path exists and is tested with a
  non-zero rate.
- The EGP 1,000 ceiling itself is not configurable in the database: it is a check
  constraint, mirrored by `settings.MAX_ORDER_VALUE_PIASTERS`, with a test that the two
  agree.

## D5. Transition table: the two gaps were closed by decision

Stage 1 first implemented the specified table literally, which left two holes:
staff could not stop a task that had not been accepted, and
`INTERVENTION_REQUIRED`, `DISPUTED`, `EXPIRED` and `FAILED_DELIVERY` had no
outgoing edges, so they were terminal.

The product owner approved closing both on 2026-12-25, and the table now carries:

- `INTERVENTION_REQUIRED` reachable from `CREATED`, `PUBLISHED`,
  `RECEIVING_OFFERS`, `OFFER_SELECTED` as well as the four post-acceptance statuses.
- `INTERVENTION_REQUIRED -> CANCELLED`, or back to the status it was entered from.
  The origin is stored in `Task.intervention_origin` (check constraint: it must be
  set whenever the status is `INTERVENTION_REQUIRED`) and cleared on exit.
- `DISPUTED -> COMPLETED | CANCELLED`.
- `EXPIRED -> CANCELLED | PUBLISHED` (relist).
- `FAILED_DELIVERY -> INTERVENTION_REQUIRED | CANCELLED`.

Every one of those edges is staff-only: `STAFF_ONLY_SOURCES` in
`state_service.py` refuses a customer or executor before the machine is even
consulted, and the tests assert that a refused attempt writes neither a status
change nor a history row. `COMPLETED` and `CANCELLED` remain terminal.

## D6. Where the fraud-review origin is stored

The table says `FRAUD_REVIEW` returns to "the status the machine recorded as its
origin" but does not say where that is stored. Stage 1 adds
`Task.fraud_review_origin` (with a check constraint that it is set whenever the status
is `FRAUD_REVIEW`), and clears it when the task leaves review.

## D7. Acceptance in a marketplace without offers

Stage 1 has no offer window. An executor's `POST /tasks/{id}/accept/` therefore walks
the legal path `PUBLISHED -> RECEIVING_OFFERS -> OFFER_SELECTED -> ACCEPTED` inside one
locked transaction, writing a history row per step (the two intermediate steps are
recorded with actor `SYSTEM`), creates an accepted `TaskOffer`, and links it as
`Task.accepted_offer`. When offers ship, the executor step will target an offer and the
intermediate steps disappear.

## D8. OTP provider

`apps/accounts/otp.py` defines `BaseOTPProvider`; the configured default
`DevOTPProvider` writes the code to the structured log with the phone masked. It logs a
warning when active with `DEBUG=false`. Swapping in a real SMS provider is one setting
(`OTP_PROVIDER`). Codes are stored only as PBKDF2 hashes, expire in 5 minutes, allow 5
attempts, and are single-use. A 30-second resend cooldown prevents code-spam.

## D9. Sessions

Django's database-backed sessions carry the cookie (`3lmashy_session`, HttpOnly,
SameSite=Lax, Secure when not in debug). Each login also writes an `AuthSession` row so
sessions are listable and revocable; logout revokes it. The SPA must send
`X-CSRFToken` on state-changing requests, which is the standard DRF session flow.

## D10. Append-only tables

`ledger_entry` and `audit_log` reject `UPDATE` and `DELETE` with row-level triggers.
A `TRUNCATE` guard was written and then removed: it blocks Django's test-database reset
and legitimate maintenance, while production can control `TRUNCATE` through database
privileges. Immutability against the realistic threat (an application bug, an operator
mistake, a future admin screen) is what the triggers provide.

## D11. Staff reads are audited

Section 19.2.6 says "every staff action writes an AuditLog row". Stage 1 therefore
audits staff reads too (`admin.dashboard.view`, `admin.user.list`, `admin.task.list`,
`admin.task.view`). If that proves noisy in production, the fix is to audit only
mutations and sensitive reads - a policy decision, not a code limitation.

## D12. Categories and their required fields

Each category stores a JSON field specification (`key`, Arabic and English labels,
type, required, max length, options). The server validates task payloads against it
and rejects unknown keys, so a client cannot smuggle data past the category contract.
Deposit bounds exist per category but are 0 by default, because the deposit formula and
limits are an open decision (PRD 23).

## D13. Verification gates publishing and accepting

Registration creates an `UNVERIFIED` account; OTP verification sets `VERIFIED`.
Publishing a task and accepting one both require a verified phone. Login itself does
not, so a user can always reach the verification screen.

## D14. Python version

The specification asks for Python 3.12 and the Docker image uses 3.12. The build
environment used for this milestone only had Python 3.10.12 available, so the tests were
executed there; Django 5.2 supports 3.10 through 3.13, and nothing in the code uses
version-specific syntax.
