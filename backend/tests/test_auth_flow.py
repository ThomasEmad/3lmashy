"""Acceptance criterion 1: register, verify by OTP, publish a task."""

from __future__ import annotations

import pytest

from apps.accounts.models import AuthSession, User
from apps.marketplace.models import Task, TaskStateHistory

pytestmark = pytest.mark.django_db

PHONE = "01011112222"
PASSWORD = "S3curePass!2026"


def _register(client, phone=PHONE, password=PASSWORD, name="أحمد محمود"):
    return client.post(
        "/api/v1/auth/register/",
        {"phone": phone, "password": password, "name": name},
        format="json",
    )


def test_register_sends_an_otp_through_the_development_provider(api_client, otp_log):
    response = _register(api_client)

    assert response.status_code == 201, response.data
    body = response.data
    assert body["user"]["verification_status"] == "UNVERIFIED"
    assert body["user"]["phone"] == "+201011112222"
    assert "password" not in body["user"]

    code = otp_log.code_for(PHONE, "REGISTRATION")
    assert len(code) == 6 and code.isdigit()


def test_verify_then_publish_a_task(api_client, otp_log, seeded):
    register = _register(api_client)
    assert register.status_code == 201
    code = otp_log.code_for(PHONE, "REGISTRATION")

    verify = api_client.post(
        "/api/v1/auth/otp/verify/",
        {"phone": PHONE, "purpose": "REGISTRATION", "code": code},
        format="json",
    )
    assert verify.status_code == 200, verify.data
    assert verify.data["user"]["verification_status"] == "VERIFIED"

    login = api_client.post(
        "/api/v1/auth/login/", {"phone": PHONE, "password": PASSWORD}, format="json"
    )
    assert login.status_code == 200, login.data
    assert AuthSession.objects.filter(user__phone="+201011112222").count() == 1

    delivery = seeded["delivery"]
    created = api_client.post(
        "/api/v1/tasks/",
        {
            "category": delivery.id,
            "title": "توصيل شنطة من وسط البلد",
            "description": "شنطة سفر صغيرة",
            "category_data": {"item_description": "شنطة سفر"},
            "pickup_address": "١٢ شارع الجيش، القاهرة",
            "destination_address": "٥ شارع الهرم، الجيزة",
            "budget_egp": "80.00",
            "weight_kg": "3",
        },
        format="json",
    )
    assert created.status_code == 201, created.data
    task_id = created.data["id"]
    assert created.data["status"] == "CREATED"
    assert created.data["budget_piasters"] == 8000

    published = api_client.post(f"/api/v1/tasks/{task_id}/publish/", {}, format="json")
    assert published.status_code == 200, published.data
    assert published.data["status"] == "PUBLISHED"

    history = list(
        TaskStateHistory.objects.filter(task_id=task_id).order_by("created_at", "id")
    )
    assert [(row.from_status, row.to_status) for row in history] == [
        ("", "CREATED"),
        ("CREATED", "PUBLISHED"),
    ]
    assert history[-1].actor.phone == "+201011112222"


def test_publishing_requires_a_verified_phone(api_client, seeded):
    register = _register(api_client, phone="01011113333")
    assert register.status_code == 201
    api_client.post(
        "/api/v1/auth/login/", {"phone": "01011113333", "password": PASSWORD}, format="json"
    )

    response = api_client.post(
        "/api/v1/tasks/",
        {
            "category": seeded["delivery"].id,
            "title": "طلب غير موثّق",
            "category_data": {"item_description": "حاجة"},
            "pickup_address": "شارع الجيش",
            "destination_address": "شارع الهرم",
            "budget_egp": "50.00",
            "weight_kg": "3",
        },
        format="json",
    )
    assert response.status_code == 422
    assert response.data["error"]["code"] == "phone_not_verified"
    assert Task.objects.count() == 0


def test_wrong_otp_is_rejected_and_counted(api_client, otp_log):
    _register(api_client, phone="01011114444")
    response = api_client.post(
        "/api/v1/auth/otp/verify/",
        {"phone": "01011114444", "purpose": "REGISTRATION", "code": "000000"},
        format="json",
    )
    assert response.status_code == 400
    assert response.data["error"]["code"] == "otp_invalid"
    assert User.objects.get(phone="+201011114444").verification_status == "UNVERIFIED"


def test_otp_cannot_be_reused(api_client, otp_log):
    _register(api_client, phone="01011115555")
    code = otp_log.code_for("01011115555", "REGISTRATION")
    first = api_client.post(
        "/api/v1/auth/otp/verify/",
        {"phone": "01011115555", "purpose": "REGISTRATION", "code": code},
        format="json",
    )
    assert first.status_code == 200
    second = api_client.post(
        "/api/v1/auth/otp/verify/",
        {"phone": "01011115555", "purpose": "REGISTRATION", "code": code},
        format="json",
    )
    assert second.status_code == 400
    assert "already been used" in second.data["error"]["message"]


def test_duplicate_registration_is_refused(api_client, otp_log):
    """Refused, but without telling a stranger that the number has an account.

    The owner's call: a person who tries a number that already has an account is
    told so, and sent to sign in, instead of getting an answer that looks like a
    failed login.
    """
    assert _register(api_client, phone="01011116666").status_code == 201
    duplicate = _register(api_client, phone="01011116666")
    assert duplicate.status_code == 422
    assert duplicate.data["error"]["code"] == "phone_already_registered"
    assert "حساب" in duplicate.data["error"]["message"]
    assert "ادخل" in duplicate.data["error"]["message"]


def test_login_logout_and_session_lifecycle(api_client, otp_log):
    _register(api_client, phone="01011117777")
    login = api_client.post(
        "/api/v1/auth/login/", {"phone": "01011117777", "password": PASSWORD}, format="json"
    )
    assert login.status_code == 200

    me = api_client.get("/api/v1/auth/me/")
    assert me.status_code == 200
    assert me.data["phone"] == "+201011117777"

    logout = api_client.post("/api/v1/auth/logout/")
    assert logout.status_code == 204
    assert AuthSession.objects.filter(user__phone="+201011117777", revoked_at__isnull=False).exists()

    after = api_client.get("/api/v1/auth/me/")
    assert after.status_code in {401, 403}


def test_wrong_password_is_rejected(api_client, otp_log):
    _register(api_client, phone="01011118888")
    response = api_client.post(
        "/api/v1/auth/login/", {"phone": "01011118888", "password": "WrongPass!2026"}, format="json"
    )
    assert response.status_code == 401
    assert response.data["error"]["code"] == "invalid_credentials"


def test_staff_cannot_self_register(api_client):
    response = api_client.post(
        "/api/v1/auth/register/",
        {"phone": "01011119999", "password": PASSWORD, "name": "Staff", "role": "STAFF"},
        format="json",
    )
    assert response.status_code == 400


@pytest.mark.django_db
def test_a_forgotten_password_can_be_reset_by_the_address_on_the_account(api_client, settings):
    """«نسيت كلمة السر» had no route at all: a locked-out person stayed out.

    The code goes to the address, and proving it is proving the person - so the
    new password also ends any sign-in lockout.
    """
    from django.utils import timezone

    from apps.accounts.models import User
    from tests.factories import UserFactory

    settings.MAIL_RELAY_SECRET = "relay-secret"
    settings.FRONTEND_URL = "https://3lmashy.vercel.app"
    user = UserFactory(email="mona@example.com")
    user.failed_login_count = 0
    user.failed_login_locked_until = timezone.now() + timezone.timedelta(minutes=10)
    user.save(update_fields=["failed_login_locked_until"])

    import apps.accounts.otp as otp_module

    sent = {}
    original = otp_module.VercelRelayEmailProvider.send

    def capture(self, *, phone=None, email=None, code, purpose):
        sent["code"] = code
        sent["email"] = email

    otp_module.VercelRelayEmailProvider.send = capture
    try:
        start = api_client.post(
            "/api/v1/auth/password/reset/start/", {"email": "mona@example.com"}, format="json"
        )
        assert start.status_code == 202, start.data
        assert start.data["sent"] is True
        assert sent["email"] == "mona@example.com"

        done = api_client.post(
            "/api/v1/auth/password/reset/confirm/",
            {"email": "mona@example.com", "code": sent["code"], "password": "NewPass!2026"},
            format="json",
        )
        assert done.status_code == 200, done.data
    finally:
        otp_module.VercelRelayEmailProvider.send = original

    user.refresh_from_db()
    assert user.failed_login_locked_until is None
    assert user.check_password("NewPass!2026")

    # The new password signs in, at once - the lock is gone.
    login = api_client.post(
        "/api/v1/auth/login/", {"phone": user.phone, "password": "NewPass!2026"}, format="json"
    )
    assert login.status_code == 200


@pytest.mark.django_db
def test_the_reset_form_does_not_say_who_has_an_account(api_client, settings):
    settings.MAIL_RELAY_SECRET = "relay-secret"
    settings.FRONTEND_URL = "https://3lmashy.vercel.app"

    unknown = api_client.post(
        "/api/v1/auth/password/reset/start/", {"email": "nobody@example.com"}, format="json"
    )
    assert unknown.status_code == 202
    assert set(unknown.data) == {"sent", "delivery"}
