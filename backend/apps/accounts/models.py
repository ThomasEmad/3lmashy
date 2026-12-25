"""User, authentication session and OTP models."""

from __future__ import annotations

from django.contrib.auth.models import AbstractBaseUser, PermissionsMixin
from django.db import models
from django.db.models import Q
from django.utils import timezone

from apps.accounts.managers import UserManager
from core.statuses import OTPPurpose, StaffRole, UserRole, VerificationStatus


class User(AbstractBaseUser, PermissionsMixin):
    """A platform account.

    ``role`` is the single primary role. The PRD allows any eligible user to
    request a task and to execute tasks; stage 1 keeps one role per account and
    documents the upgrade path in DECISIONS.md.
    """

    phone = models.CharField(max_length=20, unique=True)
    name = models.CharField(max_length=150)
    role = models.CharField(max_length=16, choices=UserRole.choices, default=UserRole.CUSTOMER)
    staff_role = models.CharField(max_length=32, choices=StaffRole.choices, blank=True)
    verification_status = models.CharField(
        max_length=16, choices=VerificationStatus.choices, default=VerificationStatus.UNVERIFIED
    )
    phone_verified_at = models.DateTimeField(null=True, blank=True)
    risk_score = models.PositiveSmallIntegerField(default=0)

    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)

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
    """A one-time code, stored only as a hash."""

    phone = models.CharField(max_length=20)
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
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(attempts__lte=models.F("max_attempts")),
                name="otp_attempts_within_max",
            ),
        ]

    def __str__(self) -> str:  # pragma: no cover - representation only
        return f"OTP {self.purpose} for {self.phone}"

    @property
    def is_expired(self) -> bool:
        return timezone.now() >= self.expires_at

    @property
    def is_consumed(self) -> bool:
        return self.consumed_at is not None
