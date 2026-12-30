"""User, authentication session and OTP models."""

from __future__ import annotations

import uuid

from django.contrib.auth.models import AbstractBaseUser, PermissionsMixin
from django.db import models
from django.db.models import Q
from django.utils import timezone
from django.conf import settings

from apps.accounts.managers import UserManager
from core.statuses import OTPPurpose, StaffRole, UserRole, VerificationStatus


class User(AbstractBaseUser, PermissionsMixin):
    """A platform account.

    ``role`` is the single primary role. The PRD allows any eligible user to
    request a task and to execute tasks; stage 1 keeps one role per account and
    documents the upgrade path in DECISIONS.md.
    """

    # A Google account can exist before it has a number: browsing the map needs
    # no phone. Posting a task or taking one does, and that gate lives there.
    phone = models.CharField(max_length=20, unique=True, null=True, blank=True)
    # Optional until the account is linked to one: Google Sign-In supplies a
    # verified address, and the email channel needs somewhere to send a code.
    email = models.EmailField(blank=True, null=True, unique=True)
    email_verified_at = models.DateTimeField(null=True, blank=True)
    # The Google account this login is bound to, once someone signs in with it.
    google_sub = models.CharField(max_length=64, blank=True, null=True, unique=True)
    name = models.CharField(max_length=150)
    role = models.CharField(max_length=16, choices=UserRole.choices, default=UserRole.CUSTOMER)
    staff_role = models.CharField(max_length=32, choices=StaffRole.choices, blank=True)
    verification_status = models.CharField(
        max_length=16, choices=VerificationStatus.choices, default=VerificationStatus.UNVERIFIED
    )
    phone_verified_at = models.DateTimeField(null=True, blank=True)
    risk_score = models.PositiveSmallIntegerField(default=0)
    #: The InstaPay address he wants his money sent to, saved once. The platform
    #: transfers from its own app by hand, so this is where a person says where.
    instapay_address = models.CharField(max_length=120, blank=True)

    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)

    #: Wrong passwords typed at this account since the last good sign-in.
    #: Counted here, on the account, and not in the rate limiter: the limiter's
    #: counters live in the process's memory, so on a free instance a restart or
    #: a second worker starts them at zero and a guessing script never sees a
    #: refusal. A number in the row is the same for every process.
    failed_login_count = models.PositiveSmallIntegerField(default=0)
    #: While this is in the future the account refuses sign-in attempts at all.
    failed_login_locked_until = models.DateTimeField(null=True, blank=True)

    created_at = models.DateTimeField(default=timezone.now, editable=False)
    updated_at = models.DateTimeField(auto_now=True)

    objects = UserManager()

    USERNAME_FIELD = "phone"
    REQUIRED_FIELDS = ["name"]

    class Meta:
        db_table = "accounts_user"
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=Q(risk_score__gte=0, risk_score__lte=100),
                name="user_risk_score_range",
            ),
            models.CheckConstraint(
                condition=~Q(role=UserRole.STAFF) | ~Q(staff_role=""),
                name="user_staff_requires_staff_role",
            ),
        ]
        indexes = [
            models.Index(fields=["role", "verification_status"], name="user_role_verif_idx"),
        ]

    def __str__(self) -> str:  # pragma: no cover - representation only
        return f"{self.name} ({self.phone})"

    @property
    def is_customer(self) -> bool:
        return self.role == UserRole.CUSTOMER

    @property
    def is_executor(self) -> bool:
        return self.role == UserRole.EXECUTOR

    @property
    def is_staff_member(self) -> bool:
        return self.role == UserRole.STAFF

    @property
    def is_phone_verified(self) -> bool:
        return self.phone_verified_at is not None


class AuthSession(models.Model):
    """An authentication session record.

    Django's session framework carries the cookie; this row makes sessions
    auditable and revocable (logout, suspicious activity).
    """

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="auth_sessions")
    session_key = models.CharField(max_length=64, unique=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(default=timezone.now, editable=False)
    last_seen_at = models.DateTimeField(default=timezone.now)
    revoked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "accounts_auth_session"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["user", "revoked_at"], name="auth_session_user_idx"),
        ]

    @property
    def is_active(self) -> bool:
        return self.revoked_at is None


class OTPCode(models.Model):
    """A one-time code, stored only as a hash.

    A code is delivered over exactly one channel: ``sms`` to a phone number or
    ``email`` to an address. Both columns exist on every row so the same table
    serves either route without a second model.
    """

    channel = models.CharField(max_length=10, default="sms")
    phone = models.CharField(max_length=20, blank=True, default="")
    email = models.EmailField(blank=True, default="")
    code_hash = models.CharField(max_length=128)
    purpose = models.CharField(max_length=32, choices=OTPPurpose.choices)
    expires_at = models.DateTimeField()
    attempts = models.PositiveSmallIntegerField(default=0)
    max_attempts = models.PositiveSmallIntegerField(default=5)
    consumed_at = models.DateTimeField(null=True, blank=True)
    request_ip = models.GenericIPAddressField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now, editable=False)

    class Meta:
        db_table = "accounts_otp_code"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["phone", "purpose", "created_at"], name="otp_lookup_idx"),
            models.Index(fields=["email", "purpose", "created_at"], name="otp_email_lookup_idx"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(attempts__lte=models.F("max_attempts")),
                name="otp_attempts_within_max",
            ),
        ]

    def __str__(self) -> str:  # pragma: no cover - representation only
        return f"OTP {self.purpose} for {self.email or self.phone}"

    @property
    def is_expired(self) -> bool:
        return timezone.now() >= self.expires_at

    @property
    def is_consumed(self) -> bool:
        return self.consumed_at is not None

class TotpChallenge(models.Model):
    """One sign-in that cleared the password and is waiting for its second step.

    The challenge used to be a signed token holding nothing but the user id, so
    it was replayable: the same challenge minted a second session, and wrong
    codes against it were never counted. A row here makes it one-shot and gives
    the guesses a place to be counted.
    """

    id = models.UUIDField(primary_key=True, editable=False, default=uuid.uuid4)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="totp_challenges"
    )
    attempts = models.PositiveSmallIntegerField(default=0)
    max_attempts = models.PositiveSmallIntegerField(default=5)
    consumed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now, editable=False)

    class Meta:
        db_table = "accounts_totp_challenge"
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["user", "created_at"], name="totp_challenge_user_idx")]
        constraints = [
            models.CheckConstraint(
                condition=Q(attempts__lte=models.F("max_attempts")),
                name="totp_challenge_attempts_within_max",
            ),
        ]

    def __str__(self) -> str:  # pragma: no cover - representation only
        return f"TOTP challenge for {self.user_id}"

    @property
    def is_consumed(self) -> bool:
        return self.consumed_at is not None


class TOTPDevice(models.Model):
    """A confirmed authenticator device for one account.

    The shared secret is encrypted, never returned by the API after enrolment,
    and the last accepted step is stored so the same code cannot be used twice.
    Recovery codes are stored only as hashes and are consumed one at a time.
    """

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="totp_device"
    )
    secret_encrypted = models.TextField()
    confirmed_at = models.DateTimeField(null=True, blank=True)
    last_used_step = models.BigIntegerField(default=0)
    recovery_codes = models.JSONField(default=list, blank=True)
    failed_attempts = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "TOTP device"

    def __str__(self) -> str:  # pragma: no cover - admin convenience
        return f"TOTP for {self.user_id}"

    @property
    def is_active(self) -> bool:
        return self.confirmed_at is not None

    @property
    def secret(self) -> str:
        from core.crypto import decrypt

        return decrypt(self.secret_encrypted)

    def set_secret(self, secret: str) -> None:
        from core.crypto import encrypt

        self.secret_encrypted = encrypt(secret)

    def verify(self, code: str, *, moment: float | None = None) -> bool:
        """Check a code, remember the step, and count failures."""
        from apps.accounts import totp

        step = totp.verify(
            self.secret, code, last_used_step=self.last_used_step, moment=moment
        )
        if step is None:
            self.failed_attempts += 1
            self.save(update_fields=["failed_attempts", "updated_at"])
            return False
        self.last_used_step = step
        self.failed_attempts = 0
        self.save(update_fields=["last_used_step", "failed_attempts", "updated_at"])
        return True

    def consume_recovery_code(self, code: str) -> bool:
        from apps.accounts import totp

        digest = totp.hash_recovery_code(code)
        if digest not in self.recovery_codes:
            return False
        remaining = [item for item in self.recovery_codes if item != digest]
        self.recovery_codes = remaining
        self.save(update_fields=["recovery_codes", "updated_at"])
        return True



class LoginAttempt(models.Model):
    """One failed sign-in, from an address rather than an account.

    The account lock stops a password being guessed for one number, but on its
    own it lets anybody shut a known account for fifteen minutes from anywhere.
    Counting the misses per address as well slows the attacker down instead, and
    leaves the owner's own door open.
    """

    ip_address = models.GenericIPAddressField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now, editable=False)

    class Meta:
        db_table = "accounts_login_attempt"
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["ip_address", "created_at"], name="login_attempt_ip_idx")]


class SavedAddress(models.Model):
    """A place someone uses more than once.

    Publishing asks for a pickup and a destination every time, and most people
    have two or three places they actually mean: home, work, the shop. Saved
    addresses turn that into one tap.
    """

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="saved_addresses"
    )
    label = models.CharField(max_length=40)
    address = models.CharField(max_length=300)
    lat = models.DecimalField(max_digits=9, decimal_places=6)
    lng = models.DecimalField(max_digits=9, decimal_places=6)
    created_at = models.DateTimeField(default=timezone.now, editable=False)

    class Meta:
        db_table = "saved_address"
        ordering = ["-created_at", "-id"]
        constraints = [
            models.UniqueConstraint(fields=["user", "label"], name="saved_address_unique_label"),
        ]
        indexes = [models.Index(fields=["user", "created_at"], name="saved_address_user_idx")]

    def __str__(self) -> str:  # pragma: no cover - representation only
        return f"{self.label} ({self.user_id})"
