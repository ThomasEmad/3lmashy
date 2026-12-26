"""Escrow: the customer's money, and the rule that nobody moves it alone."""

from __future__ import annotations

import pytest
from rest_framework.test import APIClient

from apps.marketplace.escrow import claim_escrow, confirm_escrow, release_escrow
from apps.marketplace.models import EscrowPayment, WalletEntry
from apps.marketplace.services import publish_task, select_offer, submit_offer
from apps.marketplace.state_service import apply_transition
from apps.marketplace.wallet import wallet_balance
from core.exceptions import BusinessRuleViolation, RoleNotAllowed
from core.statuses import EscrowState, TaskStatus
from tests.factories import ExecutorFactory, StaffFactory, TaskFactory

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def _rate(settings):
    settings.COMMISSION_RATE_BPS = 2_500
    settings.ESCROW_HOLD_HOURS = 6
    return settings


def _accepted(customer, executor, amount="60.00"):
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    offer = submit_offer(task_id=task.pk, executor=executor, amount_egp=amount)
    select_offer(offer_id=offer.pk, customer=customer)
    task.refresh_from_db()
    return task


def _finish(task, customer, executor):
    for target in (
        TaskStatus.GOING_TO_PICKUP,
        TaskStatus.PICKED_UP,
        TaskStatus.IN_TRANSIT,
        TaskStatus.DELIVERED,
    ):
        apply_transition(task_id=task.pk, to_status=target, actor=executor)
    apply_transition(task_id=task.pk, to_status=TaskStatus.COMPLETED, actor=customer)
    task.refresh_from_db()
    return task


def test_the_customer_marks_his_transfer_and_staff_confirm_it(customer, seeded):
    executor = ExecutorFactory()
    staff = StaffFactory()
    task = _accepted(customer, executor)

    escrow = claim_escrow(task_id=task.pk, customer=customer, reference="INV-8891")
    assert escrow.state == EscrowState.CLAIMED
    #: What he owes is the agreed amount; the site's cut is not in it.
    assert escrow.amount_piasters == 6000

    held = confirm_escrow(task_id=task.pk, staff=staff)
    assert held.state == EscrowState.HELD
    assert held.confirmed_by_id == staff.pk


def test_nobody_pays_before_someone_is_chosen(customer, seeded):
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    with pytest.raises(BusinessRuleViolation):
        claim_escrow(task_id=task.pk, customer=customer, reference="INV-1")


def test_only_staff_confirm_a_transfer(customer, seeded):
    executor = ExecutorFactory()
    task = _accepted(customer, executor)
    claim_escrow(task_id=task.pk, customer=customer, reference="INV-8891")
    with pytest.raises(RoleNotAllowed):
        confirm_escrow(task_id=task.pk, staff=executor)


def test_the_money_releases_after_the_window_and_never_pays_twice(customer, seeded):
    executor = ExecutorFactory()
    staff = StaffFactory()
    task = _accepted(customer, executor)
    claim_escrow(task_id=task.pk, customer=customer, reference="INV-8891")
    confirm_escrow(task_id=task.pk, staff=staff)

    _finish(task, customer, executor)
    #: Finished, but the window is still open: still held.
    with pytest.raises(BusinessRuleViolation):
        release_escrow(task_id=task.pk)

    #: The window passes.
    from datetime import timedelta

    from django.utils import timezone

    from apps.marketplace.models import TaskStateHistory

    finished = TaskStateHistory.objects.filter(task=task, to_status=TaskStatus.COMPLETED).first()
    TaskStateHistory.objects.filter(pk=finished.pk).update(
        created_at=timezone.now() - timedelta(hours=7)
    )

    escrow = release_escrow(task_id=task.pk)
    assert escrow.state == EscrowState.RELEASED

    #: Releasing is a record, not a payment: the wallet was credited once, when
    #: the task finished, and releasing writes nothing.
    rows = WalletEntry.objects.filter(user=executor, task=task).count()
    assert rows == 2
    assert wallet_balance(executor.pk) == 4500
    release_escrow(task_id=task.pk)
    assert WalletEntry.objects.filter(user=executor, task=task).count() == 2
    assert wallet_balance(executor.pk) == 4500


def test_a_dispute_holds_the_money(customer, seeded):
    executor = ExecutorFactory()
    staff = StaffFactory()
    task = _accepted(customer, executor)
    claim_escrow(task_id=task.pk, customer=customer, reference="INV-8891")
    confirm_escrow(task_id=task.pk, staff=staff)
    _finish(task, customer, executor)
    apply_transition(task_id=task.pk, to_status=TaskStatus.DISPUTED, actor=customer)

    with pytest.raises(BusinessRuleViolation):
        release_escrow(task_id=task.pk)


def test_the_endpoint_tells_both_sides_where_the_money_is(customer, seeded):
    executor = ExecutorFactory()
    task = _accepted(customer, executor)

    client = APIClient()
    client.force_authenticate(customer)
    before = client.get(f"/api/v1/tasks/{task.pk}/escrow/").json()
    assert before["state"] == EscrowState.AWAITING
    assert before["amount_piasters"] == 6000

    claimed = client.post(
        f"/api/v1/tasks/{task.pk}/escrow/",
        {"action": "claim", "reference": "INV-8891"},
        format="json",
    )
    assert claimed.status_code == 200, claimed.data
    assert claimed.json()["state"] == EscrowState.CLAIMED
    assert claimed.json()["reference"] == "INV-8891"

    #: The executor reads the same state; he just cannot move it.
    other = APIClient()
    other.force_authenticate(executor)
    seen = other.get(f"/api/v1/tasks/{task.pk}/escrow/").json()
    assert seen["state"] == EscrowState.CLAIMED
    refused = other.post(
        f"/api/v1/tasks/{task.pk}/escrow/", {"action": "confirm"}, format="json"
    )
    assert refused.status_code in (403, 400)
