"""Round three, third batch: a wrong password could lock the number's owner out.

Ten misses on a known number and the right password was refused for fifteen
minutes with ``retry_after_seconds: 870``: a stranger could shut a customer out
of his own account by guessing at it. Each wrong answer now buys a longer wait,
and the right password always opens the door.
"""

from __future__ import annotations

import pytest

pytestmark = pytest.mark.django_db


# --- #3: wrong passwords buy a growing wait, never a lock ------------------


def test_the_right_password_opens_the_door_after_ten_wrong_ones(customer, settings):
    from apps.accounts.services import authenticate_user
    from core.exceptions import TooManyAttempts

    settings.LOGIN_MAX_ATTEMPTS = 10
    settings.LOGIN_DELAY_BASE_SECONDS = 30
    settings.LOGIN_DELAY_CAP_SECONDS = 900
    settings.LOGIN_IP_MAX_ATTEMPTS = 1000

    waits = []
    for _ in range(12):
        try:
            authenticate_user(phone=customer.phone, password="wrong-one", client_ip=None)
        except TooManyAttempts as exc:
            waits.append(exc.details.get("retry_after_seconds"))
        except Exception as exc:  # noqa: BLE001 - the first ten are plain 401s
            assert type(exc).__name__ == "InvalidCredentials", exc

    #: Ten ordinary misses, then a wait that doubles and stops at the cap.
    assert waits == [30, 60, 120], waits

    user = authenticate_user(phone=customer.phone, password="TestPass!2026", client_ip=None)
    assert user.pk == customer.pk
    customer.refresh_from_db()
    assert customer.failed_login_count == 0
    assert customer.failed_login_locked_until is None
