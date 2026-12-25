"""Role guards for the API layer.

Service functions apply the same rules again; the permission class is the first
gate, not the only one.
"""

from __future__ import annotations

from rest_framework.permissions import BasePermission

from core.exceptions import AuthenticationRequired, RoleNotAllowed
from core.statuses import UserRole


class IsCustomer(BasePermission):
    message = "Only customer accounts can do this."

    def has_permission(self, request, view) -> bool:
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.role == UserRole.CUSTOMER
        )


class IsExecutor(BasePermission):
    message = "Only executor accounts can do this."

    def has_permission(self, request, view) -> bool:
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.role == UserRole.EXECUTOR
        )


class IsStaffMember(BasePermission):
    message = "Staff access only."

    def has_permission(self, request, view) -> bool:
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.role == UserRole.STAFF
        )


def require_role(user, *roles: str) -> None:
    """Service-layer guard: raise unless *user* holds one of *roles*."""
    if user is None or not getattr(user, "is_authenticated", False):
        raise AuthenticationRequired()
    if user.role not in roles:
        raise RoleNotAllowed(details={"required_roles": list(roles), "actual_role": user.role})
