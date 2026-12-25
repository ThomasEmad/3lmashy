"""User manager with phone-based identity."""

from __future__ import annotations

from django.contrib.auth.models import BaseUserManager

from apps.accounts.phones import normalize_phone
from core.statuses import StaffRole, UserRole, VerificationStatus


class UserManager(BaseUserManager):
    use_in_migrations = True

    def _prepare(self, phone: str, **extra):
        extra.setdefault("verification_status", VerificationStatus.UNVERIFIED)
        return {"phone": normalize_phone(phone), **extra}

    def create_user(self, phone: str, password: str | None = None, **extra):
        if not phone:
            raise ValueError("A phone number is required.")
        user = self.model(**self._prepare(phone, **extra))
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_superuser(self, phone: str, password: str | None = None, **extra):
        extra.setdefault("role", UserRole.STAFF)
        extra.setdefault("staff_role", StaffRole.SUPER_ADMIN)
        extra.setdefault("is_staff", True)
        extra.setdefault("is_superuser", True)
        extra.setdefault("verification_status", VerificationStatus.VERIFIED)
        return self.create_user(phone, password, **extra)
