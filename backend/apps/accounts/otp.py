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

    Never used in production: ``readiness`` reports the active provider so a
    misconfigured deployment is visible.
    """

    name = "dev-log"

    def send(self, *, phone: str, code: str, purpose: str) -> None:
        DEV_LAST_CODES[phone] = code
        if not settings.DEBUG:
            logger.warning(
                "development OTP provider is active while DEBUG is false",
                extra={"event": "otp.dev_provider_in_use"},
            )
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
