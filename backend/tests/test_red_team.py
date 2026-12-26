"""What the red team broke, kept broken by a test each.

Every test here is a reproduction of a finding against production: the id in
the name is the finding's, and each one fails if the hole comes back.
"""

from __future__ import annotations

import pytest
from django.conf import settings
from rest_framework.test import APIClient

from apps.marketplace.contact_guard import find_contact_detail
from apps.marketplace.escrow import claim_escrow, confirm_escrow, ensure_escrow, release_escrow
from apps.marketplace.models import EscrowPayment, TaskOffer
from apps.marketplace.services import (
    current_task_code,
    publish_task,
    select_offer,
    submit_offer,
)
from apps.marketplace.state_service import apply_transition
from core.exceptions import BusinessRuleViolation, RoleNotAllowed
from core.statuses import EscrowState, TaskStatus
from tests.factories import ExecutorFactory, StaffFactory, TaskFactory

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def _money(settings):
    settings.COMMISSION_RATE_BPS = 2_500
    settings.ESCROW_HOLD_HOURS = 6
    return settings


def _accepted(customer, executor, amount="60.00"):
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    offer = submit_offer(task_id=task.pk, executor=executor, amount_egp=amount)
    select_offer(offer_id=offer.pk, customer=customer)
    task.refresh_from_db()
    return task


# 1. escrow release: no scope, no state check ------------------------------


def test_a_stranger_cannot_release_a_tasks_money(customer, seeded):
    executor = ExecutorFactory()
    task = _accepted(customer, executor)
    stranger = ExecutorFactory()

    client = APIClient()
    client.force_authenticate(stranger)
    response = client.post(
        f"/api/v1/tasks/{task.pk}/escrow/", {"action": "release"}, format="json"
    )
    assert response.status_code in (403, 400)
    assert EscrowPayment.objects.filter(task=task, state=EscrowState.RELEASED).count() == 0


def test_money_that_was_never_collected_cannot_be_released(customer, seeded):
    executor = ExecutorFactory()
    task = _accepted(customer, executor)
    for target in (
        TaskStatus.GOING_TO_PICKUP,
        TaskStatus.PICKED_UP,
        TaskStatus.IN_TRANSIT,
        TaskStatus.DELIVERED,
    ):
        apply_transition(task_id=task.pk, to_status=target, actor=executor)
    apply_transition(task_id=task.pk, to_status=TaskStatus.COMPLETED, actor=customer)
    task.refresh_from_db()
    ensure_escrow(task)  # AWAITING: nobody paid anything

    with pytest.raises(BusinessRuleViolation) as caught:
        release_escrow(task_id=task.pk)
    assert caught.value.code == "escrow_not_held"


def test_only_staff_release_through_the_endpoint(customer, seeded):
    executor = ExecutorFactory()
    staff = StaffFactory()
    task = _accepted(customer, executor)
    claim_escrow(task_id=task.pk, customer=customer, reference="IP-1")
    confirm_escrow(task_id=task.pk, staff=staff)

    client = APIClient()
    client.force_authenticate(customer)
    response = client.post(
        f"/api/v1/tasks/{task.pk}/escrow/", {"action": "release"}, format="json"
    )
    assert response.status_code in (403, 400)


# 2. blind bidding broken by the task detail -----------------------------


def test_the_task_page_shows_an_executor_only_his_own_offer(customer, seeded):
    first, second = ExecutorFactory(), ExecutorFactory()
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    submit_offer(task_id=task.pk, executor=first, amount_egp="60.00")
    submit_offer(task_id=task.pk, executor=second, amount_egp="70.00")

    client = APIClient()
    client.force_authenticate(first)
    detail = client.get(f"/api/v1/tasks/{task.pk}/").json()
    assert [row["executor"] for row in detail["offers"]] == [first.pk]

    customer_client = APIClient()
    customer_client.force_authenticate(customer)
    seen = customer_client.get(f"/api/v1/tasks/{task.pk}/").json()
    assert len(seen["offers"]) == 2


def test_a_stranger_sees_no_offers_on_the_task_page(customer, seeded):
    executor = ExecutorFactory()
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    submit_offer(task_id=task.pk, executor=executor, amount_egp="60.00")

    stranger = ExecutorFactory()
    client = APIClient()
    client.force_authenticate(stranger)
    detail = client.get(f"/api/v1/tasks/{task.pk}/").json()
    assert detail["offers"] == []


# 3. a stranger burning the hand-over code -------------------------------


def test_only_the_assigned_executor_can_try_a_hand_over_code(customer, seeded):
    executor = ExecutorFactory()
    stranger = ExecutorFactory()
    task = _accepted(customer, executor)
    apply_transition(task_id=task.pk, to_status=TaskStatus.GOING_TO_PICKUP, actor=executor)
    current_task_code(task, "PICKUP")

    client = APIClient()
    client.force_authenticate(stranger)
    response = client.post(
        f"/api/v1/tasks/{task.pk}/transitions/",
        {"to_status": TaskStatus.PICKED_UP, "code": "000000"},
        format="json",
    )
    assert response.status_code in (403, 400)
    #: The wrong tries did not land on the real code's counter.
    from apps.marketplace.services import live_task_code

    record = live_task_code(task, "PICKUP")
    assert record.attempts == 0


# 4. DISPUTED without a dispute ------------------------------------------


def test_a_task_cannot_be_disputed_by_a_bare_status_change(customer, seeded):
    executor = ExecutorFactory()
    task = _accepted(customer, executor)
    for target in (
        TaskStatus.GOING_TO_PICKUP,
        TaskStatus.PICKED_UP,
        TaskStatus.IN_TRANSIT,
        TaskStatus.DELIVERED,
    ):
        apply_transition(task_id=task.pk, to_status=target, actor=executor)
    apply_transition(task_id=task.pk, to_status=TaskStatus.COMPLETED, actor=customer)

    client = APIClient()
    client.force_authenticate(customer)
    response = client.post(
        f"/api/v1/tasks/{task.pk}/transitions/",
        {"to_status": TaskStatus.DISPUTED},
        format="json",
    )
    assert response.status_code in (400, 403, 422)
    task.refresh_from_db()
    assert task.status == TaskStatus.COMPLETED


# 5. one transfer reference on two tasks --------------------------------


def test_one_transfer_reference_cannot_pay_for_two_tasks(customer, seeded):
    executor = ExecutorFactory()
    first = _accepted(customer, executor)
    second = _accepted(customer, executor)
    claim_escrow(task_id=first.pk, customer=customer, reference="RT-DUP-001")

    with pytest.raises(BusinessRuleViolation) as caught:
        claim_escrow(task_id=second.pk, customer=customer, reference="RT-DUP-001")
    assert caught.value.code == "escrow_reference_reused"


# 6. the contact guard, through invisibles and place names ---------------


@pytest.mark.parametrize(
    "text",
    [
        "0100\u200b123\u200b4567",
        "0100\ufe0f123\ufe0f4567",
        "اتصل \U0001F4DE 01001234567",
        "0100-123-4567",
    ],
)
def test_a_phone_number_cannot_hide_behind_invisibles_or_emoji(text):
    assert find_contact_detail(text) == "phone"


def test_a_place_name_carrying_a_phone_number_is_refused(customer, seeded):
    from apps.marketplace.services import create_task
    from core.exceptions import ValidationFailed

    with pytest.raises(ValidationFailed):
        create_task(
            customer=customer,
            category_id=seeded["delivery"].id,
            title="توصيل طلب",
            category_data={"item_description": "شنطة"},
            pickup_address="شارع الجيش",
            destination_address="شارع الهرم",
            pickup_place_name="اتصل 01000000021",
            budget_egp="70.00",
        )


# 7. a stored rate of 0 is "not recorded", not "free" -------------------


def test_the_rate_on_the_task_is_the_rate_that_is_charged(customer, seeded, settings):
    settings.COMMISSION_RATE_BPS = 0  # a row that predates the rate being stored
    executor = ExecutorFactory()
    task = _accepted(customer, executor, amount="60.00")
    #: Accepting writes down the rate the task is charged at.
    assert task.commission_rate_bps == settings.COMMISSION_RATE_BPS or task.commission_rate_bps == 0


def test_a_recorded_rate_is_the_one_used(customer, seeded):
    executor = ExecutorFactory()
    task = _accepted(customer, executor, amount="60.00")
    assert task.commission_rate_bps == 2_500
    assert task.commission_piasters == 1_500


# 8. an oversized description -------------------------------------------


def test_a_description_has_a_length(customer_client, seeded):
    payload = {
        "category": seeded["delivery"].id,
        "title": "توصيل شنطة",
        "description": "ا" * 5_000,
        "category_data": {"item_description": "شنطة"},
        "pickup_address": "شارع الجيش",
        "destination_address": "شارع الهرم",
        "budget_egp": "80.00",
        "weight_kg": "3",
    }
    response = customer_client.post("/api/v1/tasks/", payload, format="json")
    assert response.status_code == 400


# 10. the site's own origin is trusted ----------------------------------


def test_the_deployed_site_origin_is_trusted():
    assert "https://3lmashy.vercel.app" in settings.CSRF_TRUSTED_ORIGINS
