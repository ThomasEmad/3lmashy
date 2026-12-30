"""Authentication API."""

from __future__ import annotations

from django.conf import settings
from django.contrib.auth import login as django_login
from django.utils import timezone
from django.contrib.auth import logout as django_logout
from django.db import IntegrityError
from django.middleware.csrf import get_token
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from core.csrf import CsrfProtected
from core.exceptions import BusinessRuleViolation, NotFound

#: More than this is not a shortcut any more, it is a list to scroll.
MAX_SAVED_ADDRESSES = 10

from apps.accounts.serializers import (
    LoginSerializer,
    SavedAddressSerializer,
    TotpCodeSerializer,
    TotpVerifySerializer,
    OTPRequestSerializer,
    OTPVerifySerializer,
    PasswordChangeSerializer,
    RegisterSerializer,
    UserSerializer,
)
from apps.accounts.otp import delivery_channel
from core.statuses import OTPPurpose
from apps.accounts.services import (
    authenticate_user,
    consume_totp_challenge,
    count_failed_totp_challenge,
    read_totp_challenge,
    totp_challenge,
    create_auth_session,
    register_user,
    revoke_auth_session,
    start_otp,
    verify_otp,
)


def _client_ip(request) -> str | None:
    """The address the platform's proxy recorded, not the one a client claims.

    X-Forwarded-For is a list the caller writes the start of; the hop that
    actually received the connection appends the address it saw. Reading the
    first entry - which this did - hands the client the pen, so a header of its
    choosing lands in the audit record and resets any counter keyed on it.
    """
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR")
    if forwarded:
        return forwarded.split(",")[-1].strip()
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


class RegisterView(CsrfProtected, APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "register"

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        user, delivered = register_user(
            phone=data["phone"],
            password=data["password"],
            name=data["name"],
            role=data.get("role", "CUSTOMER"),
            email=data.get("email", ""),
            request_ip=_client_ip(request),
        )
        #: The account exists either way; `sent` is what the page tells the
        #: person, so nobody waits for a code that was never going to arrive.
        return Response(
            {
                "user": UserSerializer(user).data,
                "otp": {
                    "purpose": "REGISTRATION",
                    "delivery": delivery_channel("email" if data.get("email") else "sms"),
                    "sent": delivered,
                    "expires_in_seconds": settings.OTP_TTL_SECONDS if delivered else None,
                },
                #: A number nobody proved yet. The page says so instead of
                #: showing a tick next to it.
                "phone_verified": bool(user.phone_verified_at),
            },
            status=status.HTTP_201_CREATED,
        )


class OTPRequestView(CsrfProtected, APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "otp_send"

    def post(self, request):
        serializer = OTPRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        otp = start_otp(
            phone=data.get("phone") or None,
            email=data.get("email") or None,
            purpose=data["purpose"],
            request_ip=_client_ip(request),
        )
        return Response(
            {
                "purpose": otp.purpose,
                "delivery": delivery_channel("email" if data.get("email") else "sms"),
                "expires_at": otp.expires_at,
                "max_attempts": otp.max_attempts,
            },
            status=status.HTTP_202_ACCEPTED,
        )


class OTPVerifyView(CsrfProtected, APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "otp_verify"

    def post(self, request):
        serializer = OTPVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        verify_otp(
            phone=data.get("phone") or None,
            email=data.get("email") or None,
            purpose=data["purpose"],
            code=data["code"],
        )
        from apps.accounts.models import User
        from apps.accounts.phones import normalize_phone

        if data.get("email"):
            user = User.objects.get(email=data["email"].strip().lower())
        else:
            user = User.objects.get(phone=normalize_phone(data["phone"]))

        #: A code asked for as a LOGIN is a sign-in, not just a tick in a
        #: column. Without this a person with no password they remember could
        #: prove the phone was theirs and still be standing outside their own
        #: account, with the tasks and the wallet inside.
        if data["purpose"] == OTPPurpose.LOGIN:
            django_login(request, user)
            if not request.session.session_key:
                request.session.save()
            create_auth_session(
                user=user,
                session_key=request.session.session_key,
                ip_address=_client_ip(request),
                user_agent=request.META.get("HTTP_USER_AGENT", ""),
            )
            return Response({"verified": True, "signed_in": True, "user": UserSerializer(user).data})
        return Response({"verified": True, "signed_in": False, "user": UserSerializer(user).data})


class LoginView(CsrfProtected, APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        user = authenticate_user(
            phone=data["phone"], password=data["password"], client_ip=_client_ip(request)
        )
        device = getattr(user, "totp_device", None)
        if device is not None and device.is_active:
            # Password accepted, but the session is not created yet: the caller
            # must confirm an authenticator code first.
            return Response(
                {
                    "totp_required": True,
                    "challenge": totp_challenge(user),
                    "user": {"phone": user.phone},
                }
            )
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


class TotpStatusView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        device = getattr(request.user, "totp_device", None)
        return Response(
            {
                "enrolled": bool(device and device.is_active),
                "required": request.user.role == "STAFF",
                "recovery_codes_left": len(device.recovery_codes) if device else 0,
            }
        )


class TotpEnrollView(APIView):
    """Start enrolment: a fresh secret, returned once as a QR-able URI."""

    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "otp_send"

    def post(self, request):
        from apps.accounts import totp
        from apps.accounts.models import TOTPDevice

        device = getattr(request.user, "totp_device", None)
        if device is not None and device.is_active:
            from core.exceptions import BusinessRuleViolation

            raise BusinessRuleViolation(
                "An authenticator is already confirmed for this account.",
                code="totp_already_enrolled",
            )
        secret = totp.generate_secret()
        if device is None:
            device = TOTPDevice(user=request.user)
        device.set_secret(secret)
        device.confirmed_at = None
        device.last_used_step = 0
        device.failed_attempts = 0
        device.save()
        return Response(
            {
                "secret": secret,
                "otpauth_uri": totp.provisioning_uri(secret, request.user.phone),
                "digits": totp.DIGITS,
                "period": totp.STEP_SECONDS,
            }
        )


class TotpConfirmView(APIView):
    """Switch the device on only once a live code proves the app was scanned."""

    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "otp_verify"

    def post(self, request):
        from django.utils import timezone

        from apps.accounts import totp
        from core.exceptions import ValidationFailed

        serializer = TotpCodeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        device = getattr(request.user, "totp_device", None)
        if device is None:
            raise ValidationFailed("Start enrolment first.", details={"field": "code"})
        if not device.verify(serializer.validated_data["code"]):
            raise ValidationFailed("That code is not right. Try the current one.", details={"field": "code"})

        device.confirmed_at = timezone.now()
        codes = totp.generate_recovery_codes()
        device.recovery_codes = [totp.hash_recovery_code(code) for code in codes]
        device.save(update_fields=["confirmed_at", "recovery_codes", "updated_at"])
        return Response({"enrolled": True, "recovery_codes": codes})


class TotpDisableView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "otp_verify"

    def post(self, request):
        from core.exceptions import BusinessRuleViolation, ValidationFailed

        serializer = TotpCodeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        device = getattr(request.user, "totp_device", None)
        if device is None or not device.is_active:
            raise ValidationFailed("No authenticator is set up on this account.")
        if request.user.role == "STAFF":
            raise BusinessRuleViolation(
                "Staff accounts must keep an authenticator. Ask a super administrator to remove it.",
                code="totp_required_for_staff",
            )
        code = serializer.validated_data["code"]
        if not device.verify(code) and not device.consume_recovery_code(code):
            raise ValidationFailed("That code is not right.", details={"field": "code"})
        device.delete()
        return Response({"enrolled": False})


class TotpVerifyLoginView(CsrfProtected, APIView):
    """Second step of login: exchange the challenge and a code for a session."""

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"

    def post(self, request):
        from core.exceptions import AuthenticationRequired, TooManyAttempts, ValidationFailed

        serializer = TotpVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user, challenge = read_totp_challenge(serializer.validated_data["challenge"])
        device = getattr(user, "totp_device", None)
        if device is None or not device.is_active:
            raise AuthenticationRequired("This account has no confirmed authenticator.")
        code = serializer.validated_data["code"]
        if not device.verify(code) and not device.consume_recovery_code(code):
            remaining = count_failed_totp_challenge(challenge)
            if remaining <= 0:
                raise TooManyAttempts(
                    "محاولات كتير غلط. ادخل بكلمة السر تاني.",
                    details={"retry_after_seconds": 300},
                )
            raise ValidationFailed(
                "That code is not right.",
                details={"field": "code", "attempts_remaining": remaining},
            )
        #: Spent before the session exists: a challenge is one sign-in, and the
        #: second attempt to exchange the same one loses the race and is refused.
        consume_totp_challenge(challenge)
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


class GoogleStartView(APIView):
    """Hand the browser the Google consent URL, with a state we will check back."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        from apps.accounts import google

        state = google.new_state()
        request.session["google_state"] = state
        return Response({"authorize_url": google.authorize_url(state)})


class GoogleCallbackView(APIView):
    """Google sends the browser back here: prove the identity, then sign in.

    A Google identity opens an account. If one is already bound to it, or one
    already carries that verified email, it signs into that account; otherwise it
    creates one from the name and verified email Google returns. No phone is
    asked for here: the phone gate belongs where a phone is actually needed,
    which is posting a task or taking one.
    """

    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        from django.conf import settings as django_settings
        from django.shortcuts import redirect

        from apps.accounts import google
        from apps.accounts.models import User

        frontend = django_settings.FRONTEND_URL.rstrip("/")
        state = request.GET.get("state", "")
        expected = request.session.pop("google_state", None)
        if not expected or state != expected:
            return redirect(f"{frontend}/login?google=failed")
        code = request.GET.get("code", "")
        if not code:
            return redirect(f"{frontend}/login?google=cancelled")

        try:
            profile = google.exchange_code(code)
        except Exception:  # noqa: BLE001 - the frontend shows one honest line
            return redirect(f"{frontend}/login?google=failed")

        user = User.objects.filter(google_sub=profile["sub"]).first()
        if user is None:
            candidate = User.objects.filter(email=profile["email"]).first()
            if candidate is not None:
                #: Google proved the address; the account holding it has not.
                #: Registration accepts any address before a code is entered, so
                #: linking here would sign the person who really owns the address
                #: into an account a stranger made in their name - and leave the
                #: stranger's password working. Refused, with the two ways out.
                if candidate.email_verified_at is None:
                    return redirect(f"{frontend}/login?google=email_unproven")
                candidate.google_sub = profile["sub"]
                candidate.save(update_fields=["google_sub", "updated_at"])
                user = candidate
        if user is None:
            user = User.objects.create_google_user(
                name=profile.get("name") or "",
                email=profile["email"],
                google_sub=profile["sub"],
            )
        if not user.is_active:
            return redirect(f"{frontend}/login?google=suspended")

        django_login(request, user)
        if not request.session.session_key:
            request.session.save()
        create_auth_session(
            user=user,
            session_key=request.session.session_key,
            ip_address=_client_ip(request),
            user_agent=request.META.get("HTTP_USER_AGENT", ""),
        )
        destination = "staff" if user.role == "STAFF" else "available" if user.role == "EXECUTOR" else "tasks"
        return redirect(f"{frontend}/{destination}")


class PasswordResetStartView(CsrfProtected, APIView):
    """«نسيت كلمة السر»: a code to the address on the account.

    The answer is the same whether or not that address has an account, so the
    form cannot be used to find out who is registered here. `sent` says whether
    a code actually went, because a channel that is not configured must not look
    like a code the person should be waiting for.
    """

    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "otp_send"

    def post(self, request):
        from apps.accounts.serializers import PasswordResetStartSerializer
        from apps.accounts.services import start_password_reset

        serializer = PasswordResetStartSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        sent = start_password_reset(
            email=serializer.validated_data["email"], request_ip=_client_ip(request)
        )
        return Response(
            {"sent": sent, "delivery": delivery_channel("email")},
            status=status.HTTP_202_ACCEPTED,
        )


class PasswordResetConfirmView(CsrfProtected, APIView):
    """The code proves the address; the new password is his from then on.

    A successful reset also lifts the sign-in lockout: proving the address is
    proving the person, and being shut out for a quarter of an hour on top of
    forgetting the password is not a security property.
    """

    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "otp_verify"

    def post(self, request):
        from apps.accounts.serializers import PasswordResetConfirmSerializer
        from apps.accounts.services import confirm_password_reset

        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        user = confirm_password_reset(
            email=data["email"], code=data["code"], password=data["password"]
        )
        return Response({"reset": True, "phone": user.phone})


class PasswordChangeView(APIView):
    """Change the password of the account that is signed in right now.

    The old password is required even though the session already proves who this
    is: a borrowed phone should not be enough to lock the owner out of his own
    account. Nothing else about the account changes, and the current session
    stays open so the person is not signed out of the app they are holding.
    """

    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "otp_verify"

    def post(self, request):
        from core.exceptions import ValidationFailed

        serializer = PasswordChangeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if not request.user.check_password(data["current_password"]):
            raise ValidationFailed(
                "كلمة السر الحالية مش صح.", details={"field": "current_password"}
            )
        if data["current_password"] == data["new_password"]:
            raise ValidationFailed(
                "كلمة السر الجديدة لازم تكون مختلفة عن القديمة.",
                details={"field": "new_password"},
            )
        request.user.set_password(data["new_password"])
        request.user.failed_login_count = 0
        request.user.failed_login_locked_until = None
        request.user.save(
            update_fields=[
                "password",
                "failed_login_count",
                "failed_login_locked_until",
                "updated_at",
            ]
        )
        return Response({"changed": True})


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


class PhoneAddView(APIView):
    """Add a number to an account that has none, confirmed through its email."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        from apps.accounts.serializers import PhoneAddSerializer
        from apps.accounts.services import start_phone_add

        serializer = PhoneAddSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        otp = start_phone_add(
            user=request.user,
            phone=serializer.validated_data["phone"],
            request_ip=_client_ip(request),
        )
        return Response(
            {
                "sent_to": request.user.email,
                "channel": "email",
                # The honest label the interface shows: confirmed through the
                # email, not by a code to the SIM.
                "confirmation": "email",
                "expires_in_seconds": int((otp.expires_at - timezone.now()).total_seconds()),
            }
        )


class PhoneAddConfirmView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        from apps.accounts.serializers import PhoneAddConfirmSerializer
        from apps.accounts.services import confirm_phone_add

        serializer = PhoneAddConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = confirm_phone_add(
            user=request.user,
            phone=serializer.validated_data["phone"],
            code=serializer.validated_data["code"],
        )
        return Response({"user": UserSerializer(user).data, "confirmed_via": "email"})


class SavedAddressListCreateView(APIView):
    """The places this person reuses: list them, add one, remove one."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        rows = request.user.saved_addresses.all()
        return Response(SavedAddressSerializer(rows, many=True).data)

    def post(self, request):
        serializer = SavedAddressSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if request.user.saved_addresses.count() >= MAX_SAVED_ADDRESSES:
            raise BusinessRuleViolation(
                f"أقصى عدد عناوين محفوظة {MAX_SAVED_ADDRESSES}. امسح واحد الأول.",
                code="saved_address_limit",
                details={"max": MAX_SAVED_ADDRESSES},
            )
        try:
            row = serializer.save(user=request.user)
        except IntegrityError:
            raise BusinessRuleViolation(
                "فيه عنوان محفوظ بنفس الاسم. غيّر الاسم أو امسح القديم.",
                code="saved_address_duplicate_label",
            )
        return Response(SavedAddressSerializer(row).data, status=status.HTTP_201_CREATED)


class SavedAddressDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, pk: int):
        row = request.user.saved_addresses.filter(pk=pk).first()
        if row is None:
            raise NotFound("Saved address not found.")
        row.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
