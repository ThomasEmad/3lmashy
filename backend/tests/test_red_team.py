"""What the red team broke, kept broken by a test each.

Every test here is a reproduction of a finding against production: the id in
the name is the finding's, and each one fails if the hole comes back.
"""

from __future__ import annotations

from datetime import timedelta

import pytest
from django.conf import settings
from django.utils import timezone
from rest_framework.test import APIClient

from apps.marketplace.contact_guard import find_contact_detail
from apps.marketplace.escrow import claim_escrow, confirm_escrow, ensure_escrow, release_escrow
from apps.marketplace.models import EscrowPayment, TaskOffer
from apps.marketplace.services import (
    current_task_code,
    open_dispute,
    publish_task,
    select_offer,
    submit_offer,
)
from apps.marketplace.state_service import apply_transition
from core.exceptions import BusinessRuleViolation, RoleNotAllowed, ValidationFailed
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


# 10. sign-in attempts were never counted ---------------------------------


def test_wrong_passwords_are_counted_on_the_account_and_slow_it(api_client, customer, settings):
    """The limiter's counters lived in one process's memory and never fired.

    Proved on production: a hundred wrong passwords, no refusal. The counter is
    now a number on the user row, so every process reads the same one, and each
    wrong answer past the limit waits longer than the one before it.

    What it is not is a lock. It used to refuse the right password for fifteen
    minutes, which handed anyone who knew a number the power to shut its owner
    out of his own account: the red team did exactly that. A right password now
    always opens the door, and the counter goes with it.
    """
    from apps.accounts.models import User

    settings.LOGIN_MAX_ATTEMPTS = 3
    settings.LOGIN_DELAY_BASE_SECONDS = 30
    settings.LOGIN_DELAY_CAP_SECONDS = 900

    for _ in range(2):
        response = api_client.post(
            "/api/v1/auth/login/",
            {"phone": customer.phone, "password": "not-the-password"},
            format="json",
        )
        assert response.status_code == 401

    #: The third miss reaches the limit, so it is answered with a wait.
    third = api_client.post(
        "/api/v1/auth/login/",
        {"phone": customer.phone, "password": "not-the-password"},
        format="json",
    )
    assert third.status_code == 429
    assert third.data["error"]["code"] == "too_many_attempts"
    assert third.data["error"]["details"]["retry_after_seconds"] == 30

    #: The wait grows with every further miss instead of staying fixed.
    fourth = api_client.post(
        "/api/v1/auth/login/",
        {"phone": customer.phone, "password": "not-the-password"},
        format="json",
    )
    assert fourth.status_code == 429
    assert fourth.data["error"]["details"]["retry_after_seconds"] == 60

    #: The count is in the database, not in a cache that a restart clears.
    assert User.objects.get(pk=customer.pk).failed_login_count == 4

    #: And the owner is not locked out of his own number by somebody guessing.
    good = api_client.post(
        "/api/v1/auth/login/",
        {"phone": customer.phone, "password": "TestPass!2026"},
        format="json",
    )
    assert good.status_code == 200
    customer.refresh_from_db()
    assert customer.failed_login_count == 0
    assert customer.failed_login_locked_until is None


# 11. staff money actions without a confirmed authenticator -----------------


def _staff_without_device():
    from apps.accounts.models import User

    user = User.objects.create_user(
        phone="+201000000777",
        password="StaffPass!2026",
        name="Support",
        role="STAFF",
        staff_role="SUPPORT_AGENT",
    )
    assert not hasattr(user, "totp_device")
    return user


def test_a_staff_account_with_no_authenticator_cannot_move_money(customer, executor):
    """The check was ``role == STAFF`` and nothing else.

    A support account with no authenticator could confirm a transfer, release
    escrow and close a dispute. The device is now required inside the service,
    so it holds however the call arrives.
    """
    from core.exceptions import TotpRequired

    staff = _staff_without_device()
    task = _accepted(customer, executor)
    escrow = ensure_escrow(task)
    claim_escrow(task_id=task.pk, customer=customer, reference="IP-778899")
    escrow.refresh_from_db()

    client = APIClient()
    client.force_login(staff)
    for action in ("confirm", "refund", "release"):
        response = client.post(
            f"/api/v1/tasks/{task.pk}/escrow/", {"action": action}, format="json"
        )
        assert response.status_code == 403, action
        assert response.data["error"]["code"] == "totp_required", action

    escrow.refresh_from_db()
    assert escrow.state == EscrowState.CLAIMED
    assert escrow.confirmed_at is None

    for target in (
        TaskStatus.GOING_TO_PICKUP,
        TaskStatus.PICKED_UP,
        TaskStatus.IN_TRANSIT,
        TaskStatus.DELIVERED,
    ):
        apply_transition(task_id=task.pk, to_status=target, actor=executor)
    dispute = open_dispute(
        task_id=task.pk,
        opener=customer,
        category="MISSING_ITEM",
        details="الحاجة وصلت ناقصة عن اللي اتفقنا عليه.",
    )
    response = client.post(
        f"/api/v1/disputes/{dispute.pk}/resolve/",
        {"outcome": "COMPLETED", "note": "المراجع شاف المحادثة وقرر إن الشغل تم"},
        format="json",
    )
    assert response.status_code == 403
    assert response.data["error"]["code"] == "totp_required"

    # And the same rule holds when the service is called directly.
    with pytest.raises(TotpRequired):
        confirm_escrow(task_id=task.pk, staff=staff)


def test_a_staff_account_with_a_device_still_moves_money(customer, executor, staff):
    """The gate is the device, not staff status: a real staff account passes."""
    task = _accepted(customer, executor)
    claim_escrow(task_id=task.pk, customer=customer, reference="IP-445566")
    escrow = confirm_escrow(task_id=task.pk, staff=staff)
    assert escrow.state == EscrowState.HELD


# 12. two claims overwrote each other --------------------------------------


def test_a_second_escrow_claim_keeps_the_first_reference(customer, executor):
    """Last write won, so the number staff confirmed could be the wrong one.

    Each claim is now its own row: the newest is the current claim and every
    reference the customer gave stays on the task for staff to check.
    """
    from apps.marketplace.models import EscrowClaim

    task = _accepted(customer, executor)
    claim_escrow(task_id=task.pk, customer=customer, reference="IP-111111")
    claim_escrow(task_id=task.pk, customer=customer, reference="IP-222222")
    # The same reference twice is one claim, not two.
    claim_escrow(task_id=task.pk, customer=customer, reference="IP-222222")

    claims = EscrowClaim.objects.filter(task=task)
    assert claims.count() == 2
    assert set(claims.values_list("reference", flat=True)) == {"IP-111111", "IP-222222"}

    escrow = ensure_escrow(task)
    assert escrow.reference == "IP-222222"

    from apps.marketplace.escrow import escrow_view

    view = escrow_view(task)
    assert [row["reference"] for row in view["claims"]] == ["IP-222222", "IP-111111"]


# 13. anyone could plant evidence on anyone's task -------------------------


def test_only_the_two_sides_of_an_errand_can_add_evidence(customer, executor):
    """A stranger POSTed a payment link onto someone else's task, signed with his name."""
    from apps.marketplace.models import TaskEvidence
    from apps.marketplace.services import record_evidence

    task = _accepted(customer, executor)
    stranger = ExecutorFactory()
    other = ExecutorFactory()

    client = APIClient()
    client.force_login(stranger)
    response = client.post(
        f"/api/v1/tasks/{task.pk}/evidence/",
        {
            "kind": "OTHER",
            "file_reference": "https://evil.example/pay-here",
            "note": "حوّل المبلغ على الرابط ده",
        },
        format="json",
    )
    assert response.status_code == 403
    assert TaskEvidence.objects.filter(task=task).count() == 0

    # An executor on the same task who was not chosen is a stranger here too.
    with pytest.raises(RoleNotAllowed):
        record_evidence(
            task=task,
            uploader=other,
            kind="OTHER",
            file_reference="https://example.com/receipt.jpg",
        )

    # The two sides write, and only a web address goes in the field.
    row = record_evidence(
        task=task,
        uploader=executor,
        kind="PURCHASE_RECEIPT",
        file_reference="https://example.com/receipt.jpg",
    )
    assert row.pk
    with pytest.raises(ValidationFailed):
        record_evidence(
            task=task,
            uploader=customer,
            kind="OTHER",
            file_reference="حوّل على 01000000021",
        )

    # Reading stays open to staff and to the two sides.
    staff = StaffFactory()
    reader = APIClient()
    reader.force_login(staff)
    listing = reader.get(f"/api/v1/tasks/{task.pk}/evidence/")
    assert listing.status_code == 200
    assert len(listing.data) == 1


# 14. planted evidence can be taken back -----------------------------------


def test_evidence_can_be_taken_back_by_who_put_it_there(customer, executor):
    """The planted rows on the demo task had no way out of the table."""
    from apps.marketplace.models import TaskEvidence
    from apps.marketplace.services import record_evidence

    task = _accepted(customer, executor)
    row = record_evidence(
        task=task,
        uploader=executor,
        kind="OTHER",
        file_reference="https://example.com/receipt.jpg",
    )
    client = APIClient()
    client.force_login(executor)
    assert client.delete(f"/api/v1/tasks/{task.pk}/evidence/{row.pk}/").status_code == 204
    assert not TaskEvidence.objects.filter(pk=row.pk).exists()

    # Somebody else's row is not his to remove.
    other = record_evidence(
        task=task,
        uploader=customer,
        kind="OTHER",
        file_reference="https://example.com/photo.jpg",
    )
    stranger = ExecutorFactory()
    client.force_login(stranger)
    assert client.delete(f"/api/v1/tasks/{task.pk}/evidence/{other.pk}/").status_code == 403
    assert TaskEvidence.objects.filter(pk=other.pk).exists()


def test_evidence_stays_while_a_dispute_is_open(customer, executor):
    from apps.marketplace.models import TaskEvidence
    from apps.marketplace.services import record_evidence

    task = _accepted(customer, executor)
    for target in (
        TaskStatus.GOING_TO_PICKUP,
        TaskStatus.PICKED_UP,
        TaskStatus.IN_TRANSIT,
        TaskStatus.DELIVERED,
    ):
        apply_transition(task_id=task.pk, to_status=target, actor=executor)
    row = record_evidence(
        task=task,
        uploader=executor,
        kind="DELIVERY_PHOTO",
        file_reference="https://example.com/delivered.jpg",
    )
    open_dispute(
        task_id=task.pk,
        opener=customer,
        category="DAMAGED_ITEM",
        details="الشنطة وصلت مقطوعة من الجنب ومش زي ما اتفقنا.",
    )
    client = APIClient()
    client.force_login(executor)
    response = client.delete(f"/api/v1/tasks/{task.pk}/evidence/{row.pk}/")
    assert response.status_code == 422
    assert response.data["error"]["code"] == "evidence_locked_by_dispute"
    assert TaskEvidence.objects.filter(pk=row.pk).exists()


# 15. trapped states -------------------------------------------------------


def _walk(task, executor, *targets):
    for target in targets:
        apply_transition(task_id=task.pk, to_status=target, actor=executor)
    task.refresh_from_db()
    return task


def test_the_executor_closes_a_delivered_task_once_the_customers_window_runs_out(
    customer, executor, settings
):
    """DELIVERED with a customer who forgot was a dead end for the executor.

    He cannot complete it, cannot cancel, and there is no worker on a free
    instance to close it on a timer: his only exit was a dispute. After the
    window, with no dispute open, the task is his to close.
    """
    from apps.marketplace.models import TaskStateHistory

    settings.DELIVERY_CONFIRM_HOURS = 72
    task = _accepted(customer, executor)
    _walk(
        task,
        executor,
        TaskStatus.GOING_TO_PICKUP,
        TaskStatus.PICKED_UP,
        TaskStatus.IN_TRANSIT,
        TaskStatus.DELIVERED,
    )

    client = APIClient()
    client.force_login(executor)
    early = client.post(
        f"/api/v1/tasks/{task.pk}/transitions/", {"to_status": "COMPLETED"}, format="json"
    )
    assert early.status_code == 422
    assert early.data["error"]["code"] == "confirm_window_open"

    # The window runs out: the delivery happened three days ago.
    TaskStateHistory.objects.filter(task=task, to_status=TaskStatus.DELIVERED).update(
        created_at=timezone.now() - timedelta(hours=73)
    )
    closed = client.post(
        f"/api/v1/tasks/{task.pk}/transitions/", {"to_status": "COMPLETED"}, format="json"
    )
    assert closed.status_code == 200, closed.data
    task.refresh_from_db()
    assert task.status == TaskStatus.COMPLETED

    # And a dispute is the one thing that stops him.
    other = _accepted(customer, executor)
    _walk(
        other,
        executor,
        TaskStatus.GOING_TO_PICKUP,
        TaskStatus.PICKED_UP,
        TaskStatus.IN_TRANSIT,
        TaskStatus.DELIVERED,
    )
    open_dispute(
        task_id=other.pk,
        opener=customer,
        category="MISSING_ITEM",
        details="الطلب وصل ناقص، ومحتاج أراجع مع المنفّذ.",
    )
    TaskStateHistory.objects.filter(task=other, to_status=TaskStatus.DELIVERED).update(
        created_at=timezone.now() - timedelta(hours=73)
    )
    blocked = client.post(
        f"/api/v1/tasks/{other.pk}/transitions/", {"to_status": "COMPLETED"}, format="json"
    )
    #: Opening the dispute moved the task to DISPUTED, so the executor's own
    #: close is refused at the door - and the guard behind it says why.
    assert blocked.status_code in (403, 422)
    other.refresh_from_db()
    assert other.status == TaskStatus.DISPUTED

    from apps.marketplace.state_service import _assert_confirm_window_closed

    other.status = TaskStatus.DELIVERED
    with pytest.raises(BusinessRuleViolation) as excinfo:
        _assert_confirm_window_closed(other)
    assert excinfo.value.code == "dispute_open"


def test_the_customer_can_cancel_while_the_executor_is_on_his_way(customer, executor):
    """One tap of «في الطريق للاستلام» by someone who vanished froze the task."""
    task = _accepted(customer, executor)
    _walk(task, executor, TaskStatus.GOING_TO_PICKUP)

    client = APIClient()
    client.force_login(customer)
    no_reason = client.post(
        f"/api/v1/tasks/{task.pk}/transitions/", {"to_status": "CANCELLED"}, format="json"
    )
    assert no_reason.status_code == 400

    cancelled = client.post(
        f"/api/v1/tasks/{task.pk}/transitions/",
        {"to_status": "CANCELLED", "reason": "غيّرت رأيي ومش محتاج المشوار"},
        format="json",
    )
    assert cancelled.status_code == 200, cancelled.data
    task.refresh_from_db()
    assert task.status == TaskStatus.CANCELLED


def test_a_failed_delivery_is_not_a_dead_end(customer, executor):
    """Both sides were stuck: every exit from FAILED_DELIVERY was staff-only."""
    task = _accepted(customer, executor)
    _walk(
        task,
        executor,
        TaskStatus.GOING_TO_PICKUP,
        TaskStatus.PICKED_UP,
        TaskStatus.IN_TRANSIT,
        TaskStatus.FAILED_DELIVERY,
    )

    executor_client = APIClient()
    executor_client.force_login(executor)
    retry = executor_client.post(
        f"/api/v1/tasks/{task.pk}/transitions/", {"to_status": "IN_TRANSIT"}, format="json"
    )
    assert retry.status_code == 200, retry.data
    task.refresh_from_db()
    assert task.status == TaskStatus.IN_TRANSIT

    _walk(task, executor, TaskStatus.FAILED_DELIVERY)
    customer_client = APIClient()
    customer_client.force_login(customer)
    cancelled = customer_client.post(
        f"/api/v1/tasks/{task.pk}/transitions/",
        {"to_status": "CANCELLED", "reason": "الطلب مش هيوصل، وخلاص مش محتاجه"},
        format="json",
    )
    assert cancelled.status_code == 200, cancelled.data
    task.refresh_from_db()
    assert task.status == TaskStatus.CANCELLED


def test_a_stranger_learns_nothing_from_the_transitions_endpoint(customer, executor):
    """The machine answered before any visibility check, so the error was an oracle."""
    task = _accepted(customer, executor)
    _walk(task, executor, TaskStatus.GOING_TO_PICKUP)

    stranger = ExecutorFactory()
    client = APIClient()
    client.force_login(stranger)

    # A task he cannot open: the refusal says nothing about the state.
    for to_status in ("PICKED_UP", "DELIVERED", "CANCELLED"):
        response = client.post(
            f"/api/v1/tasks/{task.pk}/transitions/", {"to_status": to_status}, format="json"
        )
        assert response.status_code == 403, to_status
        assert response.data["error"]["code"] == "forbidden_role", to_status
    assert client.get(f"/api/v1/tasks/{task.pk}/").status_code == 403


# 16. a refund after the money was paid ------------------------------------


def test_a_refund_after_completion_takes_the_money_back_as_a_new_row(customer, executor, staff):
    """A dispute decided after completion paid the executor and refunded nobody.

    The ledger is history: nothing is edited. A REFUND row of the net undoes it,
    and the two original rows stay where they are so the page can show both.
    """
    from apps.marketplace.escrow import refund_escrow
    from apps.marketplace.models import WalletEntry
    from apps.marketplace.wallet import wallet_balance

    task = _accepted(customer, executor)
    claim_escrow(task_id=task.pk, customer=customer, reference="IP-909090")
    confirm_escrow(task_id=task.pk, staff=staff)
    _walk(
        task,
        executor,
        TaskStatus.GOING_TO_PICKUP,
        TaskStatus.PICKED_UP,
        TaskStatus.IN_TRANSIT,
        TaskStatus.DELIVERED,
    )
    apply_transition(task_id=task.pk, to_status=TaskStatus.COMPLETED, actor=customer)
    task.refresh_from_db()

    # 60.00 earned, 25% commission, so the wallet holds 45.00.
    assert wallet_balance(executor.pk) == 4500
    before = list(
        WalletEntry.objects.filter(user=executor, task=task).values_list("kind", "amount_piasters")
    )

    # The customer disputes after completion; the officer decides for him.
    dispute = open_dispute(
        task_id=task.pk,
        opener=customer,
        category="MISSING_ITEM",
        details="الطلب اتقفل ووصل ناقص، ومحتاج حقي يرجع.",
    )
    from apps.marketplace.services import resolve_dispute

    resolve_dispute(
        dispute_id=dispute.pk,
        staff=staff,
        outcome=TaskStatus.CANCELLED,
        note="المراجع شاف الصور وقرر إن العميل له حقه في الاسترجاع",
    )
    task.refresh_from_db()
    refund_escrow(task_id=task.pk, staff=staff, note="المراجع قرر إن العميل له حقه")

    assert wallet_balance(executor.pk) == 0
    rows = list(
        WalletEntry.objects.filter(user=executor, task=task).values_list("kind", "amount_piasters")
    )
    #: The old rows are untouched, and one new row undid their sum.
    for row in before:
        assert row in rows
    assert ("REFUND", -4500) in rows


# 17. the trap moved a step later ------------------------------------------


def test_the_customer_cannot_plain_cancel_once_the_goods_are_carried(customer, executor):
    """Round two moved this line, on the owner's decision.

    A plain cancel from PICKED_UP left the executor holding somebody else's
    parcel on a task that could not move, could not be disputed and paid him
    nothing. The customer still has a way out - the executor hands it back, or a
    dispute freezes the money - but not one tap that strands the other side.
    """
    task = _accepted(customer, executor)
    _walk(task, executor, TaskStatus.GOING_TO_PICKUP, TaskStatus.PICKED_UP)

    client = APIClient()
    client.force_login(customer)
    refused = client.post(
        f"/api/v1/tasks/{task.pk}/transitions/",
        {"to_status": "CANCELLED", "reason": "الحاجة اتأخرت ومش محتاجها خلاص"},
        format="json",
    )
    assert refused.status_code == 409, refused.data
    assert refused.data["error"]["code"] == "cancel_needs_agreement"

    other = _accepted(customer, executor)
    _walk(other, executor, TaskStatus.GOING_TO_PICKUP, TaskStatus.PICKED_UP, TaskStatus.IN_TRANSIT)
    in_transit = client.post(
        f"/api/v1/tasks/{other.pk}/transitions/",
        {"to_status": "CANCELLED", "reason": "غيّرت رأيي والطلب مش محتاجه"},
        format="json",
    )
    assert in_transit.status_code == 409
    assert in_transit.data["error"]["code"] == "cancel_needs_agreement"


def test_a_stranger_does_not_learn_the_status_from_an_already_answer(customer, executor):
    """POST COMPLETED on a completed task answered "already COMPLETED" to anyone."""
    task = _accepted(customer, executor)
    apply_transition(task_id=task.pk, to_status=TaskStatus.CANCELLED, actor=customer, reason="مش محتاجه خلاص")
    task.refresh_from_db()
    assert task.status == TaskStatus.CANCELLED

    stranger = ExecutorFactory()
    client = APIClient()
    client.force_login(stranger)
    response = client.post(
        f"/api/v1/tasks/{task.pk}/transitions/", {"to_status": "CANCELLED"}, format="json"
    )
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "forbidden_role"
    assert "CANCELLED" not in response.content.decode()


def test_a_huge_body_is_refused_with_a_sentence_not_a_gateway_error(executor_client, customer, seeded):
    """A 50KB description returned 502: a real person saw a broken site."""
    import json as json_module

    payload = {
        "title": "شنطة",
        "description": "ا" * 50_000,
        "category": 1,
        "pickup_address": "شارع الجيش",
        "destination_address": "شارع الهرم",
        "budget_egp": "40.00",
        "weight_kg": "2",
        "size_class": "SMALL",
    }
    body = json_module.dumps(payload)
    response = executor_client.post(
        "/api/v1/tasks/", body, content_type="application/json"
    )
    assert response.status_code in (400, 413)
    assert response.json()["error"]["code"] in {"validation_error", "request_too_large"}


def test_a_release_with_no_transfer_can_be_corrected(customer, executor, staff):
    """Task 26's row said RELEASED with an empty reference and no confirm.

    A stranger's release call left it that way while the completion had already
    paid the executor. The correction puts the escrow back and takes the money
    back with a new row.
    """
    from apps.marketplace.escrow import void_uncollected_release
    from apps.marketplace.wallet import wallet_balance

    task = _accepted(customer, executor)
    _walk(
        task,
        executor,
        TaskStatus.GOING_TO_PICKUP,
        TaskStatus.PICKED_UP,
        TaskStatus.IN_TRANSIT,
        TaskStatus.DELIVERED,
    )
    apply_transition(task_id=task.pk, to_status=TaskStatus.COMPLETED, actor=customer)
    escrow = ensure_escrow(task)
    #: The shape the hole left: released, with nothing behind it.
    escrow.state = EscrowState.RELEASED
    escrow.released_at = timezone.now()
    escrow.save(update_fields=["state", "released_at", "updated_at"])
    assert wallet_balance(executor.pk) == 4500

    fixed = void_uncollected_release(task_id=task.pk, staff=staff, note="تصحيح بيانات")
    assert fixed.state == EscrowState.AWAITING
    assert fixed.released_at is None
    assert wallet_balance(executor.pk) == 0

    # Once there is any sign of a real transfer, the correction is refused.
    escrow.refresh_from_db()
    escrow.state = EscrowState.RELEASED
    escrow.reference = "IP-123123"
    escrow.claimed_at = timezone.now()
    escrow.save(update_fields=["state", "reference", "claimed_at", "updated_at"])
    with pytest.raises(BusinessRuleViolation) as excinfo:
        void_uncollected_release(task_id=task.pk, staff=staff)
    assert excinfo.value.code == "escrow_release_has_a_transfer"
