"""Egyptian mobile number normalisation.

Stored numbers are E.164 (``+201012345678``). Input is accepted in the common
local shapes so the API is forgiving without storing inconsistent values.
"""

from __future__ import annotations

import re

EGYPT_MOBILE_RE = re.compile(r"^\+201[0125]\d{8}$")


class PhoneError(ValueError):
    """Raised when a number cannot be normalised to an Egyptian mobile."""


def normalize_phone(raw: str | None) -> str:
    if raw is None:
        raise PhoneError("A phone number is required.")
    text = str(raw).strip()
    if not text:
        raise PhoneError("A phone number is required.")

    digits = re.sub(r"[^\d]", "", text)
    if text.startswith("+"):
        candidate = f"+{digits}"
    elif digits.startswith("00"):
        candidate = f"+{digits[2:]}"
    elif digits.startswith("20"):
        candidate = f"+{digits}"
    elif digits.startswith("0"):
        candidate = f"+20{digits[1:]}"
    else:
        candidate = f"+20{digits}"

    if not EGYPT_MOBILE_RE.match(candidate):
        raise PhoneError(
            "Enter a valid Egyptian mobile number, for example 01012345678 or +201012345678."
        )
    return candidate


def mask_phone(phone: str) -> str:
    """Return a log-safe representation such as ``+2010****5678``."""
    if len(phone) < 8:
        return "***"
    return f"{phone[:5]}****{phone[-4:]}"
