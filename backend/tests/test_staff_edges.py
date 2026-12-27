"""Staff-only edges: intervention from any live status, and exits from the
statuses that used to be dead ends."""

from __future__ import annotations

import pytest

from apps.marketplace.models import TaskStateHistory
from apps.marketplace.services import accept_task, create_task, publish_task
from tests.factories import TaskFactory

pytestmark = pytest.mark.django_db


def _draft(customer, category):
    return create_task(
        customer=customer,
        category_id=category.id,
        title="توصيل طلب",
        category_data={"item_description": "شنطة"},
        pickup_address="شارع الجيش",
        destination_address="شارع الهرم",
        budget_egp="70.00",
    )


def _published(customer, category):
    task = _draft(customer, category)
    return publish_task(task_id=task.pk, customer=customer)


def _in_transit(customer, executor, category):
    task = _published(customer, category)
    accept_task(task_id=task.pk, executor=executor)
    for status in ("GOING_TO_PICKUP", "PICKED_UP", "IN_TRANSIT"):
        from apps.marketplace.state_service import apply_transition

        apply_transition(task_id=task.pk, to_status=status, actor=executor)
    task.refresh_from_db()
    return task


# --- 1. intervention is reachable before acceptance -------------------------


def test_staff_can_intervene_on_a_published_task(staff_client, customer, seeded):
    task = _published(customer, seeded["delivery"])

    response = staff_client.post(
        f"/api/v1/admin/tasks/{task.pk}/intervene/",
        {"reason": "الطلب يحتوي على منتج ممنوع"},
        format="json",
    )
    assert response.status_code == 200, response.data
    assert response.data["status"] == "INTERVENTION_REQUIRED"

    task.refresh_from_db()
    assert task.status == "INTERVENTION_REQUIRED"
    assert task.intervention_origin == "PUBLISHED"
    assert TaskStateHistory.objects.filter(
        task=task, from_status="PUBLISHED", to_status="INTERVENTION_REQUIRED"
    ).count() == 1


def test_staff_can_intervene_on_a_created_task(staff_client, customer, seeded):
    task = _draft(customer, seeded["delivery"])
    response = staff_client.post(
        f"/api/v1/admin/tasks/{task.pk}/intervene/",
        {"reason": "الطلب مخالف للسياسة"},
        format="json",
    )
    assert response.status_code == 200, response.data
    task.refresh_from_db()
    assert task.intervention_origin == "CREATED"


# --- 2. intervention exits --------------------------------------------------


def test_staff_resumes_an_intervened_task_to_its_origin(staff_client, customer, seeded):
    task = _published(customer, seeded["delivery"])
    staff_client.post(
        f"/api/v1/admin/tasks/{task.pk}/intervene/",
        {"reason": "مراجعة سريعة للطلب"},
        format="json",
    )

    resumed = staff_client.post(
        f"/api/v1/tasks/{task.pk}/transitions/", {"to_status": "PUBLISHED"}, format="json"
    )
    assert resumed.status_code == 200, resumed.data
    task.refresh_from_db()
    assert task.status == "PUBLISHED"
    assert task.intervention_origin == ""


def test_staff_can_cancel_an_intervened_task(staff_client, customer, seeded):
    task = _published(customer, seeded["delivery"])
    staff_client.post(
        f"/api/v1/admin/tasks/{task.pk}/intervene/",
        {"reason": "محتوى ممنوع نهائي"},
        format="json",
    )
    cancelled = staff_client.post(
        f"/api/v1/tasks/{task.pk}/transitions/", {"to_status": "CANCELLED"}, format="json"
    )
    assert cancelled.status_code == 200, cancelled.data
    task.refresh_from_db()
    assert task.status == "CANCELLED"


# --- 3. expired and disputed exits ------------------------------------------


def test_staff_can_relist_an_expired_task(staff_client, customer, seeded):
    task = _published(customer, seeded["delivery"])
    expired = staff_client.post(
        f"/api/v1/tasks/{task.pk}/transitions/", {"to_status": "EXPIRED"}, format="json"
    )
    assert expired.status_code == 200, expired.data

    relisted = staff_client.post(
        f"/api/v1/tasks/{task.pk}/transitions/", {"to_status": "PUBLISHED"}, format="json"
    )
    assert relisted.status_code == 200, relisted.data
    task.refresh_from_db()
    assert task.status == "PUBLISHED"


def test_staff_can_complete_a_disputed_task(staff_client, customer, executor, seeded):
    task = _in_transit(customer, executor, seeded["delivery"])
    from apps.marketplace.state_service import apply_transition

    apply_transition(task_id=task.pk, to_status="DELIVERED", actor=executor)
    apply_transition(task_id=task.pk, to_status="DISPUTED", actor=customer)

    resolved = staff_client.post(
        f"/api/v1/tasks/{task.pk}/transitions/", {"to_status": "COMPLETED"}, format="json"
    )
    assert resolved.status_code == 200, resolved.data
    task.refresh_from_db()
    assert task.status == "COMPLETED"


def test_staff_can_cancel_a_failed_delivery(staff_client, customer, executor, seeded):
    task = _published(customer, seeded["delivery"])
    accept_task(task_id=task.pk, executor=executor)
    from apps.marketplace.state_service import apply_transition

    apply_transition(task_id=task.pk, to_status="GOING_TO_PICKUP", actor=executor)
    apply_transition(task_id=task.pk, to_status="FAILED_DELIVERY", actor=executor)

    cancelled = staff_client.post(
        f"/api/v1/tasks/{task.pk}/transitions/", {"to_status": "CANCELLED"}, format="json"
    )
    assert cancelled.status_code == 200, cancelled.data


# --- 4. the edges are staff-only --------------------------------------------


def test_customer_cannot_drive_a_staff_only_edge(customer_client, customer, staff, seeded):
    task = _published(customer, seeded["delivery"])
    from apps.audit.services import intervene_on_task

    intervene_on_task(staff=staff, task_id=task.pk, reason="مراجعة مطلوبة للطلب")
    before = TaskStateHistory.objects.filter(task=task).count()

    for target in ("PUBLISHED", "CANCELLED"):
        response = customer_client.post(
            f"/api/v1/tasks/{task.pk}/transitions/", {"to_status": target}, format="json"
        )
        assert response.status_code == 403, (target, response.data)
        assert response.data["error"]["code"] == "forbidden_role"

    task.refresh_from_db()
    assert task.status == "INTERVENTION_REQUIRED"
    assert TaskStateHistory.objects.filter(task=task).count() == before


def test_executor_cannot_drive_a_staff_only_edge(executor_client, customer, executor, seeded):
    task = _in_transit(customer, executor, seeded["delivery"])
    from apps.marketplace.state_service import apply_transition

    apply_transition(task_id=task.pk, to_status="DELIVERED", actor=executor)
    apply_transition(task_id=task.pk, to_status="DISPUTED", actor=customer)
    before = TaskStateHistory.objects.filter(task=task).count()

    response = executor_client.post(
        f"/api/v1/tasks/{task.pk}/transitions/", {"to_status": "COMPLETED"}, format="json"
    )
    assert response.status_code == 403
    task.refresh_from_db()
    assert task.status == "DISPUTED"
    assert TaskStateHistory.objects.filter(task=task).count() == before


def test_executor_cannot_relist_an_expired_task(executor_client, customer, staff, seeded):
    task = _published(customer, seeded["delivery"])
    from apps.marketplace.state_service import apply_transition

    apply_transition(task_id=task.pk, to_status="EXPIRED", actor=staff)
    response = executor_client.post(
        f"/api/v1/tasks/{task.pk}/transitions/", {"to_status": "PUBLISHED"}, format="json"
    )
    assert response.status_code == 403
    task.refresh_from_db()
    assert task.status == "EXPIRED"


def test_database_requires_an_intervention_origin(customer, seeded):
    from django.db import IntegrityError

    with pytest.raises(IntegrityError):
        TaskFactory(
            customer=customer,
            category=seeded["delivery"],
            status="INTERVENTION_REQUIRED",
            intervention_origin="",
        )


def test_staff_can_lift_a_sign_in_lock(staff_client, customer):
    """The lockout needed an unlock the first day it shipped."""
    from django.utils import timezone

    customer.failed_login_count = 4
    customer.failed_login_locked_until = timezone.now() + timezone.timedelta(minutes=10)
    customer.save(update_fields=["failed_login_count", "failed_login_locked_until"])

    response = staff_client.post(
        "/api/v1/admin/users/unlock/", {"phone": customer.phone}, format="json"
    )
    assert response.status_code == 200, response.data
    customer.refresh_from_db()
    assert customer.failed_login_locked_until is None
    assert customer.failed_login_count == 0


def test_a_staff_account_without_an_authenticator_cannot_lift_a_lock(customer):
    from django.utils import timezone

    from apps.accounts.models import User
    from rest_framework.test import APIClient

    staff = User.objects.create_user(
        phone="+201000000778",
        password="StaffPass!2026",
        name="Support",
        role="STAFF",
        staff_role="SUPPORT_AGENT",
    )
    customer.failed_login_locked_until = timezone.now() + timezone.timedelta(minutes=10)
    customer.save(update_fields=["failed_login_locked_until"])

    client = APIClient()
    client.force_login(staff)
    response = client.post("/api/v1/admin/users/unlock/", {"phone": customer.phone}, format="json")
    assert response.status_code == 403
    assert response.data["error"]["code"] == "totp_required"


def test_staff_read_the_real_address_on_a_task(staff_client, customer, seeded):
    """The admin serializer had no request, so the address was redacted for staff too.

    Staff are on the task: the address is theirs to read, and the disputes they
    decide depend on it.
    """
    from tests.test_tasks import _published_task

    task = _published_task(customer, seeded["delivery"])
    response = staff_client.get(f"/api/v1/admin/tasks/{task.pk}/")
    assert response.status_code == 200, response.data
    assert response.data["location_is_approximate"] is False
    assert response.data["pickup_address"] == task.pickup_address


def test_staff_can_close_a_task_stuck_in_dispute(staff_client, customer, executor, seeded):
    """Task 41 sat in DISPUTED with no dispute row: nobody could move it.

    The intervention form could only send it to intervention, fraud review or
    expiry, and the machine refuses DISPUTED -> EXPIRED. Staff can now close it
    as completed or cancelled, with the reason on the record.
    """
    from apps.marketplace.services import publish_task, select_offer, submit_offer
    from apps.marketplace.state_service import apply_transition
    from apps.trust.models import Dispute
    from tests.factories import TaskFactory

    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    offer = submit_offer(task_id=task.pk, executor=executor, amount_egp="40.00")
    select_offer(offer_id=offer.pk, customer=customer)
    #: The shape of the original hole: DISPUTED with no dispute record.
    from apps.marketplace.models import Task as TaskModel

    TaskModel.objects.filter(pk=task.pk).update(status="DISPUTED")
    assert not Dispute.objects.filter(task=task).exists()

    response = staff_client.post(
        f"/api/v1/admin/tasks/{task.pk}/intervene/",
        {"reason": "طلب تجربة فضل في حالة نزاع من غير سجل، وبنقفله", "target_status": "CANCELLED"},
        format="json",
    )
    assert response.status_code == 200, response.data
    task.refresh_from_db()
    assert task.status == "CANCELLED"
