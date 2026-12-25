"""Acceptance criterion 5 and the admin surface."""

from __future__ import annotations

import pytest

from apps.audit.models import AuditLog
from apps.marketplace.models import TaskStateHistory
from apps.marketplace.services import accept_task, create_task, publish_task
from tests.factories import UserFactory

pytestmark = pytest.mark.django_db


def _accepted_task(customer, executor, category):
    task = create_task(
        customer=customer,
        category_id=category.id,
        title="توصيل طلب",
        category_data={"item_description": "شنطة"},
        pickup_address="شارع الجيش",
        budget_egp="70.00",
    )
    publish_task(task_id=task.pk, customer=customer)
    return accept_task(task_id=task.pk, executor=executor)


def test_intervention_writes_an_audit_row_and_a_history_row(
    staff_client, staff, customer, executor, seeded
):
    task = _accepted_task(customer, executor, seeded["delivery"])

    response = staff_client.post(
        f"/api/v1/admin/tasks/{task.pk}/intervene/",
        {"reason": "العميل أبلغ عن محتوى ممنوع في الشنطة"},
        format="json",
    )
    assert response.status_code == 200, response.data
    assert response.data["status"] == "INTERVENTION_REQUIRED"

    audit = AuditLog.objects.filter(action="task.intervene", entity_id=str(task.pk))
    assert audit.count() == 1
    entry = audit.first()
    assert entry.actor_id == staff.pk
    assert entry.before_state["status"] == "ACCEPTED"
    assert entry.after_state["status"] == "INTERVENTION_REQUIRED"
    assert "ممنوع" in entry.reason

    history = TaskStateHistory.objects.filter(task=task, to_status="INTERVENTION_REQUIRED")
    assert history.count() == 1
    assert history.first().actor_id == staff.pk
    assert history.first().from_status == "ACCEPTED"


def test_intervention_requires_a_real_reason(staff_client, customer, executor, seeded):
    task = _accepted_task(customer, executor, seeded["delivery"])

    response = staff_client.post(
        f"/api/v1/admin/tasks/{task.pk}/intervene/", {"reason": "خطأ"}, format="json"
    )
    assert response.status_code == 400
    assert response.data["error"]["code"] == "validation_error"

    task.refresh_from_db()
    assert task.status == "ACCEPTED"
    assert AuditLog.objects.filter(action="task.intervene").count() == 0
    assert not TaskStateHistory.objects.filter(
        task=task, to_status="INTERVENTION_REQUIRED"
    ).exists()


def test_intervention_on_an_illegal_status_changes_nothing(staff_client, customer, seeded):
    task = create_task(
        customer=customer,
        category_id=seeded["delivery"].id,
        title="مسودة",
        category_data={"item_description": "حاجة"},
        pickup_address="شارع الجيش",
        budget_egp="40.00",
    )
    response = staff_client.post(
        f"/api/v1/admin/tasks/{task.pk}/intervene/",
        {"reason": "سبب واضح ومكتوب بالتفصيل"},
        format="json",
    )
    assert response.status_code == 409
    assert response.data["error"]["code"] == "invalid_transition"
    assert AuditLog.objects.filter(action="task.intervene").count() == 0
    task.refresh_from_db()
    assert task.status == "CREATED"


def test_dashboard_counters(staff_client, customer, executor, seeded):
    _accepted_task(customer, executor, seeded["delivery"])

    response = staff_client.get("/api/v1/admin/dashboard/")
    assert response.status_code == 200
    body = response.data
    assert body["tasks"]["total"] == 1
    assert body["tasks"]["active"] == 1
    assert body["tasks"]["by_status"]["ACCEPTED"] == 1
    assert body["categories"]["total"] == 4
    assert body["users"]["total"] >= 3


def test_staff_user_list_shows_verification_status(staff_client, customer, seeded):
    response = staff_client.get("/api/v1/admin/users/")
    assert response.status_code == 200
    row = next(item for item in response.data["results"] if item["id"] == customer.pk)
    assert row["verification_status"] == "VERIFIED"
    assert row["role"] == "CUSTOMER"


def test_non_staff_cannot_reach_the_admin_api(customer_client, executor_client):
    for client in (customer_client, executor_client):
        assert client.get("/api/v1/admin/dashboard/").status_code == 403
        assert client.get("/api/v1/admin/users/").status_code == 403
        assert client.get("/api/v1/admin/tasks/").status_code == 403


def test_staff_actions_are_audited(staff_client, seeded):
    staff_client.get("/api/v1/admin/dashboard/")
    staff_client.get("/api/v1/admin/tasks/")
    actions = set(AuditLog.objects.values_list("action", flat=True))
    assert {"admin.dashboard.view", "admin.task.list"} <= actions


def test_staff_can_deactivate_a_category(staff_client, seeded):
    category = seeded["errand"]
    response = staff_client.post(
        f"/api/v1/admin/categories/{category.pk}/activation/", {"is_active": False}, format="json"
    )
    assert response.status_code == 200
    assert response.data["is_active"] is False

    category.refresh_from_db()
    assert category.is_active is False
    assert AuditLog.objects.filter(
        action="category.deactivate", entity_id=str(category.pk)
    ).exists()

    public = staff_client.get("/api/v1/categories/")
    assert category.pk not in [row["id"] for row in public.data]


def test_public_category_list_is_seeded_and_open(api_client, seeded):
    response = api_client.get("/api/v1/categories/")
    assert response.status_code == 200
    slugs = [row["slug"] for row in response.data]
    assert slugs == ["delivery", "purchase-and-deliver", "errand", "custom"]
    assert all(row["required_fields"] for row in response.data)


def test_health_endpoints(api_client):
    assert api_client.get("/healthz").status_code == 200
    ready = api_client.get("/readyz")
    assert ready.status_code == 200
    assert ready.json()["checks"]["database"] == "ok"
