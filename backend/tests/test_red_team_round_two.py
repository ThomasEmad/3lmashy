"""Round two, batch one: the counters that were not counting and the doors left open.

Each test here is one of the findings, named after it, and each one fails
against the code as it was before this batch.
"""

from __future__ import annotations

import pytest
from django.utils import timezone

from apps.accounts import totp
from apps.accounts.models import OTPCode, TOTPDevice, TotpChallenge
from apps.marketplace.services import create_task, publish_task
from tests.conftest import STAFF_PASSWORD

pytestmark = pytest.mark.django_db


# --- 1. the OTP attempt counter that never moved ---------------------------


def _register(client, phone: str):
    return client.post(
        "/api/v1/auth/register/",
        {"phone": phone, "password": "MashyTest!2026", "name": "تجربة"},
        format="json",
    )


def test_wrong_otp_codes_are_counted_and_the_budget_runs_out(api_client, otp_log):
    _register(api_client, "01022220001")

    seen = []
    for _ in range(5):
        response = api_client.post(
            "/api/v1/auth/otp/verify/",
            {"phone": "01022220001", "purpose": "REGISTRATION", "code": "000000"},
            format="json",
        )
        assert response.status_code == 400
        seen.append(response.data["error"]["details"]["attempts_remaining"])

    # The counter used to answer 4 every single time; it has to walk down.
    assert seen == [4, 3, 2, 1, 0]

    otp = OTPCode.objects.filter(phone="+201022220001").first()
    assert otp.attempts == otp.max_attempts

    after = api_client.post(
        "/api/v1/auth/otp/verify/",
        {"phone": "01022220001", "purpose": "REGISTRATION", "code": "000000"},
        format="json",
    )
    assert after.status_code == 400
    assert "Too many" in after.data["error"]["message"]


def test_the_right_code_still_works_after_a_few_misses(api_client, otp_log):
    _register(api_client, "01022220002")
    for _ in range(2):
        api_client.post(
            "/api/v1/auth/otp/verify/",
            {"phone": "01022220002", "purpose": "REGISTRATION", "code": "000000"},
            format="json",
        )
    code = otp_log.code_for("01022220002", "REGISTRATION")
    response = api_client.post(
        "/api/v1/auth/otp/verify/",
        {"phone": "01022220002", "purpose": "REGISTRATION", "code": code},
        format="json",
    )
    assert response.status_code == 200, response.data


# --- 2. the TOTP challenge that could be spent twice -----------------------


def _code_for(device: TOTPDevice) -> str:
    return totp.code_at(device.secret, timezone.now().timestamp())


def _enrol(user):
    secret = totp.generate_secret()
    device = TOTPDevice.objects.filter(user=user).first() or TOTPDevice(user=user)
    device.set_secret(secret)
    device.confirmed_at = timezone.now()
    device.last_used_step = 0
    device.recovery_codes = []
    device.save()
    return device


def _challenge(client, phone, password):
    first = client.post("/api/v1/auth/login/", {"phone": phone, "password": password}, format="json")
    assert first.status_code == 200, first.data
    assert first.data["totp_required"] is True
    return first.data["challenge"]


def test_one_challenge_cannot_sign_in_twice(api_client, staff):
    device = _enrol(staff)
    challenge = _challenge(api_client, staff.phone, STAFF_PASSWORD)

    first = api_client.post(
        "/api/v1/auth/totp/verify/",
        {"challenge": challenge, "code": _code_for(device)},
        format="json",
    )
    assert first.status_code == 200, first.data

    api_client.logout()
    device.refresh_from_db()
    device.last_used_step = 0
    device.save(update_fields=["last_used_step"])

    second = api_client.post(
        "/api/v1/auth/totp/verify/",
        {"challenge": challenge, "code": _code_for(device)},
        format="json",
    )
    assert second.status_code in {401, 403}
    assert second.data["error"]["code"] == "totp_challenge_used"


def test_wrong_second_factor_codes_run_out(api_client, staff):
    _enrol(staff)
    challenge = _challenge(api_client, staff.phone, STAFF_PASSWORD)

    remaining = []
    for _ in range(4):
        response = api_client.post(
            "/api/v1/auth/totp/verify/",
            {"challenge": challenge, "code": "000000"},
            format="json",
        )
        assert response.status_code == 400
        remaining.append(response.data["error"]["details"]["attempts_remaining"])
    # The budget walks down instead of answering the same number for ever.
    assert remaining == [4, 3, 2, 1]

    spent = api_client.post(
        "/api/v1/auth/totp/verify/",
        {"challenge": challenge, "code": "000000"},
        format="json",
    )
    assert spent.status_code == 429

    after = api_client.post(
        "/api/v1/auth/totp/verify/",
        {"challenge": challenge, "code": "000000"},
        format="json",
    )
    assert after.status_code == 429

    row = TotpChallenge.objects.filter(user=staff).first()
    assert row.attempts == row.max_attempts


# --- 3. the door instructions that travelled with the masked address -------


def _published_with_notes(customer, seeded, notes="الدور الرابع، شقة ٧، جرس ٣"):
    task = create_task(
        customer=customer,
        category_id=seeded["delivery"].pk,
        title="شنطة من الدقي",
        pickup_address="٥ شارع التحرير، الدقي",
        destination_address="المهندسين",
        budget_egp="50.00",
        weight_kg=3,
        category_data={"item_description": "شنطة", "is_fragile": False},
        delivery_notes=notes,
    )
    return publish_task(task_id=task.pk, customer=customer)


def test_a_browsing_executor_gets_the_masked_address_and_no_door_instructions(
    customer, executor, seeded, executor_client
):
    task = _published_with_notes(customer, seeded)

    response = executor_client.get(f"/api/v1/tasks/{task.pk}/")
    assert response.status_code == 200
    assert response.data["delivery_notes"] == ""
    # The area is still what a browsing executor needs to decide.
    assert response.data["location_is_approximate"] is True


def test_the_customer_and_staff_still_read_their_own_instructions(
    customer, staff_client, customer_client, seeded
):
    task = _published_with_notes(customer, seeded)
    assert customer_client.get(f"/api/v1/tasks/{task.pk}/").data["delivery_notes"].startswith(
        "الدور الرابع"
    )
    assert staff_client.get(f"/api/v1/tasks/{task.pk}/").data["delivery_notes"].startswith(
        "الدور الرابع"
    )


# --- 4. accept() answering questions about a task the caller cannot read ---


def test_accept_says_nothing_about_a_task_the_executor_cannot_read(
    customer, executor_client, seeded
):
    draft = create_task(
        customer=customer,
        category_id=seeded["delivery"].pk,
        title="مسودة",
        pickup_address="الدقي",
        destination_address="المهندسين",
        budget_egp="50.00",
        weight_kg=1,
        category_data={"item_description": "حاجة", "is_fragile": False},
    )
    response = executor_client.post(f"/api/v1/tasks/{draft.pk}/accept/", {}, format="json")
    assert response.status_code == 403
    assert response.data["error"]["code"] == "forbidden_role"
    #: No status, no list of legal moves: the error used to be a map of the
    #: state machine for anybody who guessed an id.
    assert "allowed" not in response.data["error"].get("details", {})
