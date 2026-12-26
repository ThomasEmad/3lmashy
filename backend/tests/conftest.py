"""Shared test fixtures."""

from __future__ import annotations

import logging

import pytest
from django.core.management import call_command
from rest_framework.test import APIClient

from apps.accounts.phones import mask_phone, normalize_phone
from apps.catalog.models import Category
from tests.factories import ExecutorFactory, StaffFactory, UserFactory

STAFF_PASSWORD = "StaffPass!2026"


class OTPLogCapture(logging.Handler):
    """Captures the development OTP provider's structured log records.

    Reading the code from the log is exactly what a developer does locally, so
    the test proves the development provider really delivers the code that way.
    """

    def __init__(self) -> None:
        super().__init__(level=logging.INFO)
        self.records: list[logging.LogRecord] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.records.append(record)

    def code_for(self, phone: str, purpose: str = "REGISTRATION") -> str:
        masked = mask_phone(normalize_phone(phone))
        for record in reversed(self.records):
            if (
                getattr(record, "event", None) == "otp.dev_delivery"
                and getattr(record, "purpose", None) == purpose
                and getattr(record, "phone", None) == masked
            ):
                return record.code
        raise AssertionError(f"No development OTP was logged for {masked} ({purpose}).")


@pytest.fixture(autouse=True)
def _clear_throttle_cache():
    """Rate-limit counters live in the cache; clear them so tests do not inherit them."""
    from django.core.cache import cache

    cache.clear()
    yield
    cache.clear()


@pytest.fixture(autouse=True)
def _fast_password_hashing(settings):
    """Hash passwords cheaply here.

    The real hasher is deliberately slow, and the suite creates a user in almost
    every test: at production strength the whole run takes minutes longer than
    the work it is testing. Nothing about password handling is being checked by
    the speed of the hash, and the tests that do check it set their own.
    """
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


@pytest.fixture(autouse=True)
def _dev_otp_provider(settings):
    """Tests run the development provider, which only delivers with DEBUG on.

    Production refuses to claim delivery without a configured channel; the suite
    exercises the flow itself, so it turns DEBUG on the way a developer's machine
    has it. test_verification_channel turns it off again on purpose.
    """
    settings.DEBUG = True
    return settings


@pytest.fixture
def otp_log():
    handler = OTPLogCapture()
    logger = logging.getLogger("apps.accounts.otp")
    logger.addHandler(handler)
    try:
        yield handler
    finally:
        logger.removeHandler(handler)


@pytest.fixture
def seeded(db):
    """Seed the four stage-1 categories and one staff account."""
    call_command("seed_stage1", staff_password=STAFF_PASSWORD, verbosity=0)
    return {category.slug: category for category in Category.objects.all()}


@pytest.fixture
def staff(db):
    return StaffFactory(password=STAFF_PASSWORD)


@pytest.fixture
def customer(db):
    return UserFactory(role="CUSTOMER")


@pytest.fixture
def executor(db):
    return ExecutorFactory()


@pytest.fixture
def api_client():
    return APIClient()


@pytest.fixture
def staff_client(staff):
    client = APIClient()
    client.force_login(staff)
    return client


@pytest.fixture
def customer_client(customer):
    client = APIClient()
    client.force_login(customer)
    return client


@pytest.fixture
def executor_client(executor):
    client = APIClient()
    client.force_login(executor)
    return client
