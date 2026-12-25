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
