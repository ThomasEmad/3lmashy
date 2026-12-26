"""Withdrawals: asking holds the money, so it cannot be asked for twice."""

from __future__ import annotations

import pytest
from rest_framework.test import APIClient

from apps.marketplace.models import WalletEntry, Withdrawal
from apps.marketplace.wallet import wallet_balance
from apps.marketplace.withdrawals import (
    mark_withdrawal_paid,
    reject_withdrawal,
    request_withdrawal,
)
from core.exceptions import BusinessRuleViolation, RoleNotAllowed, ValidationFailed
from core.statuses import WalletEntryKind, WithdrawalState
from tests.factories import ExecutorFactory, StaffFactory, UserFactory


@pytest.fixture
def funded(seeded):
    """An executor with 45.00 in his wallet, written the way a task writes it."""
    executor = ExecutorFactory()
    WalletEntry.objects.create(
        user=executor, kind=WalletEntryKind.EARNING, amount_piasters=6000, note="أجر مشوار"
    )
    WalletEntry.objects.create(
        user=executor, kind=WalletEntryKind.COMMISSION, amount_piasters=-1500, note="عمولة الموقع"
    )
    return executor


def test_asking_holds_the_money_and_the_balance_drops(funded):
    withdrawal = request_withdrawal(
        user=funded, amount_piasters=4500, instapay_address="ahmed@instapay"
    )
    assert withdrawal.state == WithdrawalState.REQUESTED
    #: The hold is the debit: nothing is left to ask for again.
    assert wallet_balance(funded.pk) == 0
    assert (
        WalletEntry.objects.filter(user=funded, kind=WalletEntryKind.WITHDRAWAL_HOLD).count() == 1
    )


def test_the_same_money_cannot_be_withdrawn_twice(funded):
    request_withdrawal(user=funded, amount_piasters=4500, instapay_address="ahmed@instapay")
    with pytest.raises(BusinessRuleViolation):
        request_withdrawal(user=funded, amount_piasters=4500, instapay_address="ahmed@instapay")
    assert Withdrawal.objects.filter(user=funded).count() == 1


def test_more_than_the_balance_is_refused(funded):
    with pytest.raises(BusinessRuleViolation):
        request_withdrawal(user=funded, amount_piasters=4600, instapay_address="ahmed@instapay")
    assert Withdrawal.objects.filter(user=funded).count() == 0
    assert wallet_balance(funded.pk) == 4500


def test_a_customer_cannot_withdraw(funded):
    customer = UserFactory(role="CUSTOMER")
    with pytest.raises(RoleNotAllowed):
        request_withdrawal(user=customer, amount_piasters=1000, instapay_address="x@instapay")


def test_a_withdrawal_needs_an_address_to_go_to(funded):
    with pytest.raises(ValidationFailed):
        request_withdrawal(user=funded, amount_piasters=4500, instapay_address="")


def test_staff_record_the_transfer_with_its_reference(funded):
    staff = StaffFactory()
    withdrawal = request_withdrawal(
        user=funded, amount_piasters=4500, instapay_address="ahmed@instapay"
    )
    paid = mark_withdrawal_paid(withdrawal_id=withdrawal.pk, staff=staff, reference="IP-7731")
    assert paid.state == WithdrawalState.PAID
    assert paid.reference == "IP-7731"
    assert paid.decided_by_id == staff.pk
    #: Paying does not move money again: the hold already did.
    assert wallet_balance(funded.pk) == 0


def test_a_refused_withdrawal_puts_the_money_back(funded):
    staff = StaffFactory()
    withdrawal = request_withdrawal(
        user=funded, amount_piasters=4500, instapay_address="ahmed@instapay"
    )
    reject_withdrawal(withdrawal_id=withdrawal.pk, staff=staff, note="العنوان مش مظبوط")
    assert wallet_balance(funded.pk) == 4500


def test_the_endpoint_and_the_decision_path(funded):
    client = APIClient()
    client.force_authenticate(funded)

    listed = client.get("/api/v1/me/withdrawals/").json()
    assert listed["available_piasters"] == 4500

    made = client.post(
        "/api/v1/me/withdrawals/", {"amount_egp": "45.00", "instapay_address": "ahmed@instapay"}, format="json"
    )
    assert made.status_code == 201, made.data
    assert made.json()["state"] == WithdrawalState.REQUESTED

    #: The address is remembered for next time.
    funded.refresh_from_db()
    assert funded.instapay_address == "ahmed@instapay"

    staff_client = APIClient()
    staff_client.force_authenticate(StaffFactory())
    decided = staff_client.post(
        f"/api/v1/withdrawals/{made.json()['id']}/decision/",
        {"action": "paid", "reference": "IP-7731"},
        format="json",
    )
    assert decided.status_code == 200, decided.data
    assert decided.json()["state"] == WithdrawalState.PAID
