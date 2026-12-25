"""Time-based one-time passwords (RFC 6238), the standard authenticator format.

Implemented here on the standard library rather than pulled in as a dependency:
the algorithm is thirty lines, and the tests check it against the RFC's own
published vectors and against an independent implementation, so the code is not
grading its own homework.

Parameters are the ones every authenticator app assumes: HMAC-SHA1, six digits,
a thirty-second step, and one step of drift either side of now.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import os
import secrets
import struct
import time
from urllib.parse import quote

DIGITS = 6
STEP_SECONDS = 30
DRIFT_STEPS = 1
SECRET_BYTES = 20
RECOVERY_CODE_COUNT = 10
ISSUER = "عالماشي 3LMashy"


def generate_secret() -> str:
    """A fresh base32 secret, the encoding authenticator apps expect."""
    return base64.b32encode(os.urandom(SECRET_BYTES)).decode("ascii").rstrip("=")


def _key(secret: str) -> bytes:
    padded = secret.strip().replace(" ", "").upper()
    padded += "=" * (-len(padded) % 8)
    return base64.b32decode(padded, casefold=True)


def hotp(secret: str, counter: int, digits: int = DIGITS) -> str:
    """RFC 4226 HOTP: the counter-based primitive TOTP wraps."""
    digest = hmac.new(_key(secret), struct.pack(">Q", counter), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    truncated = struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(truncated % (10**digits)).zfill(digits)


def step_at(moment: float | None = None) -> int:
    return int((time.time() if moment is None else moment) // STEP_SECONDS)


def code_at(secret: str, moment: float | None = None, digits: int = DIGITS) -> str:
    return hotp(secret, step_at(moment), digits)


def verify(secret: str, code: str, *, last_used_step: int = 0, moment: float | None = None) -> int | None:
    """Return the step a code belongs to, or None.

    Accepts the current step and one either side. A step at or below
    ``last_used_step`` is refused, which is what stops a code being replayed
    inside its thirty-second life.
    """
    cleaned = "".join(ch for ch in (code or "") if ch.isdigit())
    if len(cleaned) != DIGITS:
        return None
    current = step_at(moment)
    for offset in range(-DRIFT_STEPS, DRIFT_STEPS + 1):
        candidate = current + offset
        if candidate <= last_used_step:
            continue
        if hmac.compare_digest(hotp(secret, candidate), cleaned):
            return candidate
    return None


def provisioning_uri(secret: str, account: str, issuer: str = ISSUER) -> str:
    """The otpauth:// URI an authenticator app reads from a QR code."""
    label = quote(f"{issuer}:{account}", safe="")
    return (
        f"otpauth://totp/{label}"
        f"?secret={secret}&issuer={quote(issuer, safe='')}"
        f"&algorithm=SHA1&digits={DIGITS}&period={STEP_SECONDS}"
    )


def generate_recovery_codes(count: int = RECOVERY_CODE_COUNT) -> list[str]:
    alphabet = "abcdefghjkmnpqrstuvwxyz23456789"
    codes = []
    for _ in range(count):
        raw = "".join(secrets.choice(alphabet) for _ in range(10))
        codes.append(f"{raw[:5]}-{raw[5:]}")
    return codes


def normalize_recovery_code(code: str) -> str:
    return "".join(ch for ch in (code or "").lower() if ch.isalnum())


def hash_recovery_code(code: str) -> str:
    return hashlib.sha256(normalize_recovery_code(code).encode()).hexdigest()
