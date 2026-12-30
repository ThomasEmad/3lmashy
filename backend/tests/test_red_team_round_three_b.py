"""Round three, second batch: a task back in the market kept its accepted offer.

Task 76 read RECEIVING_OFFERS with ``accepted_offer`` still set, the offer still
ACCEPTED and the agreed amount still 6000 piasters: open to new offers and
promised to an executor at the same time, with the money code reading the old
offer. The offer is withdrawn wherever a task returns to the market now.
"""

from __future__ import annotations

import pytest

from apps.marketplace.services import accept_task, apply_transition, publish_task
from core.statuses import TaskStatus
from tests.factories import TaskFactory

pytestmark = pytest.mark.django_db


# --- #2: back in the market means no accepted offer and no agreed amount ---


def test_handing_back_withdraws_the_offer_and_the_agreed_amount(
    customer, executor, executor_client, seeded
):
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    accept_task(task_id=task.pk, executor=executor)
    executor_client.post(
        f"/api/v1/tasks/{task.pk}/release/",
        {"reason": "العربية باظت ومش هقدر أروح"},
        format="json",
    )
    task.refresh_from_db()
    assert task.status == TaskStatus.RECEIVING_OFFERS
    assert task.accepted_offer_id is None
    assert task.offers.get(executor=executor).status == "WITHDRAWN"


def test_any_move_back_to_the_market_clears_the_accepted_offer(customer, executor, seeded):
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    accept_task(task_id=task.pk, executor=executor)
    task.refresh_from_db()
    assert task.accepted_offer_id is not None

    apply_transition(
        task_id=task.pk,
        to_status=TaskStatus.RECEIVING_OFFERS,
        actor=executor,
        reason="مش هقدر أكمل",
    )
    task.refresh_from_db()
    assert task.status == TaskStatus.RECEIVING_OFFERS
    assert task.accepted_offer_id is None
    assert task.offers.get(executor=executor).status == "WITHDRAWN"
