"""The wallet: every pound points at the work that moved it."""

from __future__ import annotations

import pytest
from rest_framework.test import APIClient

from apps.marketplace.models import WalletEntry
from apps.marketplace.services import publish_task, select_offer, submit_offer
from apps.marketplace.state_service import apply_transition
from apps.marketplace.wallet import wallet_balance
from core.statuses import TaskStatus
from tests.factories import ExecutorFactory, TaskFactory

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def _rate(settings):
    """The site's cut, stated here rather than inherited from a machine's .env.

    A developer's .env may set the rate to 0 while the product runs at 25%, and
    a money test that reads whatever the shell happens to say proves nothing.
    """
    settings.COMMISSION_RATE_BPS = 2_500
    return settings


def _finished_task(customer, executor, amount="60.00"):
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    offer = submit_offer(task_id=task.pk, executor=executor, amount_egp=amount)
    select_offer(offer_id=offer.pk, customer=customer)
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


def test_a_finished_task_pays_the_executor_net_of_the_site_cut(customer, seeded):
    executor = ExecutorFactory()
    task = _finished_task(customer, executor, amount="60.00")

    rows = WalletEntry.objects.filter(user=executor, task=task).order_by("kind")
    assert [(row.kind, row.amount_piasters) for row in rows] == [
        ("COMMISSION", -1500),
        ("EARNING", 6000),
    ]
    #: The balance is the sum of the rows, and it is the net the task page shows.
    assert wallet_balance(executor.pk) == 4500


def test_finishing_twice_cannot_pay_twice(customer, seeded):
    from apps.marketplace.wallet import post_task_earnings

    executor = ExecutorFactory()
    task = _finished_task(customer, executor)

    post_task_earnings(task)
    post_task_earnings(task)

    assert WalletEntry.objects.filter(user=executor, task=task).count() == 2
    assert wallet_balance(executor.pk) == 4500


def test_the_wallet_endpoint_adds_up_and_says_where_each_pound_came_from(customer, seeded):
    executor = ExecutorFactory()
    task = _finished_task(customer, executor, amount="60.00")

    client = APIClient()
    client.force_authenticate(executor)
    body = client.get("/api/v1/me/wallet/").json()

    assert body["balance_piasters"] == 4500
    assert body["currency"] == "EGP"
    assert {row["kind"] for row in body["rows"]} == {"EARNING", "COMMISSION"}
    assert all(row["task_id"] == task.pk for row in body["rows"])
    #: The rows add up to the balance the endpoint reports.
    assert sum(row["amount_piasters"] for row in body["rows"]) == body["balance_piasters"]


def test_an_unfinished_task_moves_nothing(customer, seeded):
    executor = ExecutorFactory()
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    offer = submit_offer(task_id=task.pk, executor=executor, amount_egp="60.00")
    select_offer(offer_id=offer.pk, customer=customer)

    assert WalletEntry.objects.filter(user=executor).count() == 0
    assert wallet_balance(executor.pk) == 0
