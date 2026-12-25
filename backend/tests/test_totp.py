"""RFC 6238 TOTP: checked against the RFC's vectors and an independent library."""

from __future__ import annotations

import base64

import pytest

from apps.accounts import totp
from apps.accounts.models import TOTPDevice
from core.crypto import decrypt, encrypt

# RFC 6238, appendix B. The secret is the ASCII string "12345678901234567890".
RFC_SECRET = base64.b32encode(b"12345678901234567890").decode()


@pytest.mark.parametrize(
    ("moment", "expected"),
    [
        (59, "287082"),
        (1111111109, "081804"),
        (1111111111, "050471"),
        (1234567890, "005924"),
        (2000000000, "279037"),
        (20000000000, "353130"),
    ],
)
def test_rfc6238_vectors(moment, expected):
    assert totp.code_at(RFC_SECRET, moment) == expected


def test_independent_implementation_agrees():
    """pyotp is a separate implementation; if the two agree, the algorithm is right."""
    pyotp = pytest.importorskip("pyotp")
    secret = totp.generate_secret()
    reference = pyotp.TOTP(secret)
    for moment in (1_700_000_000, 1_700_000_030, 1_700_000_100):
        assert totp.code_at(secret, moment) == reference.at(moment)


def test_a_code_generated_elsewhere_is_accepted():
    pyotp = pytest.importorskip("pyotp")
    secret = totp.generate_secret()
    code = pyotp.TOTP(secret).now()
    assert totp.verify(secret, code) is not None


def test_drift_of_one_step_either_way_is_tolerated():
    secret = totp.generate_secret()
    now = 1_700_000_000
    assert totp.verify(secret, totp.code_at(secret, now - 30), moment=now) is not None
    assert totp.verify(secret, totp.code_at(secret, now + 30), moment=now) is not None
    assert totp.verify(secret, totp.code_at(secret, now - 90), moment=now) is None


def test_a_code_cannot_be_replayed():
    secret = totp.generate_secret()
    now = 1_700_000_000
    code = totp.code_at(secret, now)
    step = totp.verify(secret, code, moment=now)
    assert step is not None
    assert totp.verify(secret, code, last_used_step=step, moment=now) is None


def test_wrong_codes_are_refused():
    secret = totp.generate_secret()
    assert totp.verify(secret, "000000", moment=1_700_000_000) is None
    assert totp.verify(secret, "", moment=1_700_000_000) is None
    assert totp.verify(secret, "12345", moment=1_700_000_000) is None


def test_secret_is_encrypted_at_rest():
    ciphertext = encrypt("JBSWY3DPEHPK3PXP")
    assert "JBSWY3DPEHPK3PXP" not in ciphertext
    assert decrypt(ciphertext) == "JBSWY3DPEHPK3PXP"


def test_provisioning_uri_is_what_authenticator_apps_expect():
    uri = totp.provisioning_uri("JBSWY3DPEHPK3PXP", "+201000000001")
    assert uri.startswith("otpauth://totp/")
    assert "secret=JBSWY3DPEHPK3PXP" in uri
    assert "algorithm=SHA1" in uri and "digits=6" in uri and "period=30" in uri


@pytest.mark.django_db
def test_device_stores_the_secret_encrypted_and_accepts_a_live_code():
    from tests.factories import UserFactory

    user = UserFactory(role="STAFF", staff_role="TRUST_SAFETY")
    secret = totp.generate_secret()
    device = TOTPDevice(user=user)
    device.set_secret(secret)
    device.save()

    assert secret not in device.secret_encrypted
    assert device.secret == secret
    assert device.is_active is False

    from django.utils import timezone

    assert device.verify(totp.code_at(secret, timezone.now().timestamp())) is True
    assert device.last_used_step > 0
    assert device.failed_attempts == 0

    device.confirmed_at = timezone.now()
    device.save(update_fields=["confirmed_at"])
    assert device.is_active is True


@pytest.mark.django_db
def test_recovery_codes_work_once_each():
    from tests.factories import UserFactory

    user = UserFactory()
    codes = totp.generate_recovery_codes(3)
    device = TOTPDevice(user=user, recovery_codes=[totp.hash_recovery_code(c) for c in codes])
    device.set_secret(totp.generate_secret())
    device.save()

    assert device.consume_recovery_code(codes[0]) is True
    assert device.consume_recovery_code(codes[0]) is False
    assert device.consume_recovery_code("nope-nope") is False
    assert len(device.recovery_codes) == 2
    assert all(code not in device.recovery_codes for code in codes)
