"""Authentication API."""

from __future__ import annotations

from django.conf import settings
from django.contrib.auth import login as django_login
from django.contrib.auth import logout as django_logout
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
