"""Ratings after a completed task (PRD 5)."""

from __future__ import annotations

import pytest
from rest_framework.test import APIClient

from apps.marketplace.models import TaskRating
from apps.marketplace.offers import ExecutorHistory
from apps.marketplace.services import (
    executor_histories,
    publish_task,
    select_offer,
    submit_offer,
)
from apps.marketplace.state_service import apply_transition
from core.statuses import TaskStatus
from tests.factories import ExecutorFactory, TaskFactory

pytestmark = pytest.mark.django_db


@pytest.fixture
def completed_task(seeded, customer):
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    executor = ExecutorFactory()
    offer = submit_offer(task_id=task.pk, executor=executor, amount_egp="60.00")
    select_offer(offer_id=offer.pk, customer=customer)
    for status in (
        TaskStatus.GOING_TO_PICKUP,
        TaskStatus.PICKED_UP,
        TaskStatus.IN_TRANSIT,
        TaskStatus.DELIVERED,
    ):
        apply_transition(task_id=task.pk, to_status=status, actor=executor)
    apply_transition(task_id=task.pk, to_status=TaskStatus.COMPLETED, actor=customer)
    task.refresh_from_db()
    return task, executor


def client_for(user):
    client = APIClient()
    client.force_login(user)
    return client


def test_customer_rates_the_executor(completed_task, customer):
    task, executor = completed_task
    response = client_for(customer).post(
        f"/api/v1/tasks/{task.pk}/ratings/",
        {"score": 5, "comment": "وصل بسرعة وبحالة كويسة."},
        format="json",
    )
    assert response.status_code == 201, response.json()
    rating = TaskRating.objects.get(pk=response.json()["id"])
    assert rating.ratee_id == executor.pk
    assert executor.notifications.filter(kind="RATING_RECEIVED").exists()


def test_executor_rates_the_customer_back(completed_task, customer):
    task, executor = completed_task
    response = client_for(executor).post(
        f"/api/v1/tasks/{task.pk}/ratings/", {"score": 4}, format="json"
    )
    assert response.status_code == 201, response.json()
    assert TaskRating.objects.get(pk=response.json()["id"]).ratee_id == customer.pk


def test_a_task_on_the_way_cannot_be_rated(seeded, customer):
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    response = client_for(customer).post(
        f"/api/v1/tasks/{task.pk}/ratings/", {"score": 5}, format="json"
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "task_not_rateable"


def test_one_rating_per_person_per_task(completed_task, customer):
    task, _ = completed_task
    client_for(customer).post(f"/api/v1/tasks/{task.pk}/ratings/", {"score": 5}, format="json")
    response = client_for(customer).post(
        f"/api/v1/tasks/{task.pk}/ratings/", {"score": 1}, format="json"
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "rating_already_given"


def test_a_stranger_cannot_rate(completed_task):
    task, _ = completed_task
    response = client_for(ExecutorFactory()).post(
        f"/api/v1/tasks/{task.pk}/ratings/", {"score": 5}, format="json"
    )
    assert response.status_code == 403


def test_scores_outside_one_to_five_are_refused(completed_task, customer):
    task, _ = completed_task
    for bad in (0, 6):
        response = client_for(customer).post(
            f"/api/v1/tasks/{task.pk}/ratings/", {"score": bad}, format="json"
        )
        assert response.status_code == 400


def test_ratings_move_reliability_without_replacing_the_record(completed_task, customer):
    task, executor = completed_task
    before = executor_histories([executor.pk])[executor.pk]
    client_for(customer).post(
        f"/api/v1/tasks/{task.pk}/ratings/", {"score": 5}, format="json"
    )
    after = executor_histories([executor.pk])[executor.pk]
    assert after.rating_count == 1
    assert after.rating_average == 5.0
    assert after.completion_share == before.completion_share
    # Five stars lift reliability, but the finished work still carries most of it.
    assert after.reliability > before.reliability
    assert after.reliability < after.completion_share + 0.2


def test_a_bad_rating_pulls_reliability_down():
    plain = ExecutorHistory(completed=4, cancelled=0)
    rated = ExecutorHistory(completed=4, cancelled=0, rating_average=1.0, rating_count=3)
    assert rated.reliability < plain.reliability
