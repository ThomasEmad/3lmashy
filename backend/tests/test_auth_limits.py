"""Limits that a header cannot lift, and a lock that does not shut the owner out."""

from __future__ import annotations

import pytest
from django.utils import timezone

from apps.accounts.models import OTPCode, User
from tests.conftest import STAFF_PASSWORD

pytestmark = pytest.mark.django_db


# --- batch 4 B: the OTP budget belongs to the number, not the header -------


def test_a_number_cannot_be_texted_codes_for_ever(api_client, settings):
    settings.OTP_RESEND_COOLDOWN_SECONDS = 0
    settings.OTP_MAX_PER_HOUR = 5

    codes = []
    for attempt in range(5):
        response = api_client.post(
            "/api/v1/auth/otp/send/",
            {"phone": "01044440001", "purpose": "LOGIN"},
            format="json",
            HTTP_X_FORWARDED_FOR=f"10.0.0.{attempt + 1}",
        )
        codes.append(response.status_code)
    assert codes == [202] * 5, codes

    blocked = api_client.post(
        "/api/v1/auth/otp/send/",
        {"phone": "01044440001", "purpose": "LOGIN"},
        format="json",
        HTTP_X_FORWARDED_FOR="10.0.0.99",
    )
    assert blocked.status_code == 429
    assert OTPCode.objects.filter(phone="+201044440001").count() == 5


def test_the_audit_address_is_the_one_the_proxy_recorded(customer):
    from apps.accounts.views import _client_ip
    from rest_framework.test import APIRequestFactory

    request = APIRequestFactory().post(
        "/api/v1/auth/login/", HTTP_X_FORWARDED_FOR="6.6.6.6, 41.33.12.9", REMOTE_ADDR="10.0.0.1"
    )
    assert _client_ip(request) == "41.33.12.9"


# --- batch 4 C: a lock that a stranger cannot throw on a customer ----------


def test_a_wrong_password_counts_against_the_address_as_well_as_the_account(customer, settings):
    from apps.accounts.services import authenticate_user
    from core.exceptions import InvalidCredentials, TooManyAttempts

    settings.LOGIN_MAX_ATTEMPTS = 10
    settings.LOGIN_IP_MAX_ATTEMPTS = 3
    ip = "41.33.12.9"

    for _ in range(3):
        with pytest.raises(InvalidCredentials):
            authenticate_user(phone=customer.phone, password="wrong-one", client_ip=ip)

    #: The address is out of budget, so the fourth try is refused before the
    #: password is even looked at...
    with pytest.raises(TooManyAttempts):
        authenticate_user(phone=customer.phone, password="wrong-one", client_ip=ip)

    #: ...while the account itself was never locked: the owner signing in from
    #: his own address still gets through. That is the difference between
    #: slowing an attacker and shutting a customer out of his own account.
    customer.refresh_from_db()
    assert customer.failed_login_locked_until is None
    from apps.accounts.models import LoginAttempt

    assert LoginAttempt.objects.filter(ip_address=ip).count() == 3
