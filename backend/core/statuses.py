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


class TripStatus(models.TextChoices):
    PLANNED = "PLANNED", "Planned"
    ACTIVE = "ACTIVE", "Active"
    COMPLETED = "COMPLETED", "Completed"
    CANCELLED = "CANCELLED", "Cancelled"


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
