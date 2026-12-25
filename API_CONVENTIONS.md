# API conventions

- Base path: `/api/v1/`. JSON only.
- Authentication: session cookie. Send `X-CSRFToken` on POST from a browser.
- Errors: `{"error": {"code", "message", "details"}}`. Codes are stable:
  `validation_error`, `invalid_transition`, `order_value_exceeded`,
  `phone_not_verified`, `phone_already_registered`, `otp_invalid`,
  `otp_resend_too_soon`, `invalid_credentials`, `forbidden_role`,
  `permission_denied`, `not_found`, `conflict`.
- Status codes: 400 validation, 401 credentials, 403 role/ownership, 404 missing,
  409 illegal state change or conflict, 422 business rule (limit exceeded, unverified
  phone), 429 throttled.
- Pagination: `?page=&page_size=` (default 20, max 100); responses carry
  `count`, `next`, `previous`, `results`.
- Money: every amount is returned twice — `*_piasters` as an integer and `*_egp` as a
  decimal string (`"125.50"`). Requests send EGP decimal strings (`budget_egp`).
  Floats are rejected.
- Dates: ISO 8601 with timezone (`Africa/Cairo` is the project timezone).
- Localisation: category and status labels are provided in Arabic and English; the API
  never returns rendered UI copy.
