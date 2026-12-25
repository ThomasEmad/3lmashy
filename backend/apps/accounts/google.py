"""Sign in with Google: OAuth 2.0 authorization-code flow over OpenID Connect.

Only the basic scopes are requested - openid, email, profile - so the app needs
no verification and Google returns an address it has already verified. The
account is only ever created through the normal registration path: this module
proves who someone is, and links that proof to an account that already exists.
"""

from __future__ import annotations

import json
import secrets
import urllib.parse
import urllib.request

from django.conf import settings

from core.exceptions import BusinessRuleViolation, ValidationFailed

AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"
SCOPES = "openid email profile"


def is_configured() -> bool:
    return bool(settings.GOOGLE_CLIENT_ID and settings.GOOGLE_CLIENT_SECRET)


def new_state() -> str:
    return secrets.token_urlsafe(24)


def authorize_url(state: str) -> str:
    if not is_configured():
        raise BusinessRuleViolation(
            "Google sign-in is not configured on this deployment.",
            code="google_not_configured",
        )
    query = urllib.parse.urlencode(
        {
            "client_id": settings.GOOGLE_CLIENT_ID,
            "redirect_uri": settings.GOOGLE_REDIRECT_URI,
            "response_type": "code",
            "scope": SCOPES,
            "state": state,
            "access_type": "online",
            "prompt": "select_account",
        }
    )
    return f"{AUTHORIZE_URL}?{query}"


def _post(url: str, data: dict) -> dict:
    body = urllib.parse.urlencode(data).encode()
    request = urllib.request.Request(
        url, data=body, headers={"Content-Type": "application/x-www-form-urlencoded"}
    )
    with urllib.request.urlopen(request, timeout=10) as response:  # noqa: S310 - fixed host
        return json.loads(response.read().decode())


def _get(url: str, access_token: str) -> dict:
    request = urllib.request.Request(url, headers={"Authorization": f"Bearer {access_token}"})
    with urllib.request.urlopen(request, timeout=10) as response:  # noqa: S310 - fixed host
        return json.loads(response.read().decode())


def exchange_code(code: str) -> dict:
    """Trade the authorization code for the Google identity behind it."""
    if not is_configured():
        raise BusinessRuleViolation(
            "Google sign-in is not configured on this deployment.",
            code="google_not_configured",
        )
    try:
        tokens = _post(
            TOKEN_URL,
            {
                "code": code,
                "client_id": settings.GOOGLE_CLIENT_ID,
                "client_secret": settings.GOOGLE_CLIENT_SECRET,
                "redirect_uri": settings.GOOGLE_REDIRECT_URI,
                "grant_type": "authorization_code",
            },
        )
        profile = _get(USERINFO_URL, tokens["access_token"])
    except Exception as exc:  # noqa: BLE001 - any transport problem is a failed sign-in
        raise ValidationFailed(
            "Google sign-in could not be completed. Try again.",
            code="google_signin_failed",
        ) from exc

    email = (profile.get("email") or "").strip().lower()
    if not profile.get("sub"):
        raise ValidationFailed("Google did not return an identity.", code="google_signin_failed")
    if not email or not profile.get("email_verified"):
        raise BusinessRuleViolation(
            "That Google account has no verified email address.",
            code="google_email_unverified",
        )
    return {
        "sub": profile["sub"],
        "email": email,
        "name": profile.get("name") or email.split("@")[0],
    }
