"""Database-level integrity: constraints, append-only tables, migrations."""

from __future__ import annotations

import pytest
from django.conf import settings
from django.core.management import call_command
from django.db import DatabaseError, IntegrityError, transaction

from apps.audit.models import AuditLog
from apps.ledger.models import LedgerEntry
from apps.marketplace import models as marketplace_models
from apps.marketplace.models import Task
from tests.factories import CategoryFactory, UserFactory

pytestmark = pytest.mark.django_db


def test_order_limit_is_the_same_in_settings_and_database():
    assert settings.MAX_ORDER_VALUE_PIASTERS == 100_000
    assert marketplace_models.MAX_ORDER_VALUE_PIASTERS == 100_000


def test_database_rejects_an_order_value_above_the_limit():
    category = CategoryFactory()
    customer = UserFactory()
    with pytest.raises(IntegrityError):
        Task.objects.create(
            customer=customer,
            category=category,
            title="تجاوز الحد",
            pickup_address="شارع الجيش",
            budget_piasters=100_000,
            approved_purchase_amount_piasters=1,
            commission_piasters=0,
            service_fee_piasters=0,
            order_value_piasters=100_001,
        )


def test_database_rejects_inconsistent_order_value():
    with pytest.raises(IntegrityError):
        Task.objects.create(
            customer=UserFactory(),
            category=CategoryFactory(),
            title="حساب غلط",
            pickup_address="شارع الجيش",
            budget_piasters=5000,
            approved_purchase_amount_piasters=0,
            commission_piasters=0,
            service_fee_piasters=0,
            order_value_piasters=6000,
        )


def test_staff_account_requires_a_staff_role():
    with pytest.raises(IntegrityError):
        UserFactory(role="STAFF", staff_role="")


def test_ledger_is_append_only():
    entry = LedgerEntry.objects.create(
        account="CUSTOMER", direction="DEBIT", amount_piasters=5000, kind="CUSTOMER_PAYMENT"
    )

    with pytest.raises(DatabaseError):
        with transaction.atomic():
            LedgerEntry.objects.filter(pk=entry.pk).update(amount_piasters=1)

    with pytest.raises(DatabaseError):
        with transaction.atomic():
            LedgerEntry.objects.filter(pk=entry.pk).delete()

    assert LedgerEntry.objects.filter(pk=entry.pk, amount_piasters=5000).exists()


def test_audit_log_is_append_only():
    entry = AuditLog.objects.create(action="test.action", entity_type="Test")

    with pytest.raises(DatabaseError):
        with transaction.atomic():
            AuditLog.objects.filter(pk=entry.pk).update(action="tampered")

    with pytest.raises(DatabaseError):
        with transaction.atomic():
            AuditLog.objects.filter(pk=entry.pk).delete()


def test_no_model_change_is_missing_a_migration():
    try:
        call_command("makemigrations", "--check", "--dry-run", verbosity=0)
    except SystemExit as exc:  # pragma: no cover - only on drift
        pytest.fail(f"Model changes are not captured in a migration (exit {exc.code}).")
