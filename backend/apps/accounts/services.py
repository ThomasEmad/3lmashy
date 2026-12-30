"""Account, session and OTP services.

Business rules live here, not in views or serializers.
"""

from __future__ import annotations

import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.contrib.auth.password_validation import validate_password
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import AuthSession, OTPCode, User
from apps.accounts.otp import delivery_channel, get_otp_provider
from apps.accounts.phones import PhoneError, normalize_phone
from core.exceptions import (
    BusinessRuleViolation,
    InvalidCredentials,
    NotFound,
    OTPError,
    TooManyAttempts,
    ValidationFailed,
    VerificationChannelUnavailable,
)
from apps.notifications.services import notify_verification
from core.statuses import OTPPurpose, UserRole, VerificationStatus

PUBLIC_REGISTRATION_ROLES = (UserRole.CUSTOMER, UserRole.EXECUTOR)
VERIFYING_PURPOSES = (OTPPurpose.REGISTRATION, OTPPurpose.LOGIN)


def _generate_code() -> str:
    digits = settings.OTP_CODE_LENGTH
    upper = 10**digits
    return str(secrets.randbelow(upper)).zfill(digits)


def normalize_or_fail(phone: str) -> str:
    try:
        return normalize_phone(phone)
    except PhoneError as exc:
        raise ValidationFailed(str(exc), details={"field": "phone"}) from exc


@transaction.atomic
def register_user(
    *,
    phone: str,
    password: str,
    name: str,
    role: str = UserRole.CUSTOMER,
    email: str = "",
    request_ip: str | None = None,
) -> tuple[User, bool]:
    """Create an account, then try to send a registration OTP.

    Returns the account and whether a code actually went out. The account is
    never undone because a channel was missing.
    """
    if role not in PUBLIC_REGISTRATION_ROLES:
        raise ValidationFailed(
            "Public registration is limited to customer and executor accounts.",
            details={"field": "role"},
        )

    normalized = normalize_or_fail(phone)
    if User.objects.filter(phone=normalized).exists():
        #: The owner's call: say plainly that the number already has an account
        #: and send the person to sign in, rather than answer like a failed
        #: login. It does tell a stranger whether a number is here; the sign-in
        #: form is the price of a person not being confused at the door.
        raise BusinessRuleViolation(
            "الرقم ده عليه حساب عندنا. ادخل بحسابك، أو استخدم رقم تاني.",
            code="phone_already_registered",
            details={"field": "phone"},
        )

    cleaned_name = (name or "").strip()
    if len(cleaned_name) < 2:
        raise ValidationFailed("Enter your name.", details={"field": "name"})

    try:
        validate_password(password)
    except Exception as exc:  # django.core.exceptions.ValidationError
        raise ValidationFailed(
            " ".join(exc.messages) if hasattr(exc, "messages") else str(exc),
            details={"field": "password"},
        ) from exc

    cleaned_email = _clean_email(email) if email else ""
    if cleaned_email and User.objects.filter(email=cleaned_email).exists():
        raise BusinessRuleViolation(
            "An account already uses this email address.",
            code="email_already_registered",
            details={"field": "email"},
        )

    user = User.objects.create_user(
        phone=normalized, password=password, name=cleaned_name, role=role, email=cleaned_email or None
    )
    #: The code goes to the email when one was given, because that is the channel
    #: a person can actually receive today; the phone stays the login identity.
    #:
    #: Sending is a separate step from opening the account. With no SMS provider
    #: configured, asking for one raised inside this transaction and rolled the
    #: whole signup back: nobody could create an account by phone at all, and the
    #: person saw a 503 as if they had done something wrong. The account is
    #: theirs whether or not a code could go out, and the answer says which.
    channel = "email" if cleaned_email else "sms"
    delivered = False
    if delivery_channel(channel) != "unavailable":
        try:
            if cleaned_email:
                start_otp(
                    email=cleaned_email,
                    purpose=OTPPurpose.REGISTRATION,
                    request_ip=request_ip,
                )
            else:
                start_otp(phone=normalized, purpose=OTPPurpose.REGISTRATION, request_ip=request_ip)
            delivered = True
        except VerificationChannelUnavailable:
            #: A provider that is configured but failing is not the person's
            #: problem either: the account stands and the answer says no code went.
            delivered = False
    return user, delivered


def authenticate_user(*, phone: str, password: str, client_ip: str | None = None) -> User:
    """Check a password, counting the misses on the account itself.

    A rate limiter on the address is not enough: the cache behind it is this
    process's memory, so a restart hands a guessing script a fresh allowance,
    and the red team walked straight through it. The counter lives on the user
    row and is incremented with one UPDATE, whichever process the attempt lands
    on.

    The right password always opens the door. A wrong-password counter that
    also refuses the person who owns the number is not a defence, it is a way
    for a stranger to lock somebody out of his own account: ten guesses at a
    known number and the owner was told to come back in fifteen minutes. The
    misses now buy a wait that grows with each one - and only the wrong answers
    meet it.
    """
    normalized = normalize_or_fail(phone)
    user = User.objects.filter(phone=normalized).first()
    if user is None:
        raise InvalidCredentials()

    #: A budget per address, checked before the password is looked at: one
    #: machine guessing at many numbers is stopped here, and it is the brake
    #: that does not depend on somebody else's account state.
    _assert_ip_budget(client_ip)

    if not user.check_password(password):
        _record_login_attempt(client_ip)
        wait = _count_failed_login(user)
        if wait:
            raise TooManyAttempts(
                "كلمة السر اتكتبت غلط كتير. استنى شوية وجرّب تاني، أو استخدم «نسيت كلمة السر».",
                details={"retry_after_seconds": wait},
            )
        raise InvalidCredentials()

    if not user.is_active:
        raise InvalidCredentials("This account is not active.")

    #: The password was right, so the person holding the number is here: the
    #: wait and the counter go, and nothing he did before can keep him out.
    if user.failed_login_count or user.failed_login_locked_until is not None:
        User.objects.filter(pk=user.pk).update(
            failed_login_count=0, failed_login_locked_until=None
        )
        user.failed_login_count = 0
        user.failed_login_locked_until = None
    return user


LOGIN_IP_WINDOW_MINUTES = 15


def _assert_ip_budget(client_ip: str | None) -> None:
    """Refuse when this address has missed too often in the last few minutes."""
    from apps.accounts.models import LoginAttempt

    if not client_ip:
        return
    budget = int(getattr(settings, "LOGIN_IP_MAX_ATTEMPTS", 20) or 20)
    since = timezone.now() - timedelta(minutes=LOGIN_IP_WINDOW_MINUTES)
    misses = LoginAttempt.objects.filter(ip_address=client_ip, created_at__gte=since).count()
    if misses < budget:
        return
    from core.exceptions import TooManyAttempts

    raise TooManyAttempts(
        "محاولات كتير غلط من المكان ده. استنى ربع ساعة وجرّب تاني.",
        details={"retry_after_seconds": LOGIN_IP_WINDOW_MINUTES * 60},
    )


def _record_login_attempt(client_ip: str | None) -> None:
    """Write the miss down, and tell the owner when his account is being tried."""
    from apps.accounts.models import LoginAttempt

    if not client_ip:
        return
    LoginAttempt.objects.create(ip_address=client_ip)
    LoginAttempt.objects.filter(
        created_at__lt=timezone.now() - timedelta(days=1)
    ).delete()


def _count_failed_login(user: User) -> int:
    """One more miss. Past the free ones the wait grows, and never becomes a lock.

    Returns the seconds the next wrong answer will be told to wait: 0 while the
    misses are still the ordinary ones, then 30, 60, 120, ... up to the cap. The
    wait is written to ``failed_login_locked_until`` as the earliest moment a
    wrong answer is worth answering, and a right password clears it.
    """
    from django.db.models import F

    User.objects.filter(pk=user.pk).update(failed_login_count=F("failed_login_count") + 1)
    user.refresh_from_db(fields=["failed_login_count"])

    limit = int(getattr(settings, "LOGIN_MAX_ATTEMPTS", 10) or 10)
    if user.failed_login_count < limit:
        return 0

    base = int(getattr(settings, "LOGIN_DELAY_BASE_SECONDS", 30) or 30)
    cap = int(getattr(settings, "LOGIN_DELAY_CAP_SECONDS", 900) or 900)
    over = min(user.failed_login_count - limit, 10)
    wait = min(base * (2**over), cap)
    User.objects.filter(pk=user.pk).update(
        failed_login_locked_until=timezone.now() + timedelta(seconds=wait)
    )
    user.failed_login_locked_until = timezone.now() + timedelta(seconds=wait)

    #: The account is being guessed at, so the person who owns it should hear
    #: why sign-in is slower than usual - and that his own password still works.
    from apps.notifications.models import NotificationKind
    from apps.notifications.services import notify

    notify(
        user,
        NotificationKind.SECURITY_ALERT,
        {
            "reason": "login_attempts",
            "wait_seconds": wait,
            "message": (
                "حد جرّب يدخل على حسابك بكلمة سر غلط كذا مرة، فبقينا بنأخر المحاولات الغلط شوية. "
                "كلمة السر الصح بتدخلك عادي، ولو مش فاكرها استخدم «نسيت كلمة السر»."
            ),
        },
    )
    return wait


def start_password_reset(*, email: str, request_ip: str | None = None) -> bool:
    """Send a reset code to the account's own address, if there is one.

    The answer never says whether the address has an account: the caller gets the
    same shape either way, so the form cannot be used to find out who is here.
    """
    cleaned = _clean_email(email)
    user = User.objects.filter(email=cleaned).first()
    if user is None or not user.is_active:
        return False
    if delivery_channel("email") == "unavailable":
        return False
    try:
        start_otp(email=cleaned, purpose=OTPPurpose.PASSWORD_RESET, request_ip=request_ip)
    except VerificationChannelUnavailable:
        return False
    return True


def confirm_password_reset(*, email: str, code: str, password: str) -> User:
    """A code proves the address, and a new password ends the lockout.

    Proving the address is proving the person, so the failed-attempt count and
    any lock are cleared here: otherwise somebody who forgot their password is
    shut out for a quarter of an hour on top of it.
    """
    cleaned = _clean_email(email)
    user = User.objects.filter(email=cleaned).first()
    if user is None:
        raise OTPError("The code is not valid.")
    verify_otp(email=cleaned, purpose=OTPPurpose.PASSWORD_RESET, code=code)
    try:
        validate_password(password, user=user)
    except Exception as exc:  # django.core.exceptions.ValidationError
        raise ValidationFailed(
            " ".join(exc.messages) if hasattr(exc, "messages") else str(exc),
            details={"field": "password"},
        ) from exc

    user.set_password(password)
    user.failed_login_count = 0
    user.failed_login_locked_until = None
    user.save(update_fields=["password", "failed_login_count", "failed_login_locked_until", "updated_at"])
    #: Anyone signed in with the old password is signed out: a reset is what a
    #: person does when they think somebody else has the password.
    AuthSession.objects.filter(user=user, revoked_at__isnull=True).update(
        revoked_at=timezone.now()
    )
    return user


def clear_login_lockout(*, phone: str, staff) -> User:
    """Staff lift a lock after checking who is asking."""
    from core.permissions import require_staff_device

    require_staff_device(staff)
    normalized = normalize_or_fail(phone)
    user = User.objects.filter(phone=normalized).first()
    if user is None:
        raise NotFound("No account has that number.")
    user.failed_login_count = 0
    user.failed_login_locked_until = None
    user.save(update_fields=["failed_login_count", "failed_login_locked_until", "updated_at"])
    return user


def _clean_email(email: str) -> str:
    from django.core.exceptions import ValidationError as DjangoValidationError
    from django.core.validators import validate_email

    cleaned = (email or "").strip().lower()
    try:
        validate_email(cleaned)
    except DjangoValidationError as exc:
        raise ValidationFailed(
            "That email address is not valid.", details={"field": "email"}
        ) from exc
    return cleaned


def start_otp(
    *,
    phone: str | None = None,
    email: str | None = None,
    purpose: str,
    request_ip: str | None = None,
) -> OTPCode:
    """Create an OTP and hand it to the provider for its channel."""
    if purpose not in OTPPurpose.values:
        raise ValidationFailed("Unknown verification purpose.", details={"field": "purpose"})

    now = timezone.now()
    if email:
        channel = "email"
        normalized = ""
        address = _clean_email(email)
        lookup = {"email": address, "purpose": purpose, "consumed_at__isnull": True}
    else:
        channel = "sms"
        normalized = normalize_or_fail(phone or "")
        address = ""
        lookup = {"phone": normalized, "purpose": purpose, "consumed_at__isnull": True}

    #: A budget per number, counted from the rows themselves rather than from a
    #: header. The IP throttle next door keys on whatever address the request
    #: claims, so twelve sends with twelve different headers all passed; a
    #: number can only be asked about so many times an hour no matter who asks.
    window_start = now - timedelta(hours=1)
    hourly = int(getattr(settings, "OTP_MAX_PER_HOUR", 5) or 5)
    sent_this_hour = OTPCode.objects.filter(
        created_at__gte=window_start, **({k: v for k, v in lookup.items() if k != "consumed_at"})
    ).count()
    if sent_this_hour >= hourly:
        from core.exceptions import TooManyAttempts

        raise TooManyAttempts(
            "بعتنالك أكواد كتير في ساعة. استنى شوية وجرّب تاني.",
            details={"retry_after_seconds": 3600},
        )

    cooldown = settings.OTP_RESEND_COOLDOWN_SECONDS
    recent = OTPCode.objects.filter(**lookup).order_by("-created_at").first()
    if recent and (now - recent.created_at).total_seconds() < cooldown:
        raise BusinessRuleViolation(
            "A verification code was sent moments ago. Wait before requesting another.",
            code="otp_resend_too_soon",
            details={"retry_after_seconds": int(cooldown - (now - recent.created_at).total_seconds())},
        )

    code = _generate_code()
    otp = OTPCode.objects.create(
        channel=channel,
        phone=normalized,
        email=address,
        code_hash=make_password(code),
        purpose=purpose,
        expires_at=now + timedelta(seconds=settings.OTP_TTL_SECONDS),
        max_attempts=settings.OTP_MAX_ATTEMPTS,
        request_ip=request_ip,
    )
    if channel == "email":
        from apps.accounts.otp import get_email_provider

        get_email_provider().send(email=address, code=code, purpose=purpose)
    else:
        get_otp_provider().send(phone=normalized, code=code, purpose=purpose)
    return otp


def verify_otp(
    *, phone: str | None = None, email: str | None = None, purpose: str, code: str
) -> OTPCode:
    """Consume a valid OTP or raise. Failed attempts are counted.

    A wrong code is counted with a direct UPDATE and then the error is raised.
    This used to run inside one ``@transaction.atomic``, so raising rolled the
    increment back with it: the row never moved past zero, every answer said the
    same number of tries were left, and a code could be guessed without limit.
    Only the successful exchange is a transaction now - that one must be all or
    nothing, since it marks the code used and verifies the account together.
    """
    if email:
        normalized = ""
        address = _clean_email(email)
        lookup = {"email": address, "purpose": purpose}
    else:
        normalized = normalize_or_fail(phone or "")
        address = ""
        lookup = {"phone": normalized, "purpose": purpose}
    otp = OTPCode.objects.filter(**lookup).order_by("-created_at").first()
    if otp is None:
        raise OTPError("No verification code was requested for this number.")
    if otp.is_consumed:
        raise OTPError("This verification code has already been used.")
    if otp.is_expired:
        raise OTPError("This verification code has expired. Request a new one.")
    if otp.attempts >= otp.max_attempts:
        raise OTPError("Too many incorrect attempts. Request a new code.")

    if not check_password(code, otp.code_hash):
        remaining = _count_failed_otp(otp)
        if remaining <= 0:
            raise OTPError(
                "Too many incorrect attempts. Request a new code.",
                details={"attempts_remaining": 0},
            )
        raise OTPError(
            "The verification code is incorrect.",
            details={"attempts_remaining": remaining},
        )

    with transaction.atomic():
        #: Locked only now: two requests with the same right code must not both
        #: verify an account, and the second has to lose the race cleanly.
        otp = OTPCode.objects.select_for_update().get(pk=otp.pk)
        if otp.is_consumed:
            raise OTPError("This verification code has already been used.")
        otp.consumed_at = timezone.now()
        otp.save(update_fields=["consumed_at"])
        _apply_verified_otp(otp, purpose=purpose, email=address, phone=normalized)
    return otp


def _count_failed_otp(otp: OTPCode) -> int:
    """One more wrong code, written where it cannot be rolled back.

    A check constraint keeps ``attempts`` at or below ``max_attempts``, so the
    update stops at the limit instead of writing past it. Returns how many tries
    are left.
    """
    from django.db.models import F

    OTPCode.objects.filter(pk=otp.pk, attempts__lt=F("max_attempts")).update(
        attempts=F("attempts") + 1
    )
    otp.refresh_from_db(fields=["attempts"])
    return max(otp.max_attempts - otp.attempts, 0)


def _apply_verified_otp(otp: OTPCode, *, purpose: str, email: str, phone: str) -> None:
    """Mark the account verified for a code that was just consumed."""
    if purpose not in VERIFYING_PURPOSES:
        return
    if email:
        user = User.objects.filter(email=email).first()
        if user is None:
            raise NotFound("No account exists for this email address.")
        user.email_verified_at = otp.consumed_at
        if not user.phone_verified_at:
            # An email-verified account can still use the marketplace; the
            # phone stays the way the two sides reach each other and is
            # collected before publishing or accepting.
            user.verification_status = VerificationStatus.VERIFIED
        user.save(update_fields=["email_verified_at", "verification_status", "updated_at"])
        if user.verification_status == VerificationStatus.VERIFIED:
            notify_verification(user=user)
        return

    user = User.objects.filter(phone=phone).first()
    if user is None:
        raise NotFound("No account exists for this phone number.")
    user.phone_verified_at = otp.consumed_at
    if user.verification_status == VerificationStatus.UNVERIFIED:
        user.verification_status = VerificationStatus.VERIFIED
    user.save(update_fields=["phone_verified_at", "verification_status", "updated_at"])
    if user.verification_status == VerificationStatus.VERIFIED:
        notify_verification(user=user)


def create_auth_session(
    *, user: User, session_key: str, ip_address: str | None, user_agent: str = ""
) -> AuthSession:
    # A second login in the same browser session reuses the same key, so this
    # must upsert rather than insert.
    session, _ = AuthSession.objects.update_or_create(
        session_key=session_key,
        defaults={
            "user": user,
            "ip_address": ip_address,
            "user_agent": (user_agent or "")[:300],
            "revoked_at": None,
        },
    )
    return session


def revoke_auth_session(*, session_key: str) -> int:
    if not session_key:
        return 0
    return AuthSession.objects.filter(session_key=session_key, revoked_at__isnull=True).update(
        revoked_at=timezone.now()
    )


def touch_auth_session(*, session_key: str) -> None:
    if not session_key:
        return
    AuthSession.objects.filter(session_key=session_key, revoked_at__isnull=True).update(
        last_seen_at=timezone.now()
    )


TOTP_CHALLENGE_SALT = "3lmashy.totp.challenge"
TOTP_CHALLENGE_MAX_AGE = 300
#: How many wrong second-factor codes one sign-in gets before it must start over.
TOTP_CHALLENGE_MAX_ATTEMPTS = 5


def totp_challenge(user) -> str:
    """A short-lived token that says "password already accepted", once.

    The token carries the row's id, and the row is what makes it single-use:
    a challenge that has been exchanged cannot be exchanged again, and the
    guesses against it are counted on the same row.
    """
    from django.core import signing

    from apps.accounts.models import TotpChallenge

    #: Sign-ins that were never finished are litter, not history.
    TotpChallenge.objects.filter(
        created_at__lt=timezone.now() - timedelta(days=1)
    ).delete()
    challenge = TotpChallenge.objects.create(
        user=user, max_attempts=TOTP_CHALLENGE_MAX_ATTEMPTS
    )
    return signing.dumps(
        {"uid": user.pk, "cid": str(challenge.pk)}, salt=TOTP_CHALLENGE_SALT
    )


def read_totp_challenge(token: str):
    """Resolve a challenge token to ``(user, challenge)``, or refuse it.

    Answers nothing about the state of the sign-in to the caller: an expired,
    forged, used or exhausted challenge all end the same way, with the password
    asked for again.
    """
    from django.contrib.auth import get_user_model
    from django.core import signing

    from apps.accounts.models import TotpChallenge
    from core.exceptions import AuthenticationRequired

    try:
        payload = signing.loads(token, salt=TOTP_CHALLENGE_SALT, max_age=TOTP_CHALLENGE_MAX_AGE)
    except signing.SignatureExpired as exc:
        raise AuthenticationRequired(
            "That sign-in took too long. Enter your password again.",
            code="totp_challenge_expired",
        ) from exc
    except signing.BadSignature as exc:
        raise AuthenticationRequired("Sign in again.", code="totp_challenge_invalid") from exc

    user = get_user_model().objects.filter(pk=payload.get("uid"), is_active=True).first()
    if user is None:
        raise AuthenticationRequired("Sign in again.", code="totp_challenge_invalid")

    challenge = TotpChallenge.objects.filter(
        pk=payload.get("cid"), user=user
    ).first()
    if challenge is None:
        raise AuthenticationRequired("Sign in again.", code="totp_challenge_invalid")
    if challenge.is_consumed:
        #: The second sign-in with one challenge used to work. It does not now.
        raise AuthenticationRequired(
            "This sign-in was already used. Enter your password again.",
            code="totp_challenge_used",
        )
    if challenge.attempts >= challenge.max_attempts:
        raise TooManyAttempts(
            "محاولات كتير غلط. ادخل بكلمة السر تاني.",
            details={"retry_after_seconds": TOTP_CHALLENGE_MAX_AGE},
        )
    return user, challenge


def count_failed_totp_challenge(challenge) -> int:
    """One more wrong code on this sign-in. Returns how many tries are left."""
    from django.db.models import F

    from apps.accounts.models import TotpChallenge

    TotpChallenge.objects.filter(
        pk=challenge.pk, attempts__lt=F("max_attempts")
    ).update(attempts=F("attempts") + 1)
    challenge.refresh_from_db(fields=["attempts"])
    return max(challenge.max_attempts - challenge.attempts, 0)


def consume_totp_challenge(challenge) -> None:
    """Spend the challenge. Only one caller can ever win this."""
    from apps.accounts.models import TotpChallenge

    spent = TotpChallenge.objects.filter(pk=challenge.pk, consumed_at__isnull=True).update(
        consumed_at=timezone.now()
    )
    if not spent:
        from core.exceptions import AuthenticationRequired

        raise AuthenticationRequired(
            "This sign-in was already used. Enter your password again.",
            code="totp_challenge_used",
        )
    challenge.consumed_at = timezone.now()


# ---------------------------------------------------------------------------
# Adding a phone to an account that arrived without one
# ---------------------------------------------------------------------------


@transaction.atomic
def start_phone_add(*, user, phone: str, request_ip: str | None = None):
    """Ask the account's verified email to confirm a number being added.

    There is no SMS provider, so the code goes to the email we already trust.
    That proves the account, not the SIM, and the interface says so rather than
    claiming the number itself was verified.
    """
    normalized = normalize_or_fail(phone)
    if User.objects.filter(phone=normalized).exclude(pk=user.pk).exists():
        raise ValidationFailed(
            "That number is already on another account.", details={"field": "phone"}
        )
    if not user.email:
        raise ValidationFailed(
            "Add an email address first, so we have somewhere to send the code.",
            details={"field": "email"},
        )
    return start_otp(email=user.email, purpose=OTPPurpose.PHONE_ADD, request_ip=request_ip)


@transaction.atomic
def confirm_phone_add(*, user, phone: str, code: str):
    normalized = normalize_or_fail(phone)
    if User.objects.filter(phone=normalized).exclude(pk=user.pk).exists():
        raise ValidationFailed(
            "That number is already on another account.", details={"field": "phone"}
        )
    verify_otp(email=user.email, purpose=OTPPurpose.PHONE_ADD, code=code)
    user.phone = normalized
    user.save(update_fields=["phone", "updated_at"])
    return user
