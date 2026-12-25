"""Small symmetric encryption helper for secrets that must be readable again.

TOTP shared secrets are the one secret the server has to use in clear text on
every login, so they cannot be hashed. They are encrypted at rest instead, with
a key that comes from ``TOTP_ENCRYPTION_KEY`` when the deployment sets one and
falls back to a key derived from ``SECRET_KEY`` otherwise, so a database dump on
its own does not hand anyone a working second factor.
"""

from __future__ import annotations

import base64
import hashlib

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings


class DecryptionFailed(Exception):
    """The stored ciphertext could not be opened with the current key."""


def _fernet() -> Fernet:
    material = getattr(settings, "TOTP_ENCRYPTION_KEY", "") or settings.SECRET_KEY
    digest = hashlib.sha256(f"3lmashy:totp:{material}".encode()).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt(plaintext: str) -> str:
    return _fernet().encrypt(plaintext.encode()).decode()


def decrypt(ciphertext: str) -> str:
    try:
        return _fernet().decrypt(ciphertext.encode()).decode()
    except InvalidToken as exc:
        raise DecryptionFailed("Stored secret cannot be decrypted.") from exc
