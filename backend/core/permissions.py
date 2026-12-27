"""Role guards for the API layer.

Service functions apply the same rules again; the permission class is the first
gate, not the only one.
"""

from __future__ import annotations

from rest_framework.permissions import BasePermission

from core.exceptions import AuthenticationRequired, RoleNotAllowed, TotpRequired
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
    """Staff only, and only with a confirmed authenticator device.

    Two-factor is mandatory for staff. The check lives here, on the server, so a
    staff account without a device is refused every staff endpoint however the
    request arrives - not merely hidden from in the interface.
    """

    message = "Staff access only."

    def has_permission(self, request, view) -> bool:
        user = request.user
        if not (user and user.is_authenticated and user.role == UserRole.STAFF):
            return False
        device = getattr(user, "totp_device", None)
        if device is None or not device.is_active:
            raise TotpRequired(
                "Staff accounts must confirm an authenticator app before using staff tools.",
                details={"enrol_path": "/api/v1/auth/totp/enroll/"},
            )
        return True


def require_staff_device(user) -> None:
    """Staff only, with a confirmed authenticator, checked where the action is.

    The permission class guards an endpoint; this guards the service, so the
    same rule holds for every caller - a management command, a new view, a
    console - and not only for the ones that remembered to ask for it. The red
    team's staff account without a device could confirm a transfer, release
    escrow and resolve a dispute because the check was ``role == STAFF`` and
    nothing else.
    """
    if user is None or not getattr(user, "is_authenticated", False):
        raise AuthenticationRequired()
    if user.role != UserRole.STAFF:
        raise RoleNotAllowed(details={"required_roles": [UserRole.STAFF]})
    device = getattr(user, "totp_device", None)
    if device is None or not device.is_active:
        raise TotpRequired(
            "Staff accounts must confirm an authenticator app before moving money or closing a dispute.",
            details={"enrol_path": "/api/v1/auth/totp/enroll/"},
        )


def require_role(user, *roles: str) -> None:
    """Service-layer guard: raise unless *user* holds one of *roles*."""
    if user is None or not getattr(user, "is_authenticated", False):
        raise AuthenticationRequired()
    if user.role not in roles:
        raise RoleNotAllowed(details={"required_roles": list(roles), "actual_role": user.role})
