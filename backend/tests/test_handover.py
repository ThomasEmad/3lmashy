"""Pickup and delivery hand-over codes, and evidence (PRD 6/15)."""

from __future__ import annotations

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.marketplace.models import Task, TaskCode
from apps.marketplace.services import publish_task, record_evidence, select_offer, submit_offer
from apps.marketplace.state_service import apply_transition
from core.statuses import TaskStatus
from tests.factories import ExecutorFactory, TaskFactory

pytestmark = pytest.mark.django_db


@pytest.fixture
def accepted_task(seeded, customer):
    """A task assigned to an executor and already on the way to pickup."""
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    executor = ExecutorFactory()
    offer = submit_offer(task_id=task.pk, executor=executor, amount_egp="65.00")
    select_offer(offer_id=offer.pk, customer=customer)
    apply_transition(
        task_id=task.pk, to_status=TaskStatus.GOING_TO_PICKUP, actor=executor
    )
    task.refresh_from_db()
    return task, executor


def client_for(user):
    client = APIClient()
    client.force_login(user)
    return client


def test_customer_reads_a_code_and_it_is_not_stored_in_clear(accepted_task, customer):
    task, _ = accepted_task
    response = client_for(customer).get(f"/api/v1/tasks/{task.pk}/codes/PICKUP/")
    assert response.status_code == 200
    code = response.json()["code"]
    assert len(code) == 6

    record = TaskCode.objects.filter(task=task, kind="PICKUP").first()
    assert record is not None
    assert code not in record.code_hash


def test_executor_cannot_read_the_customer_code(accepted_task):
    task, executor = accepted_task
    response = client_for(executor).get(f"/api/v1/tasks/{task.pk}/codes/PICKUP/")
    assert response.status_code == 403


def test_pickup_needs_the_right_code(accepted_task, customer):
    task, executor = accepted_task
    code = client_for(customer).get(f"/api/v1/tasks/{task.pk}/codes/PICKUP/").json()["code"]
    client = client_for(executor)

    wrong = client.post(
        f"/api/v1/tasks/{task.pk}/transitions/",
        {"to_status": "PICKED_UP", "code": "000000"},
        format="json",
    )
    assert wrong.status_code == 422
    assert wrong.json()["error"]["code"] == "task_code_invalid"
    task.refresh_from_db()
    assert task.status == TaskStatus.GOING_TO_PICKUP

    right = client.post(
        f"/api/v1/tasks/{task.pk}/transitions/",
        {"to_status": "PICKED_UP", "code": code},
        format="json",
    )
    assert right.status_code == 200
    task.refresh_from_db()
    assert task.status == TaskStatus.PICKED_UP


def test_a_used_code_cannot_be_replayed(accepted_task, customer):
    task, executor = accepted_task
    code = client_for(customer).get(f"/api/v1/tasks/{task.pk}/codes/PICKUP/").json()["code"]
    client = client_for(executor)
    client.post(
        f"/api/v1/tasks/{task.pk}/transitions/", {"to_status": "PICKED_UP", "code": code}, format="json"
    )
    client.post(
        f"/api/v1/tasks/{task.pk}/transitions/", {"to_status": "IN_TRANSIT"}, format="json"
    )
    replay = client.post(
        f"/api/v1/tasks/{task.pk}/transitions/", {"to_status": "PICKED_UP", "code": code}, format="json"
    )
    assert replay.status_code in (409, 422)


def test_too_many_wrong_tries_lock_the_code(accepted_task, customer, settings):
    settings.TASK_CODE_MAX_ATTEMPTS = 2
    task, executor = accepted_task
    client_for(customer).get(f"/api/v1/tasks/{task.pk}/codes/PICKUP/")
    client = client_for(executor)
    for _ in range(2):
        client.post(
            f"/api/v1/tasks/{task.pk}/transitions/",
            {"to_status": "PICKED_UP", "code": "111111"},
            format="json",
        )
    locked = client.post(
        f"/api/v1/tasks/{task.pk}/transitions/",
        {"to_status": "PICKED_UP", "code": "111111"},
        format="json",
    )
    assert locked.json()["error"]["code"] == "task_code_locked"


def test_an_expired_code_is_refused(accepted_task, customer):
    task, executor = accepted_task
    client_for(customer).get(f"/api/v1/tasks/{task.pk}/codes/PICKUP/")
    TaskCode.objects.filter(task=task, kind="PICKUP").update(expires_at=timezone.now())
    response = client_for(executor).post(
        f"/api/v1/tasks/{task.pk}/transitions/",
        {"to_status": "PICKED_UP", "code": "123456"},
        format="json",
    )
    assert response.json()["error"]["code"] == "task_code_expired"


def test_evidence_can_be_added_and_read_back(accepted_task, customer):
    task, executor = accepted_task
    created = client_for(executor).post(
        f"/api/v1/tasks/{task.pk}/evidence/",
        {"kind": "PICKUP_PHOTO", "file_reference": "https://example.test/pickup.jpg", "note": "صورة الشنطة"},
        format="json",
    )
    assert created.status_code == 201
    assert created.json()["kind"] == "PICKUP_PHOTO"

    rows = client_for(customer).get(f"/api/v1/tasks/{task.pk}/evidence/").json()
    assert len(rows) == 1
    assert rows[0]["file_reference"] == "https://example.test/pickup.jpg"


def test_evidence_note_cannot_carry_a_phone_number(accepted_task):
    task, executor = accepted_task
    response = client_for(executor).post(
        f"/api/v1/tasks/{task.pk}/evidence/",
        {"kind": "OTHER", "file_reference": "x", "note": "كلمني 01012345678"},
        format="json",
    )
    assert response.status_code == 400


def test_reading_the_code_twice_gives_the_same_digits(accepted_task, customer):
    """A page reload must not silently kill the code the executor is typing."""
    task, executor = accepted_task
    client = client_for(customer)
    first = client.get(f"/api/v1/tasks/{task.pk}/codes/PICKUP/").json()["code"]
    second = client.get(f"/api/v1/tasks/{task.pk}/codes/PICKUP/").json()["code"]
    assert first == second

    response = client_for(executor).post(
        f"/api/v1/tasks/{task.pk}/transitions/",
        {"to_status": TaskStatus.PICKED_UP, "code": second},
        format="json",
    )
    assert response.status_code == 200, response.json()
    assert response.json()["status"] == TaskStatus.PICKED_UP


def test_asking_for_a_new_code_replaces_the_old_one(accepted_task, customer):
    task, executor = accepted_task
    client = client_for(customer)
    old = client.get(f"/api/v1/tasks/{task.pk}/codes/PICKUP/").json()["code"]
    fresh = client.get(f"/api/v1/tasks/{task.pk}/codes/PICKUP/?regenerate=1").json()["code"]
    assert fresh != old

    response = client_for(executor).post(
        f"/api/v1/tasks/{task.pk}/transitions/",
        {"to_status": TaskStatus.PICKED_UP, "code": old},
        format="json",
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "task_code_invalid"


def test_too_many_wrong_tries_locks_the_code(accepted_task, customer):
    task, executor = accepted_task
    client_for(customer).get(f"/api/v1/tasks/{task.pk}/codes/PICKUP/")
    executor_client = client_for(executor)
    codes = []
    for _ in range(6):
        response = executor_client.post(
            f"/api/v1/tasks/{task.pk}/transitions/",
            {"to_status": TaskStatus.PICKED_UP, "code": "000000"},
            format="json",
        )
        codes.append(response.json()["error"]["code"])
    # Five tries are answered as a wrong code; the sixth is refused outright.
    assert codes[:5] == ["task_code_invalid"] * 5
    assert codes[-1] == "task_code_locked"
