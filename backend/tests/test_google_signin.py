"""Sign in with Google: the identity is proved by Google, the account is ours."""

from __future__ import annotations

import pytest

from apps.accounts import google
from apps.accounts.models import User
from apps.catalog.models import Category

pytestmark = pytest.mark.django_db


def _profile(sub="google-sub-1", email="someone@example.com", name="منة"):
    return {"sub": sub, "email": email, "name": name}


def _start(api_client):
    response = api_client.get("/api/v1/auth/google/start/")
    assert response.status_code == 200
    assert response.data["authorize_url"].startswith("https://accounts.google.com/o/oauth2/v2/auth")
    return api_client.session["google_state"]


def test_start_returns_google_authorize_url(api_client, settings):
    settings.GOOGLE_CLIENT_ID = "client-id"
    settings.GOOGLE_CLIENT_SECRET = "client-secret"
    state = _start(api_client)
    assert state


def test_callback_signs_in_an_account_bound_to_that_google_identity(api_client, settings, monkeypatch):
    settings.GOOGLE_CLIENT_ID = "client-id"
    settings.GOOGLE_CLIENT_SECRET = "client-secret"
    settings.FRONTEND_URL = "https://3lmashy.vercel.app"
    from tests.factories import UserFactory

    user = UserFactory(email="someone@example.com", google_sub="google-sub-1")
    monkeypatch.setattr(google, "exchange_code", lambda code: _profile())

    state = _start(api_client)
    response = api_client.get(f"/api/v1/auth/google/callback/?code=abc&state={state}")
    assert response.status_code == 302
    assert response["Location"] == "https://3lmashy.vercel.app/tasks"
    assert api_client.get("/api/v1/auth/me/").data["id"] == user.id


def test_callback_links_by_verified_email(api_client, settings, monkeypatch):
    settings.GOOGLE_CLIENT_ID = "client-id"
    settings.GOOGLE_CLIENT_SECRET = "client-secret"
    from tests.factories import UserFactory

    user = UserFactory(email="someone@example.com")
    assert user.google_sub is None
    monkeypatch.setattr(google, "exchange_code", lambda code: _profile(sub="google-sub-2"))

    state = _start(api_client)
    response = api_client.get(f"/api/v1/auth/google/callback/?code=abc&state={state}")
    assert response.status_code == 302
    user.refresh_from_db()
    assert user.google_sub == "google-sub-2"
    assert user.email_verified_at is not None


def test_an_unknown_google_account_gets_an_account(seeded, api_client, settings, monkeypatch):
    """A Google identity opens an account instead of being turned away.

    The phone is asked for later, where it is needed, and the same account
    carries it then - never a second signup.
    """
    settings.GOOGLE_CLIENT_ID = "client-id"
    settings.GOOGLE_CLIENT_SECRET = "client-secret"
    settings.FRONTEND_URL = "https://3lmashy.vercel.app"
    monkeypatch.setattr(
        google, "exchange_code", lambda code: _profile(sub="new", email="nobody@example.com")
    )

    state = _start(api_client)
    response = api_client.get(f"/api/v1/auth/google/callback/?code=abc&state={state}")

    assert response.status_code == 302
    assert "google=no_account" not in response["Location"]
    user = User.objects.get(email="nobody@example.com")
    assert user.phone is None
    assert user.google_sub == "new"
    assert user.email_verified_at is not None
    assert user.verification_status == "VERIFIED"

    # The account browses without a phone and is stopped only when it posts.
    from core.exceptions import BusinessRuleViolation
    from apps.marketplace.services import create_task

    with pytest.raises(BusinessRuleViolation) as excinfo:
        create_task(
            customer=user,
            category_id=Category.objects.first().pk,
            title="حاجة",
            pickup_address="شارع",
            destination_address="شارع الهرم",
            budget_egp="50.00",
        )
    assert excinfo.value.code == "phone_required"


def test_a_forged_state_is_refused(api_client, settings, monkeypatch):
    settings.GOOGLE_CLIENT_ID = "client-id"
    settings.GOOGLE_CLIENT_SECRET = "client-secret"
    settings.FRONTEND_URL = "https://3lmashy.vercel.app"
    monkeypatch.setattr(google, "exchange_code", lambda code: _profile())
    _start(api_client)
    response = api_client.get("/api/v1/auth/google/callback/?code=abc&state=not-the-state")
    assert response["Location"].endswith("/login?google=failed")
    assert api_client.get("/api/v1/auth/me/").status_code in {401, 403}


def test_an_unverified_google_email_is_refused(monkeypatch):
    from core.exceptions import BusinessRuleViolation

    monkeypatch.setattr(
        google,
        "_post",
        lambda url, data: {"access_token": "token"},
    )
    monkeypatch.setattr(
        google,
        "_get",
        lambda url, token: {"sub": "s", "email": "x@example.com", "email_verified": False},
    )
    from django.test import override_settings

    with override_settings(GOOGLE_CLIENT_ID="id", GOOGLE_CLIENT_SECRET="secret"):
        with pytest.raises(BusinessRuleViolation) as caught:
            google.exchange_code("code")
    assert caught.value.code == "google_email_unverified"
