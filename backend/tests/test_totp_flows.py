"""Two-factor through the API: enrolment, login challenge, and staff enforcement."""

from __future__ import annotations

import pytest
from django.utils import timezone

from apps.accounts import totp
from apps.accounts.models import TOTPDevice
from tests.conftest import STAFF_PASSWORD

pytestmark = pytest.mark.django_db


def _code_for(device: TOTPDevice) -> str:
    return totp.code_at(device.secret, timezone.now().timestamp())


def _enrol(user):
    """Give the user a confirmed device, reusing the one the factory made."""
    secret = totp.generate_secret()
    device = TOTPDevice.objects.filter(user=user).first() or TOTPDevice(user=user)
    device.set_secret(secret)
    device.confirmed_at = timezone.now()
    device.last_used_step = 0
    device.recovery_codes = []
    device.save()
    return device


def _login(client, phone, password):
    return client.post("/api/v1/auth/login/", {"phone": phone, "password": password}, format="json")


def test_staff_login_asks_for_a_code_and_then_lets_them_in(api_client, staff):
    device = _enrol(staff)
    first = _login(api_client, staff.phone, STAFF_PASSWORD)
    assert first.status_code == 200
    assert first.data["totp_required"] is True
    assert "challenge" in first.data
    # No session yet: /me must refuse.
    assert api_client.get("/api/v1/auth/me/").status_code in {401, 403}

    second = api_client.post(
        "/api/v1/auth/totp/verify/",
        {"challenge": first.data["challenge"], "code": _code_for(device)},
        format="json",
    )
    assert second.status_code == 200, second.data
    assert second.data["user"]["role"] == "STAFF"
    assert api_client.get("/api/v1/auth/me/").status_code == 200


def test_a_wrong_code_does_not_open_a_session(api_client, staff):
    _enrol(staff)
    first = _login(api_client, staff.phone, STAFF_PASSWORD)
    wrong = api_client.post(
        "/api/v1/auth/totp/verify/",
        {"challenge": first.data["challenge"], "code": "000000"},
        format="json",
    )
    assert wrong.status_code == 400
    assert wrong.data["error"]["code"] == "validation_error"
    assert api_client.get("/api/v1/auth/me/").status_code in {401, 403}


def test_a_code_cannot_be_used_twice(api_client, staff):
    device = _enrol(staff)
    first = _login(api_client, staff.phone, STAFF_PASSWORD)
    code = _code_for(device)
    ok = api_client.post(
        "/api/v1/auth/totp/verify/",
        {"challenge": first.data["challenge"], "code": code},
        format="json",
    )
    assert ok.status_code == 200
    api_client.post("/api/v1/auth/logout/")

    again = _login(api_client, staff.phone, STAFF_PASSWORD)
    replay = api_client.post(
        "/api/v1/auth/totp/verify/",
        {"challenge": again.data["challenge"], "code": code},
        format="json",
    )
    assert replay.status_code == 400


def test_staff_endpoints_are_closed_until_a_device_is_confirmed(staff_client, staff):
    # Staff accounts get a device from the factory; remove it to model a staff
    # member who has not enrolled yet.
    TOTPDevice.objects.filter(user=staff).delete()
    staff.refresh_from_db()
    response = staff_client.get("/api/v1/admin/dashboard/")
    assert response.status_code == 403
    assert response.data["error"]["code"] == "totp_required"


def test_staff_endpoints_open_once_a_device_is_confirmed(staff_client, staff):
    _enrol(staff)
    assert staff_client.get("/api/v1/admin/dashboard/").status_code == 200


def test_customers_can_still_sign_in_without_a_second_factor(customer_client, customer):
    response = customer_client.get("/api/v1/auth/me/")
    assert response.status_code == 200
    assert response.data["phone"] == customer.phone


def test_enrolment_returns_a_uri_and_confirm_returns_recovery_codes(customer_client, customer):
    start = customer_client.post("/api/v1/auth/totp/enroll/", {}, format="json")
    assert start.status_code == 200
    assert start.data["otpauth_uri"].startswith("otpauth://totp/")
    secret = start.data["secret"]

    device = TOTPDevice.objects.get(user=customer)
    assert device.is_active is False
    assert secret not in device.secret_encrypted

    confirm = customer_client.post(
        "/api/v1/auth/totp/confirm/",
        {"code": totp.code_at(secret, timezone.now().timestamp())},
        format="json",
    )
    assert confirm.status_code == 200
    codes = confirm.data["recovery_codes"]
    assert len(codes) == totp.RECOVERY_CODE_COUNT

    device.refresh_from_db()
    assert device.is_active is True
    assert all(code not in device.recovery_codes for code in codes)

    status = customer_client.get("/api/v1/auth/totp/status/")
    assert status.data["enrolled"] is True
    assert status.data["required"] is False
    assert "secret" not in status.data


def test_confirmation_needs_a_live_code(customer_client, customer):
    customer_client.post("/api/v1/auth/totp/enroll/", {}, format="json")
    response = customer_client.post("/api/v1/auth/totp/confirm/", {"code": "123456"}, format="json")
    assert response.status_code == 400
    device = TOTPDevice.objects.get(user=customer)
    assert device.is_active is False


def test_staff_cannot_disable_their_second_factor(staff_client, staff):
    device = _enrol(staff)
    response = staff_client.post(
        "/api/v1/auth/totp/disable/", {"code": _code_for(device)}, format="json"
    )
    assert response.status_code == 422
    assert response.data["error"]["code"] == "totp_required_for_staff"
    assert TOTPDevice.objects.filter(user=staff).exists()
