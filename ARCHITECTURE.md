# Architecture

## Shape

A modular monolith. One Django project, one deployable, clear app boundaries:

```
backend/
  config/          settings, URL routing, WSGI/ASGI, environment parsing
  core/            shared domain primitives: statuses, state machine, money,
                   exceptions, error envelope, permissions, logging, health
  apps/
    accounts/      User, AuthSession, OTPCode, OTP providers, auth services
    catalog/       Category, field-spec validation, public browsing, activation
    marketplace/   Task, TaskOffer, TaskStateHistory, TaskEvidence,
                   state_service (the only writer of status), task services
    ledger/        LedgerEntry (append-only, database-enforced)
    trips/         Trip (planned journeys; matching comes later)
    trust/         Dispute, RiskSignal (workflows come later)
    notifications/ Notification (delivery workers come later)
    audit/         AuditLog (append-only), staff intervention, admin API
  tests/           pytest suite, one module per acceptance area
```

Dependency direction: `core` knows no app. Apps may depend on `core` and on other
apps' models through explicit imports; views depend on services, services depend on
models, models depend on nothing but `core` enums.

## Request flow

```
HTTP -> DRF view (auth + role permission)
     -> serializer (shape only)
     -> service (business rules, transactions, role guards again)
     -> state_service.apply_transition (lock, machine check, history row)
     -> model / database constraints
```

Three layers enforce the same rules on purpose:

1. **API layer** — DRF permission classes reject the wrong role early.
2. **Service layer** — `require_role`, verification checks and money rules, so a
   management command or a future internal caller cannot bypass the API.
3. **Database** — check constraints, foreign keys, unique constraints and triggers,
   so a bug in application code cannot store an invalid financial record.

## The state machine

`core/state_machine.py` holds the transition table as data. `allowed_targets()`
is the single source of truth, including the two special rules:

- `FRAUD_REVIEW` is reachable from every status except `COMPLETED` and `CANCELLED`.
- `FRAUD_REVIEW` leaves only to the status recorded in `Task.fraud_review_origin`.

`apps/marketplace/state_service.py` is the only writer of `Task.status`. It:

1. opens a transaction and locks the task row (`SELECT ... FOR UPDATE`),
2. asks the machine whether the move is legal (raising `invalid_transition` otherwise),
3. applies the role/ownership policy,
4. saves the new status,
5. writes one `TaskStateHistory` row with actor, role, reason and metadata.

Because the row is locked, two simultaneous requests cannot both act on the same
status. That is what makes the concurrency guarantee real rather than nominal.

## Money

Integers of piasters everywhere. `core/money.py` refuses floats and sub-piaster
precision. The database stores `budget_piasters`, `approved_purchase_amount_piasters`,
`commission_piasters`, `service_fee_piasters` and `order_value_piasters`, with a check
constraint that `order_value = budget + approved purchase + commission + fee` and a
second one that `order_value <= 100000` (EGP 1,000). The application computes the same
number in `create_task`, so a user gets a readable error and the database gets the last word.

## Auditability

- `TaskStateHistory`: every status change, in the same transaction as the change.
- `AuditLog`: every staff action — including reads — with actor, action, entity,
  before/after snapshots, reason, IP and request id.
- `LedgerEntry`: append-only; PostgreSQL triggers reject `UPDATE` and `DELETE`.

## Configuration

Everything environment-driven (`config/env.py`, `config/database.py`). No secret is in
the repository; `.env` is git-ignored and `.env.example` documents every key.

## Deferred by design

Celery/Redis, caching layers, PostGIS, Prometheus/Grafana/OTel, file uploads, payment
provider integration and the frontend. The schema and module boundaries leave room for
each without a rewrite.
