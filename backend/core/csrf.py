"""CSRF for the requests that happen before anyone is signed in.

Django's CSRF middleware and DRF's session authentication both check the token
only when there is a session to protect. Sign-in, registration, the OTP steps and
the reset form are exactly the requests that arrive without one, so they were the
one door left without the check: another site could post its own phone and
password, the visitor's browser would hold a session as the attacker, and
everything typed afterwards - the task with the home address, the notes for the
door - would land in the attacker's account.
"""

from __future__ import annotations

from django.middleware.csrf import CsrfViewMiddleware


def enforce_csrf(request) -> None:
    """Raise 403 unless this request carries a valid CSRF token.

    The test client marks its requests to skip the check unless it was built with
    ``enforce_csrf_checks=True``, which is how the regression test proves the
    difference without breaking every other test.
    """
    from rest_framework.exceptions import PermissionDenied

    check = CsrfViewMiddleware(lambda _request: None)
    check.process_request(request)
    reason = check.process_view(request, None, (), {})
    if reason is not None:
        raise PermissionDenied(f"CSRF failed: {reason.content.decode() if hasattr(reason, 'content') else reason}")


class CsrfProtected:
    """Mixin for a view that answers people who have no session yet."""

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        if request.method not in {"GET", "HEAD", "OPTIONS", "TRACE"}:
            enforce_csrf(request)
