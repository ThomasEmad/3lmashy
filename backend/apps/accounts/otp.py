"""OTP delivery providers.

Callers depend on the ``BaseOTPProvider`` interface only, so swapping the
development provider for a real SMS provider is a settings change.
"""

from __future__ import annotations

import logging
from abc import ABC, abstractmethod

from django.conf import settings
from django.utils.module_loading import import_string

from apps.accounts.phones import mask_phone

logger = logging.getLogger("apps.accounts.otp")


class BaseOTPProvider(ABC):
    """Delivers a one-time code to a phone number."""

    name = "base"

    @abstractmethod
    def send(self, *, phone: str, code: str, purpose: str) -> None:
        """Deliver *code* to *phone*. Raise on delivery failure."""


#: Development-only store of the most recent code per phone, so the local UI can
#: show it. Never populated in production and never read outside DEBUG.
DEV_LAST_CODES: dict[str, str] = {}


class DevOTPProvider(BaseOTPProvider):
    """Development provider: writes the code to the server log, costs nothing.

    Outside DEBUG this refuses instead of pretending. A log line is not a
    delivered code, and telling someone "we sent you a code" when nothing
    reached them is worse than saying the channel is not configured.
    """

    name = "dev-log"

    def send(self, *, phone: str, code: str, purpose: str) -> None:
        if not settings.DEBUG:
            from core.exceptions import VerificationChannelUnavailable

            logger.error(
                "development OTP provider asked to deliver with DEBUG off",
                extra={"event": "otp.dev_provider_refused", "purpose": purpose},
            )
            raise VerificationChannelUnavailable(
                "No verification channel is configured for this deployment.",
                details={"channel": "sms", "provider": self.name},
            )
        DEV_LAST_CODES[phone] = code
        logger.info(
            "development OTP delivery",
            extra={
                "event": "otp.dev_delivery",
                "phone": mask_phone(phone),
                "purpose": purpose,
                "code": code,
            },
        )


class RecordingOTPProvider(BaseOTPProvider):
    """Test provider that keeps the last code per phone in memory."""

    name = "recording"

    sent: list[dict] = []

    def send(self, *, phone: str, code: str, purpose: str) -> None:
        RecordingOTPProvider.sent.append({"phone": phone, "code": code, "purpose": purpose})

    @classmethod
    def last_code(cls, phone: str, purpose: str) -> str | None:
        for item in reversed(cls.sent):
            if item["phone"] == phone and item["purpose"] == purpose:
                return item["code"]
        return None

    @classmethod
    def reset(cls) -> None:
        cls.sent = []


def get_otp_provider() -> BaseOTPProvider:
    """Return the configured provider instance."""
    provider_class = import_string(settings.OTP_PROVIDER)
    return provider_class()


class BaseEmailProvider(ABC):
    """Delivers a one-time code to an email address."""

    name = "base-email"

    @abstractmethod
    def send(self, *, email: str, code: str, purpose: str) -> None:
        """Deliver *code* to *email*. Raise on delivery failure."""


class SmtpEmailProvider(BaseEmailProvider):
    """Gmail (or any SMTP host) over the standard library mail backend.

    Configuration only: ``EMAIL_HOST``, ``EMAIL_HOST_USER``,
    ``EMAIL_HOST_PASSWORD`` and ``DEFAULT_FROM_EMAIL``. With no password set the
    provider refuses rather than pretending, so the API can say the channel is
    not configured instead of claiming a code was sent.
    """

    name = "smtp-email"

    def send(self, *, email: str, code: str, purpose: str) -> None:
        from django.conf import settings as django_settings
        from django.core.mail import send_mail

        from core.exceptions import VerificationChannelUnavailable

        if not getattr(django_settings, "EMAIL_HOST_PASSWORD", ""):
            raise VerificationChannelUnavailable(
                "The email channel is not configured for this deployment.",
                details={"channel": "email", "provider": self.name},
            )

        subject = "كود التحقق بتاع عالماشي"
        body = (
            f"كود التحقق بتاعك في عالماشي: {code}\n\n"
            "الكود صالح لخمس دقايق وبيشتغل مرة واحدة.\n"
            "لو مطلبتش الكود ده، متعملهوش حاجة."
        )
        try:
            send_mail(
                subject,
                body,
                django_settings.DEFAULT_FROM_EMAIL,
                [email],
                fail_silently=False,
            )
        except Exception as exc:  # noqa: BLE001 - every failure is a delivery failure
            # A blocked or unreachable SMTP host must not surface as a 500: the
            # person gets the same honest answer as an unconfigured channel, and
            # the reason is logged for whoever runs the deployment.
            logger.error(
                "email OTP delivery failed",
                extra={"event": "otp.email_failed", "reason": type(exc).__name__},
            )
            raise VerificationChannelUnavailable(
                "The email channel could not deliver the code.",
                details={"channel": "email", "provider": self.name, "reason": type(exc).__name__},
            ) from exc
        logger.info(
            "email OTP delivered",
            extra={"event": "otp.email_delivery", "purpose": purpose, "to_domain": email.split("@")[-1]},
        )


class VercelRelayEmailProvider(BaseEmailProvider):
    """Sends mail through this project's own Vercel route, over HTTPS.

    The API host cannot open an outbound SMTP connection; the frontend host can.
    So the code is posted to ``/api/mail/send`` with a shared secret, and the
    SMTP credentials live only in that deployment's environment.
    """

    name = "vercel-relay"

    def send(self, *, email: str, code: str, purpose: str) -> None:
        import json
        import urllib.error
        import urllib.request

        from django.conf import settings as django_settings

        from core.exceptions import VerificationChannelUnavailable

        secret = getattr(django_settings, "MAIL_RELAY_SECRET", "")
        base = (getattr(django_settings, "FRONTEND_URL", "") or "").rstrip("/")
        if not secret or not base:
            raise VerificationChannelUnavailable(
                "The email channel is not configured for this deployment.",
                details={"channel": "email", "provider": self.name},
            )

        subject = "كود التحقق بتاع عالماشي"
        body = (
            f"كود التحقق بتاعك في عالماشي: {code}\n\n"
            "الكود صالح لخمس دقايق وبيشتغل مرة واحدة.\n"
            "لو مطلبتش الكود ده، متعملهوش حاجة."
        )
        payload = json.dumps({"to": email, "subject": subject, "text": body}).encode()
        request = urllib.request.Request(
            f"{base}/api/mail/send",
            data=payload,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {secret}",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=20) as response:  # noqa: S310 - own host
                if response.status >= 300:
                    raise VerificationChannelUnavailable(
                        "The email channel could not deliver the code.",
                        details={"channel": "email", "provider": self.name},
                    )
        except VerificationChannelUnavailable:
            raise
        except Exception as exc:  # noqa: BLE001 - any failure is a delivery failure
            logger.error(
                "email relay failed",
                extra={"event": "otp.email_failed", "reason": type(exc).__name__},
            )
            raise VerificationChannelUnavailable(
                "The email channel could not deliver the code.",
                details={"channel": "email", "provider": self.name, "reason": type(exc).__name__},
            ) from exc


def get_email_provider() -> BaseEmailProvider:
    """The configured email provider, built from settings."""
    provider_class = import_string(settings.EMAIL_OTP_PROVIDER)
    return provider_class()


def email_delivery_channel() -> str:
    """What the configured email provider really is, for honest status."""
    try:
        provider = get_email_provider()
    except Exception:  # pragma: no cover - misconfiguration surfaces elsewhere
        return "unavailable"
    if provider.name == "vercel-relay":
        configured = bool(getattr(settings, "MAIL_RELAY_SECRET", "")) and bool(
            getattr(settings, "FRONTEND_URL", "")
        )
        return provider.name if configured else "unavailable"
    if not getattr(settings, "EMAIL_HOST_PASSWORD", ""):
        return "unavailable"
    return provider.name


def delivery_channel(channel: str = "sms") -> str:
    """What the configured provider actually is, for honest status reporting."""
    if channel == "email":
        return email_delivery_channel()
    from django.conf import settings as django_settings
    from django.utils.module_loading import import_string

    try:
        provider = import_string(django_settings.OTP_PROVIDER)()
    except Exception:  # pragma: no cover - misconfiguration is reported elsewhere
        return "unavailable"
    if provider.name == "dev-log" and not django_settings.DEBUG:
        return "unavailable"
    return provider.name
