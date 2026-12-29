"""Acceptance criterion 6: two simultaneous acceptances cannot both succeed.

These tests run real concurrent HTTP requests against PostgreSQL, using
``select_for_update`` row locking. Nothing here is simulated: two threads, two
database connections, two transactions.
"""

from __future__ import annotations

import threading
from concurrent.futures import ThreadPoolExecutor

from django.db import connections
from django.test import TransactionTestCase
from rest_framework.test import APIClient

from apps.marketplace.models import Task, TaskOffer
from apps.marketplace.services import create_task, publish_task
from tests.factories import CategoryFactory, ExecutorFactory, UserFactory


class ConcurrentAcceptanceTests(TransactionTestCase):
    reset_sequences = True

    def setUp(self) -> None:
        self.customer = UserFactory(role="CUSTOMER")
        self.executors = [ExecutorFactory(), ExecutorFactory()]
        self.category = CategoryFactory()
        task = create_task(
            customer=self.customer,
            category_id=self.category.id,
            title="توصيل شنطة",
            category_data={"item_description": "شنطة"},
            pickup_address="شارع الجيش",
            destination_address="شارع الهرم",
            budget_egp="90.00",
        )
        self.task = publish_task(task_id=task.pk, customer=self.customer)

    def _accept(self, executor, barrier, results, errors):
        client = APIClient()
        client.force_login(executor)
        try:
            barrier.wait(timeout=20)
            response = client.post(f"/api/v1/tasks/{self.task.pk}/accept/", {}, format="json")
            results.append(response.status_code)
        except Exception as exc:  # pragma: no cover - surfaced by the assertions
            errors.append(exc)
        finally:
            connections.close_all()

    def test_two_simultaneous_acceptances_cannot_both_succeed(self):
        barrier = threading.Barrier(2)
        results: list[int] = []
        errors: list[Exception] = []

        with ThreadPoolExecutor(max_workers=2) as pool:
            futures = [
                pool.submit(self._accept, executor, barrier, results, errors)
                for executor in self.executors
            ]
            for future in futures:
                future.result(timeout=60)

        assert not errors, errors
        #: One acceptance lands. The other is refused - 409 while the task is
        #: still open to offers, 403 once it belongs to somebody else and this
        #: executor may no longer even read it. Either way he cannot take it.
        assert results.count(200) == 1, results
        assert set(results) - {200} <= {403, 409}, results

        task = Task.objects.get(pk=self.task.pk)
        assert task.status == "ACCEPTED"
        assert TaskOffer.objects.filter(task=task, status="ACCEPTED").count() == 1
        assert (
            task.state_history.filter(to_status="ACCEPTED").count() == 1
        ), "exactly one acceptance must be recorded"

        winning_offer = task.accepted_offer
        assert winning_offer is not None
        assert winning_offer.executor_id in {executor.pk for executor in self.executors}
        assert task.state_history.filter(to_status="OFFER_SELECTED").count() == 1
