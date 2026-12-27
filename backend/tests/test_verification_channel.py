"""No channel, no claim: the API must not say a code was sent when it was not."""

from __future__ import annotations

import pytest

from apps.accounts.otp import DevOTPProvider, delivery_channel
from core.exceptions import VerificationChannelUnavailable


def test_dev_provider_delivers_while_debugging(settings):
    settings.DEBUG = True
    DevOTPProvider().send(phone="+201000000000", code="123456", purpose="REGISTRATION")
    assert delivery_channel() == "dev-log"


def test_dev_provider_refuses_outside_debug(settings):
    settings.DEBUG = False
    with pytest.raises(VerificationChannelUnavailable):
        DevOTPProvider().send(phone="+201000000000", code="123456", purpose="REGISTRATION")
    assert delivery_channel() == "unavailable"


@pytest.mark.django_db
def test_the_api_says_the_channel_is_unavailable(api_client, settings):
    settings.DEBUG = False
    response = api_client.post(
        "/api/v1/auth/otp/send/", {"phone": "01000000077", "purpose": "REGISTRATION"}, format="json"
    )
    assert response.status_code == 503
    error = response.data["error"]
    assert error["code"] == "verification_channel_unavailable"
    assert error["details"]["channel"] == "sms"


@pytest.mark.django_db
def test_the_api_reports_the_real_channel_while_debugging(api_client, settings):
    settings.DEBUG = True
    response = api_client.post(
        "/api/v1/auth/otp/send/", {"phone": "01000000078", "purpose": "REGISTRATION"}, format="json"
    )
    assert response.status_code == 202
    assert response.data["delivery"] == "dev-log"


@pytest.mark.django_db
def test_smtp_provider_sends_the_code_through_the_mail_backend(settings, mailoutbox):
    from apps.accounts.otp import SmtpEmailProvider

    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
    settings.EMAIL_HOST_PASSWORD = "app-password-for-tests"
    settings.DEFAULT_FROM_EMAIL = "3lmashy@example.com"

    SmtpEmailProvider().send(email="someone@example.com", code="654321", purpose="REGISTRATION")

    assert len(mailoutbox) == 1
    message = mailoutbox[0]
    assert message.to == ["someone@example.com"]
    assert "654321" in message.body


@pytest.mark.django_db
def test_smtp_provider_refuses_without_a_password(settings):
    from apps.accounts.otp import SmtpEmailProvider

    settings.EMAIL_HOST_PASSWORD = ""
    with pytest.raises(VerificationChannelUnavailable):
        SmtpEmailProvider().send(email="someone@example.com", code="654321", purpose="REGISTRATION")


@pytest.mark.django_db
def test_email_code_verifies_an_account(api_client, settings, mailoutbox):
    from django.core.mail import EmailMessage

    settings.DEBUG = False
    settings.EMAIL_OTP_PROVIDER = "apps.accounts.otp.SmtpEmailProvider"
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
    settings.EMAIL_HOST_PASSWORD = "app-password-for-tests"
    settings.DEFAULT_FROM_EMAIL = "3lmashy@example.com"

    created = api_client.post(
        "/api/v1/auth/register/",
        {
            "phone": "01000000123",
            "email": "someone@example.com",
            "name": "منة الله",
            "password": "StrongPass!2026",
            "role": "CUSTOMER",
        },
        format="json",
    )
    assert created.status_code == 201, created.data
    assert len(mailoutbox) == 1
    code = next(
        word for word in mailoutbox[0].body.split() if word.isdigit() and len(word) == 6
    )

    verified = api_client.post(
        "/api/v1/auth/otp/verify/",
        {"email": "someone@example.com", "purpose": "REGISTRATION", "code": code},
        format="json",
    )
    assert verified.status_code == 200, verified.data
    assert verified.data["user"]["verification_status"] == "VERIFIED"

    from apps.accounts.models import User

    user = User.objects.get(email="someone@example.com")
    assert user.email_verified_at is not None
    assert user.phone_verified_at is None


@pytest.mark.django_db
def test_a_second_account_cannot_take_the_same_email(api_client, settings, mailoutbox):
    settings.DEBUG = True
    settings.EMAIL_OTP_PROVIDER = "apps.accounts.otp.SmtpEmailProvider"
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
    settings.EMAIL_HOST_PASSWORD = "app-password-for-tests"
    first = api_client.post(
        "/api/v1/auth/register/",
        {"phone": "01000000124", "email": "same@example.com", "name": "أحمد", "password": "StrongPass!2026"},
        format="json",
    )
    assert first.status_code == 201
    second = api_client.post(
        "/api/v1/auth/register/",
        {"phone": "01000000125", "email": "same@example.com", "name": "سارة", "password": "StrongPass!2026"},
        format="json",
    )
    assert second.status_code == 422
    assert second.data["error"]["code"] == "email_already_registered"


@pytest.mark.django_db
def test_smtp_provider_turns_a_blocked_host_into_the_honest_answer(settings, monkeypatch):
    """Render blocks outbound SMTP; that must be a 503, never a 500."""
    from apps.accounts.otp import SmtpEmailProvider

    settings.EMAIL_HOST_PASSWORD = "app-password-for-tests"

    def explode(*args, **kwargs):
        raise OSError("Network is unreachable")

    monkeypatch.setattr("django.core.mail.send_mail", explode)

    with pytest.raises(VerificationChannelUnavailable) as caught:
        SmtpEmailProvider().send(email="someone@example.com", code="654321", purpose="REGISTRATION")
    assert caught.value.details["reason"] == "OSError"


@pytest.mark.django_db
def test_the_relay_provider_posts_the_code_to_our_own_route(settings, monkeypatch):
    from apps.accounts.otp import VercelRelayEmailProvider

    settings.MAIL_RELAY_SECRET = "relay-secret"
    settings.FRONTEND_URL = "https://3lmashy.vercel.app"
    captured = {}

    class FakeResponse:
        status = 200

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

    def fake_urlopen(request, timeout=0):
        captured["url"] = request.full_url
        captured["auth"] = request.headers.get("Authorization")
        captured["body"] = request.data.decode()
        return FakeResponse()

    monkeypatch.setattr("urllib.request.urlopen", fake_urlopen)
    VercelRelayEmailProvider().send(email="someone@example.com", code="112233", purpose="REGISTRATION")

    assert captured["url"] == "https://3lmashy.vercel.app/api/mail/send"
    assert captured["auth"] == "Bearer relay-secret"
    assert "112233" in captured["body"]


@pytest.mark.django_db
def test_the_relay_provider_refuses_without_a_secret(settings):
    from apps.accounts.otp import VercelRelayEmailProvider

    settings.MAIL_RELAY_SECRET = ""
    with pytest.raises(VerificationChannelUnavailable):
        VercelRelayEmailProvider().send(email="someone@example.com", code="1", purpose="REGISTRATION")


@pytest.mark.django_db
def test_a_phone_signup_gets_an_account_with_no_sms_channel(api_client, settings):
    """The launch blocker: no SMS provider meant nobody could sign up by phone.

    Sending the code sat inside the signup transaction, so the 503 rolled the
    whole account back - a new person could not exist at all. The account is
    made first, the number is stored and stays unproved, and the answer says no
    code went out instead of pretending.
    """
    from apps.accounts.models import User

    settings.DEBUG = False

    response = api_client.post(
        "/api/v1/auth/register/",
        {"phone": "01000000091", "password": "MashyTest!2026", "name": "منة"},
        format="json",
    )
    assert response.status_code == 201, response.data
    assert response.data["otp"]["sent"] is False
    assert response.data["phone_verified"] is False

    user = User.objects.get(phone="+201000000091")
    assert user.phone_verified_at is None
    assert user.verification_status == "UNVERIFIED"

    # And the account works: the password signs him in.
    login = api_client.post(
        "/api/v1/auth/login/", {"phone": "01000000091", "password": "MashyTest!2026"}, format="json"
    )
    assert login.status_code == 200


@pytest.mark.django_db
def test_an_email_signup_still_sends_its_code(api_client, settings, monkeypatch):
    settings.DEBUG = False
    #: The relay itself is stubbed: what is being tested is that the signup does
    #: try the channel that exists, and says so, rather than the relay's HTTP.
    monkeypatch.setattr(
        "apps.accounts.otp.VercelRelayEmailProvider.send", lambda self, **kwargs: None
    )
    #: The email relay is the one channel that works today, so it is configured
    #: here: the point is that an email signup still sends, and the phone-only
    #: signup above is the one that cannot.
    settings.MAIL_RELAY_SECRET = "relay-secret"
    settings.FRONTEND_URL = "https://3lmashy.vercel.app"

    response = api_client.post(
        "/api/v1/auth/register/",
        {
            "phone": "01000000092",
            "password": "MashyTest!2026",
            "name": "منة",
            "email": "mona@example.com",
        },
        format="json",
    )
    assert response.status_code == 201, response.data
    assert response.data["otp"]["sent"] is True
    assert response.data["otp"]["delivery"] != "unavailable"
