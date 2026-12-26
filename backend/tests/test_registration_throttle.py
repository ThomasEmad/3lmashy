"""The registration form's number check is throttled per client, not per proxy."""

from __future__ import annotations

import pytest
from django.core.cache import cache
from rest_framework.test import APIClient

pytestmark = pytest.mark.django_db

BODY = {
    "phone": "01000000099",
    "password": "MashyTest!2026",
    "name": "حد بيجرّب",
    "role": "CUSTOMER",
}


def post(ip: str, phone: str = "01000000099"):
    client = APIClient()
    body = dict(BODY, phone=phone)
    return client.post(
        "/api/v1/auth/register/", body, format="json", HTTP_X_FORWARDED_FOR=ip
    )


def test_the_register_throttle_counts_each_client_separately(seeded):
    """Two different clients do not share one bucket.

    If the app ignored X-Forwarded-For every anonymous request would key on the
    proxy's address, so one busy client would lock registration for everyone.
    """
    cache.clear()
    first = post("203.0.113.7", phone="01000000071")
    assert first.status_code == 201, first.json()
    second = post("203.0.113.8", phone="01000000072")
    assert second.status_code == 201, second.json()


def test_one_client_asking_again_and_again_is_stopped(seeded):
    cache.clear()
    codes = [post("203.0.113.9", phone=f"0100000008{i}").status_code for i in range(12)]
    assert 429 in codes, codes
