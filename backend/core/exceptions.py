"""Domain exceptions.

They carry a stable machine-readable ``code`` and an HTTP status so the API
layer can translate them without the service layer importing DRF.
"""

from __future__ import annotations

from typing import Any


class DomainError(Exception):
    code = "domain_error"
    status_code = 400
    default_message = "The request could not be completed."

    def __init__(
        self,
        message: str | None = None,
        *,
        code: str | None = None,
        status_code: int | None = None,
        details: dict[str, Any] | None = None,
    ) -> None:
        self.message = message or self.default_message
        if code is not None:
            self.code = code
        if status_code is not None:
            self.status_code = status_code
        self.details = details or {}
        super().__init__(self.message)


class ValidationFailed(DomainError):
    code = "validation_error"
    status_code = 400
    default_message = "The submitted data is not valid."


class InvalidTransition(DomainError):
    code = "invalid_transition"
    status_code = 409
    default_message = "That status change is not allowed."


class OrderValueExceeded(DomainError):
    code = "order_value_exceeded"
    status_code = 422
    default_message = "The task's total value exceeds the platform limit."


class BusinessRuleViolation(DomainError):
    code = "business_rule_violation"
    status_code = 422
    default_message = "A business rule prevents this action."


class VerificationChannelUnavailable(DomainError):
    """No delivery channel is configured, so no code can be sent."""

    code = "verification_channel_unavailable"
    status_code = 503
    default_message = (
        "No verification channel is configured, so no code can be delivered right now."
    )


class TotpRequired(DomainError):
    """The account must confirm an authenticator code before it can continue."""

    code = "totp_required"
    status_code = 403
    default_message = "Confirm your authenticator code to continue."


class RoleNotAllowed(DomainError):
    code = "forbidden_role"
    status_code = 403
    default_message = "Your account is not allowed to perform this action."


class ResourceConflict(DomainError):
    code = "conflict"
    status_code = 409
    default_message = "The resource changed while this request was being processed."


class NotFound(DomainError):
    code = "not_found"
    status_code = 404
    default_message = "The requested resource does not exist."


class AuthenticationRequired(DomainError):
    code = "authentication_required"
    status_code = 401
    default_message = "Authentication is required."


class InvalidCredentials(DomainError):
    code = "invalid_credentials"
    status_code = 401
    default_message = "The phone number or password is incorrect."


class TooManyAttempts(DomainError):
    """Too many tries at a secret, so the account is resting for a while.

    429 rather than 401: the password may well be right by now, and the answer
    has to tell the person that waiting is the next step, not retyping.
    """

    code = "too_many_attempts"
    status_code = 429
    default_message = "Too many attempts. Try again later."


class OTPError(DomainError):
    code = "otp_invalid"
    status_code = 400
    default_message = "The verification code is not valid."
