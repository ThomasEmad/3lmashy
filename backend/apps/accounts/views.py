"""Authentication API."""

from __future__ import annotations

from django.conf import settings
from django.contrib.auth import login as django_login
from django.contrib.auth import logout as django_logout
from django.middleware.csrf import get_token
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.accounts.serializers import (
    LoginSerializer,
    OTPRequestSerializer,
    OTPVerifySerializer,
    RegisterSerializer,
    UserSerializer,
)
from apps.accounts.services import (
    authenticate_user,
    create_auth_session,
    register_user,
    revoke_auth_session,
    start_otp,
    verify_otp,
)


def _client_ip(request) -> str | None:
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")


class CsrfTokenView(APIView):
    """Hand a browser client a CSRF token and set the cookie.

    DRF session authentication requires the header on authenticated writes; the
    Next.js client fetches this once and sends ``X-CSRFToken``.
    """

    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        token = get_token(request)
        response = Response({"csrfToken": token})
        response.set_cookie(
            settings.CSRF_COOKIE_NAME,
            token,
            samesite=settings.CSRF_COOKIE_SAMESITE,
            secure=settings.CSRF_COOKIE_SECURE,
            httponly=False,
        )
        return response


class DevOTPCodeView(APIView):
    """Development-only: return the last OTP code for a phone.

    Hard-gated: it exists only when DEBUG is on *and* the development provider is
    the configured one. In production this returns 404 and the module-level code
    store is never written.
    """

    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        from apps.accounts.otp import DEV_LAST_CODES
        from apps.accounts.phones import normalize_phone
        from core.exceptions import NotFound

        if not settings.DEBUG or not settings.OTP_PROVIDER.endswith("DevOTPProvider"):
            raise NotFound("Not available.")

        phone = normalize_phone(request.query_params.get("phone", ""))
        code = DEV_LAST_CODES.get(phone)
        if code is None:
            raise NotFound("No development code was issued for this number yet.")
        return Response({"code": code, "provider": "development"})


class RegisterView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "register"

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        user = register_user(
            phone=data["phone"],
            password=data["password"],
            name=data["name"],
            role=data.get("role", "CUSTOMER"),
            request_ip=_client_ip(request),
        )
        return Response(
            {
                "user": UserSerializer(user).data,
                "otp": {
                    "purpose": "REGISTRATION",
                    "delivery": "server-log",
                    "expires_in_seconds": settings.OTP_TTL_SECONDS,
                },
            },
            status=status.HTTP_201_CREATED,
        )


class OTPRequestView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "otp_send"

    def post(self, request):
        serializer = OTPRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        otp = start_otp(
            phone=data["phone"], purpose=data["purpose"], request_ip=_client_ip(request)
        )
        return Response(
            {
                "purpose": otp.purpose,
                "delivery": "server-log",
                "expires_at": otp.expires_at,
                "max_attempts": otp.max_attempts,
            },
            status=status.HTTP_202_ACCEPTED,
        )


class OTPVerifyView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "otp_verify"

    def post(self, request):
        serializer = OTPVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        verify_otp(phone=data["phone"], purpose=data["purpose"], code=data["code"])
        from apps.accounts.models import User
        from apps.accounts.phones import normalize_phone

        user = User.objects.get(phone=normalize_phone(data["phone"]))
        return Response({"verified": True, "user": UserSerializer(user).data})


class LoginView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        user = authenticate_user(phone=data["phone"], password=data["password"])
        django_login(request, user)
        if not request.session.session_key:
            request.session.save()
        create_auth_session(
            user=user,
            session_key=request.session.session_key,
            ip_address=_client_ip(request),
            user_agent=request.META.get("HTTP_USER_AGENT", ""),
        )
        return Response({"user": UserSerializer(user).data})


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        revoke_auth_session(session_key=request.session.session_key)
        django_logout(request)
        return Response(status=status.HTTP_204_NO_CONTENT)


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(UserSerializer(request.user).data)
