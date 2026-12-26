"""Keep contact details out of free-text task fields.

The commercial model depends on the deal happening inside عالماشي. A customer
who writes a phone number into the task text can take the executor
off-platform and dodge the commission, and a contact detail published before
acceptance exposes both sides to strangers. So free text is checked before it
is stored, and the API answers with a stable code the Arabic interface turns
into a plain explanation.
"""

from __future__ import annotations

import re
from typing import Any, Iterable

from core.exceptions import ValidationFailed

_ARABIC_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")

# Separators people put inside a phone number: 0100 123 4567, 0100-123-4567,
# 0100.123.4567, (0100) 1234567.
#: Characters a person (or a script) can hide inside a number: zero-width
#: joiners and direction marks, and the emoji that get pasted between digits.
_INVISIBLE = re.compile("[\u200b-\u200f\u202a-\u202e\u2060\ufeff\u00ad]")
_EMOJI = re.compile("[\U0001F000-\U0001FAFF\u2600-\u27BF\u2b00-\u2bff\ufe0f\u200d]")
_SEPARATORS = re.compile(r"[\s\-_.()\[\]/\\|,،·]+")
_EG_MOBILE = re.compile(r"(?:\+?20|0020)?1[0125]\d{8}")
_DIGIT_RUN = re.compile(r"\d{8,}")
_EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[A-Za-z]{2,}")
_HANDLE = re.compile(r"(?<![\w@])@[A-Za-z0-9_.]{3,}")
_CHANNEL_WORDS = (
    "واتس",
    "واتساب",
    "وتساب",
    "whatsapp",
    "wa.me",
    "telegram",
    "تليجرام",
    "تليغرام",
    "t.me",
    "signal",
    "سيجنال",
    "viber",
    "فايبر",
    "facetime",
    "imessage",
)

MESSAGE = (
    "Remove phone numbers and contact handles from the task text. "
    "Contact and agreement happen inside عالماشي so both sides stay protected."
)

_ARABIC_HINT = {
    "phone": "رقم تليفون",
    "email": "إيميل",
    "handle": "يوزر نيم",
    "channel": "وسيلة تواصل",
}


def find_contact_detail(text: str | None) -> str | None:
    """Return what kind of contact detail the text carries, or None."""
    if not text:
        return None
    #: Normalise before matching: an invisible character between two groups of
    #: digits is still a phone number, and so is one with an emoji in the middle.
    text = _EMOJI.sub("", _INVISIBLE.sub("", text))
    lowered = text.lower()
    for word in _CHANNEL_WORDS:
        if word in lowered:
            return "channel"
    if _EMAIL.search(text):
        return "email"
    if _HANDLE.search(text):
        return "handle"
    flat = _SEPARATORS.sub("", text.translate(_ARABIC_DIGITS))
    if _EG_MOBILE.search(flat) or _DIGIT_RUN.search(flat):
        return "phone"
    return None


def assert_no_contact_details(values: Iterable[tuple[str, Any]]) -> None:
    """Raise a domain error naming the field that carries a contact detail."""
    for field, value in values:
        for text in _strings(value):
            kind = find_contact_detail(text)
            if kind is not None:
                raise ValidationFailed(
                    MESSAGE,
                    code="contact_details_blocked",
                    details={"field": field, "kind": kind, "kind_ar": _ARABIC_HINT[kind]},
                )


def _strings(value: Any) -> Iterable[str]:
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for item in value.values():
            yield from _strings(item)
    elif isinstance(value, (list, tuple)):
        for item in value:
            yield from _strings(item)
