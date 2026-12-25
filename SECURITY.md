# Security

## Controls in place

- **Passwords**: Django's PBKDF2 hasher plus the four standard validators (min 8 chars,
  no common passwords, no numeric-only, not similar to the phone or name).
- **OTP**: 6 digits from `secrets`, stored only as a hash, 5-minute expiry, 5 attempts,
  single use, 30-second resend cooldown, and per-IP throttling on send/verify.
- **Sessions**: database-backed, HttpOnly, SameSite=Lax, Secure when not in debug,
  14-day lifetime, revocable; every login writes an `AuthSession` row.
- **CSRF**: Django's middleware plus DRF session authentication. The SPA must send
  `X-CSRFToken`.
- **Authorization**: role guards at the API layer and again in the service layer;
  object-level checks on every task read (owner, assigned executor, staff).
- **Mass assignment**: serializers are explicit field lists; `role` is limited to
  customer/executor on public registration; money is never taken from the client as a
  computed total.
- **Input validation**: category payloads validated against the category's field spec;
  unknown keys rejected; money parsed as decimal strings only.
- **Financial integrity**: integer piasters, database check constraints, append-only
  ledger, order-value ceiling enforced twice.
- **Audit**: append-only `AuditLog` with before/after snapshots and request ids.
- **Headers**: `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`,
  `X-Frame-Options: DENY`; HSTS and SSL redirect are environment switches.
- **Secrets**: environment only; `.env` git-ignored; `.env.example` has no real values.
- **Logging**: structured JSON; passwords, OTP codes for production providers and
  identity data are never logged. The development OTP provider logs the code by design
  and is only for local use.

## Deployment checklist before the first real user

1. `DJANGO_DEBUG=false`, a strong `DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS` set,
   `DJANGO_SECURE_SSL_REDIRECT=true`, `DJANGO_SECURE_HSTS_SECONDS=31536000`.
2. Replace `OTP_PROVIDER` with a real SMS provider; confirm the development provider is
   not active (it logs a warning, and `readiness` shows the database check).
3. Use the direct (non-pooled) Neon connection for migrations; keep the pooled one for
   the app.
4. Move throttling to a shared cache (Upstash Redis) once more than one instance runs.
5. Rotate the seeded staff password; enable MFA for staff accounts when the MFA stage lands.
6. Add dependency scanning (pip-audit) and Dependabot to CI.
