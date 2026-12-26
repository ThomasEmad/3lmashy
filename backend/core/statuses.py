"""Domain enumerations shared by models, the state machine and services.

These live outside any app so the state machine never has to import a model
module (and so no import cycles appear between apps).
"""

from __future__ import annotations

from django.db import models


class UserRole(models.TextChoices):
    CUSTOMER = "CUSTOMER", "Customer"
    EXECUTOR = "EXECUTOR", "Executor"
    STAFF = "STAFF", "Staff"


class StaffRole(models.TextChoices):
    SUPER_ADMIN = "SUPER_ADMIN", "Super administrator"
    OPERATIONS_MANAGER = "OPERATIONS_MANAGER", "Operations manager"
    SUPPORT_AGENT = "SUPPORT_AGENT", "Customer support agent"
    TRUST_SAFETY = "TRUST_SAFETY", "Trust and safety officer"
    FINANCE = "FINANCE", "Financial operations officer"
    DISPUTE_OFFICER = "DISPUTE_OFFICER", "Dispute resolution officer"
    SERVICE_MANAGER = "SERVICE_MANAGER", "Service manager"
    ANALYST = "ANALYST", "Analyst (read only)"


class VerificationStatus(models.TextChoices):
    UNVERIFIED = "UNVERIFIED", "Unverified"
    PENDING = "PENDING", "Verification pending"
    VERIFIED = "VERIFIED", "Verified"
    RESTRICTED = "RESTRICTED", "Restricted"
    SUSPENDED = "SUSPENDED", "Suspended"
    UNDER_REVIEW = "UNDER_REVIEW", "Under review"


class OTPPurpose(models.TextChoices):
    REGISTRATION = "REGISTRATION", "Registration"
    LOGIN = "LOGIN", "Login"
    PASSWORD_RESET = "PASSWORD_RESET", "Password reset"
    PICKUP_CONFIRMATION = "PICKUP_CONFIRMATION", "Pickup confirmation"
    DELIVERY_CONFIRMATION = "DELIVERY_CONFIRMATION", "Delivery confirmation"
    PHONE_ADD = "PHONE_ADD", "Add a phone number"


class TaskStatus(models.TextChoices):
    CREATED = "CREATED", "Created"
    PUBLISHED = "PUBLISHED", "Published"
    RECEIVING_OFFERS = "RECEIVING_OFFERS", "Receiving offers"
    OFFER_SELECTED = "OFFER_SELECTED", "Offer selected"
    ACCEPTED = "ACCEPTED", "Accepted"
    GOING_TO_PICKUP = "GOING_TO_PICKUP", "Going to pickup"
    PICKED_UP = "PICKED_UP", "Picked up"
    IN_TRANSIT = "IN_TRANSIT", "In transit"
    DELIVERED = "DELIVERED", "Delivered"
    COMPLETED = "COMPLETED", "Completed"
    CANCELLED = "CANCELLED", "Cancelled"
    EXPIRED = "EXPIRED", "Expired"
    DISPUTED = "DISPUTED", "Disputed"
    INTERVENTION_REQUIRED = "INTERVENTION_REQUIRED", "Intervention required"
    FRAUD_REVIEW = "FRAUD_REVIEW", "Fraud review"
    FAILED_DELIVERY = "FAILED_DELIVERY", "Failed delivery"


class OfferStatus(models.TextChoices):
    PENDING = "PENDING", "Pending"
    ACCEPTED = "ACCEPTED", "Accepted"
    REJECTED = "REJECTED", "Rejected"
    WITHDRAWN = "WITHDRAWN", "Withdrawn"
    EXPIRED = "EXPIRED", "Expired"


class LedgerAccount(models.TextChoices):
    CUSTOMER = "CUSTOMER", "Customer"
    EXECUTOR = "EXECUTOR", "Executor"
    PLATFORM = "PLATFORM", "Platform"
    PAYMENT_PROVIDER = "PAYMENT_PROVIDER", "Payment provider"


class LedgerDirection(models.TextChoices):
    DEBIT = "DEBIT", "Debit"
    CREDIT = "CREDIT", "Credit"


class LedgerKind(models.TextChoices):
    CUSTOMER_PAYMENT = "CUSTOMER_PAYMENT", "Customer payment"
    SECURITY_DEPOSIT = "SECURITY_DEPOSIT", "Security deposit"
    EXECUTOR_COMPENSATION = "EXECUTOR_COMPENSATION", "Executor compensation"
    PLATFORM_COMMISSION = "PLATFORM_COMMISSION", "Platform commission"
    REFUND = "REFUND", "Refund"
    COMPENSATION_CLAIM = "COMPENSATION_CLAIM", "Compensation claim"
    PROVIDER_FEE = "PROVIDER_FEE", "Payment provider fee"
    ADJUSTMENT = "ADJUSTMENT", "Financial adjustment"
    REIMBURSEMENT = "REIMBURSEMENT", "Purchase reimbursement"


class WeightClass(models.TextChoices):
    """Weight bands, in kilograms, as the owner set them.

    صغير up to 5 kg, متوسط 5 to 12, تقيل 12 to 20. Each band is half-open so a
    boundary weight lands in exactly one. Anything over 20 kg is not refused: it
    becomes a custom request, priced on the weight the customer entered.
    """

    SMALL = "SMALL", "Small"
    MEDIUM = "MEDIUM", "Medium"
    HEAVY = "HEAVY", "Heavy"
    CUSTOM = "CUSTOM", "Custom request"


#: Upper bound of each band in kilograms, exclusive, except the last.
WEIGHT_BANDS = (
    (WeightClass.SMALL, 5),
    (WeightClass.MEDIUM, 12),
    (WeightClass.HEAVY, 20),
)

#: Above this the errand stops being a standard task and becomes a custom one.
CUSTOM_WEIGHT_OVER_KG = 20


def weight_class_for(kg) -> str:
    """The band for a weight. Over the last band it is a custom request."""
    from decimal import Decimal

    value = Decimal(str(kg))
    if value < 0:
        raise ValueError("weight cannot be negative")
    for band, upper in WEIGHT_BANDS:
        if value < upper:
            return band
    if value <= CUSTOM_WEIGHT_OVER_KG:
        return WeightClass.HEAVY
    return WeightClass.CUSTOM


class SizeClass(models.TextChoices):
    """How much room the thing takes (PRD 8 pricing)."""

    SMALL = "SMALL", "Small"
    MEDIUM = "MEDIUM", "Medium"
    LARGE = "LARGE", "Large"


class TripStatus(models.TextChoices):
    PLANNED = "PLANNED", "Planned"
    ACTIVE = "ACTIVE", "Active"
    COMPLETED = "COMPLETED", "Completed"
    CANCELLED = "CANCELLED", "Cancelled"


class WalletEntryKind(models.TextChoices):
    """What moved the money.

    An earning is what the trip paid; the commission is what the site took out
    of it, stored as its own negative row so the wallet's balance is a sum
    anybody can check and the subtraction a person sees is the one that moved
    his money.
    """

    EARNING = "EARNING", "Earning"
    COMMISSION = "COMMISSION", "Site commission"
    WITHDRAWAL_HOLD = "WITHDRAWAL_HOLD", "Withdrawal held"
    WITHDRAWAL_PAID = "WITHDRAWAL_PAID", "Withdrawal paid"
    REFUND = "REFUND", "Refund"


class EscrowState(models.TextChoices):
    """Where the customer's money is, in the platform's hands.

    AWAITING: nothing paid yet. CLAIMED: the customer says he transferred it and
    gave a reference. HELD: staff confirmed the transfer arrived. RELEASED: the
    executor's money is his. REFUNDED: it went back to the customer.
    """

    AWAITING = "AWAITING", "Awaiting payment"
    CLAIMED = "CLAIMED", "Customer says he paid"
    HELD = "HELD", "Held by the platform"
    RELEASED = "RELEASED", "Released to the executor"
    REFUNDED = "REFUNDED", "Refunded to the customer"


class WithdrawalState(models.TextChoices):
    """A withdrawal from a wallet, from the ask to the transfer.

    REQUESTED holds the money at once, so the same pound cannot be asked for
    twice. PAID is the record that the platform transferred it, with the
    reference from its own InstaPay app. REJECTED puts the money back.
    """

    REQUESTED = "REQUESTED", "Requested"
    PAID = "PAID", "Paid out"
    REJECTED = "REJECTED", "Rejected"


class DisputeCategory(models.TextChoices):
    MISSING_ITEM = "MISSING_ITEM", "Missing item"
    DAMAGED_ITEM = "DAMAGED_ITEM", "Damaged item"
    INCORRECT_PURCHASE = "INCORRECT_PURCHASE", "Incorrect purchase"
    FAILED_DELIVERY = "FAILED_DELIVERY", "Failed delivery"
    UNAUTHORIZED_SPENDING = "UNAUTHORIZED_SPENDING", "Unauthorized spending"
    DELAYED_EXECUTION = "DELAYED_EXECUTION", "Delayed execution"
    MISCONDUCT = "MISCONDUCT", "Misconduct"
    SUSPECTED_FRAUD = "SUSPECTED_FRAUD", "Suspected fraud"


class DisputeStatus(models.TextChoices):
    OPEN = "OPEN", "Open"
    INVESTIGATING = "INVESTIGATING", "Investigating"
    RESOLVED = "RESOLVED", "Resolved"
    REJECTED = "REJECTED", "Rejected"
    APPEALED = "APPEALED", "Appealed"


class EvidenceKind(models.TextChoices):
    PURCHASE_RECEIPT = "PURCHASE_RECEIPT", "Purchase receipt"
    PICKUP_PHOTO = "PICKUP_PHOTO", "Pickup photo"
    DELIVERY_PHOTO = "DELIVERY_PHOTO", "Delivery photo"
    CUSTOMER_APPROVAL = "CUSTOMER_APPROVAL", "Customer approval"
    OTHER = "OTHER", "Other"


class NotificationKind(models.TextChoices):
    ACCOUNT_VERIFICATION = "ACCOUNT_VERIFICATION", "Account verification"
    TASK_STATUS_CHANGED = "TASK_STATUS_CHANGED", "Task status changed"
    NEW_OFFER = "NEW_OFFER", "New offer"
    OFFER_ACCEPTED = "OFFER_ACCEPTED", "Offer accepted"
    SECURITY_ALERT = "SECURITY_ALERT", "Security alert"
