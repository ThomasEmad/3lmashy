"""Offers: submission, comparison, selection and ranking (PRD section 7)."""

from __future__ import annotations

from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.marketplace.models import Task, TaskOffer
from apps.marketplace.offers import (
    DEFAULT_WEIGHTS,
    ExecutorHistory,
    rank_offers,
    ranking_weights,
    score_offer,
)
from apps.marketplace.services import publish_task, select_offer, submit_offer
from core.statuses import OfferStatus, TaskStatus, UserRole
from tests.factories import ExecutorFactory, TaskFactory, UserFactory

pytestmark = pytest.mark.django_db


def published_task(customer, **kwargs) -> Task:
    task = TaskFactory(customer=customer, **kwargs)
    return publish_task(task_id=task.pk, customer=customer)


def test_executor_offer_opens_the_offer_window(seeded, customer, executor):
    task = published_task(customer)
    assert task.status == TaskStatus.PUBLISHED

    offer = submit_offer(task_id=task.pk, executor=executor, amount_egp="45.00", eta_minutes=30)

    task.refresh_from_db()
    assert task.status == TaskStatus.RECEIVING_OFFERS
    assert offer.status == OfferStatus.PENDING
    assert offer.amount_piasters == 4500
    assert offer.expires_at is not None


def test_a_second_offer_replaces_the_pending_one(seeded, customer, executor):
    task = published_task(customer)
    submit_offer(task_id=task.pk, executor=executor, amount_egp="45.00")
    submit_offer(task_id=task.pk, executor=executor, amount_egp="40.00", eta_minutes=20)

    offers = TaskOffer.objects.filter(task=task, executor=executor)
    assert offers.count() == 1
    assert offers.first().amount_piasters == 4000


def test_customer_cannot_offer_on_their_own_task(seeded, customer):
    task = published_task(customer)
    customer.role = UserRole.EXECUTOR
    customer.save(update_fields=["role"])

    from core.exceptions import BusinessRuleViolation

    with pytest.raises(BusinessRuleViolation) as excinfo:
        submit_offer(task_id=task.pk, executor=customer, amount_egp="45.00")
    assert excinfo.value.code == "own_task_offer"


def test_offer_below_the_minimum_is_rejected(seeded, customer, executor, settings):
    settings.OFFER_MIN_PIASTERS = 2000
    task = published_task(customer)

    from core.exceptions import BusinessRuleViolation

    with pytest.raises(BusinessRuleViolation) as excinfo:
        submit_offer(task_id=task.pk, executor=executor, amount_egp="5.00")
    assert excinfo.value.code == "offer_amount_out_of_range"


def test_offer_window_closes(seeded, customer, executor, settings):
    settings.OFFER_WINDOW_HOURS = 1
    task = published_task(customer)
    Task.objects.filter(pk=task.pk).update(published_at=timezone.now() - timedelta(hours=2))
    task.refresh_from_db()

    from core.exceptions import BusinessRuleViolation

    with pytest.raises(BusinessRuleViolation) as excinfo:
        submit_offer(task_id=task.pk, executor=executor, amount_egp="45.00")
    assert excinfo.value.code == "offer_window_closed"


def test_offer_message_cannot_carry_a_phone_number(seeded, customer, executor):
    task = published_task(customer)
    from core.exceptions import ValidationFailed

    with pytest.raises(ValidationFailed):
        submit_offer(
            task_id=task.pk,
            executor=executor,
            amount_egp="45.00",
            message="اتصل بي 01012345678",
        )


def test_customer_selection_assigns_the_task_and_closes_the_rest(seeded, customer):
    task = published_task(customer)
    first = ExecutorFactory()
    second = ExecutorFactory()
    cheap = submit_offer(task_id=task.pk, executor=first, amount_egp="30.00")
    dearer = submit_offer(task_id=task.pk, executor=second, amount_egp="60.00")

    task = select_offer(offer_id=cheap.pk, customer=customer)

    task.refresh_from_db()
    cheap.refresh_from_db()
    dearer.refresh_from_db()
    assert task.status == TaskStatus.ACCEPTED
    assert task.accepted_offer_id == cheap.pk
    assert cheap.status == OfferStatus.ACCEPTED
    assert dearer.status == OfferStatus.REJECTED

    history = list(task.state_history.values_list("to_status", flat=True))
    assert history[-2:] == [TaskStatus.OFFER_SELECTED, TaskStatus.ACCEPTED]


def test_another_customer_cannot_select(seeded, customer):
    task = published_task(customer)
    executor = ExecutorFactory()
    offer = submit_offer(task_id=task.pk, executor=executor, amount_egp="30.00")
    stranger = UserFactory(role="CUSTOMER")

    from core.exceptions import RoleNotAllowed

    with pytest.raises(RoleNotAllowed):
        select_offer(offer_id=offer.pk, customer=stranger)


def test_withdrawn_offer_drops_out_of_the_list(seeded, customer, executor_client, executor):
    task = published_task(customer)
    offer = submit_offer(task_id=task.pk, executor=executor, amount_egp="30.00")

    response = executor_client.post(f"/api/v1/offers/{offer.pk}/withdraw/")
    assert response.status_code == 200
    assert response.json()["status"] == OfferStatus.WITHDRAWN

    offer.refresh_from_db()
    assert offer.status == OfferStatus.WITHDRAWN


def test_ranked_list_is_not_price_order(seeded, customer):
    """A cheaper offer from an unreliable account must not automatically win."""
    task = published_task(customer)
    newcomer = ExecutorFactory(risk_score=90)
    veteran = ExecutorFactory(risk_score=0)

    submit_offer(task_id=task.pk, executor=newcomer, amount_egp="25.00", eta_minutes=180)
    submit_offer(task_id=task.pk, executor=veteran, amount_egp="50.00", eta_minutes=20)

    client = APIClient()
    client.force_login(customer)
    payload = client.get(f"/api/v1/tasks/{task.pk}/offers/").json()

    assert len(payload["offers"]) == 2
    assert payload["offers"][0]["executor"] == veteran.pk
    assert payload["offers"][0]["score"] > payload["offers"][1]["score"]
    # The customer can see why, factor by factor.
    assert set(payload["offers"][0]["factors"]) == {
        "price",
        "speed",
        "reliability",
        "trust",
        "verification",
    }
    assert payload["weights"]["price"] == pytest.approx(DEFAULT_WEIGHTS["price"])


def test_executor_sees_only_their_own_offer(seeded, customer):
    task = published_task(customer)
    mine = ExecutorFactory()
    other = ExecutorFactory()
    submit_offer(task_id=task.pk, executor=mine, amount_egp="30.00")
    submit_offer(task_id=task.pk, executor=other, amount_egp="20.00")

    client = APIClient()
    client.force_login(mine)
    payload = client.get(f"/api/v1/tasks/{task.pk}/offers/").json()

    assert [row["executor"] for row in payload["offers"]] == [mine.pk]


def test_weights_may_not_rank_on_price_alone(settings):
    settings.OFFER_RANKING_WEIGHTS = {"price": 1.0}
    with pytest.raises(ValueError):
        ranking_weights()


def test_new_executor_gets_a_fair_chance():
    """Equal offers: the account with no history is not buried by the prior."""
    weights = {"price": 0.4, "speed": 0.2, "reliability": 0.2, "trust": 0.1, "verification": 0.1}
    new_score, _ = score_offer(
        amount_piasters=5000,
        budget_piasters=5000,
        eta_minutes=30,
        history=ExecutorHistory(completed=0, cancelled=0),
        weights=weights,
    )
    weak_score, _ = score_offer(
        amount_piasters=5000,
        budget_piasters=5000,
        eta_minutes=30,
        history=ExecutorHistory(completed=1, cancelled=3),
        weights=weights,
    )
    assert new_score > weak_score


def test_expired_offer_is_marked_and_excluded(seeded, customer, executor):
    task = published_task(customer)
    offer = submit_offer(task_id=task.pk, executor=executor, amount_egp="30.00")
    TaskOffer.objects.filter(pk=offer.pk).update(expires_at=timezone.now() - timedelta(minutes=1))

    client = APIClient()
    client.force_login(customer)
    payload = client.get(f"/api/v1/tasks/{task.pk}/offers/").json()

    offer.refresh_from_db()
    assert payload["offers"] == []
    assert offer.status == OfferStatus.EXPIRED


def test_offer_endpoint_rejects_a_non_executor(seeded, customer, customer_client):
    task = published_task(customer)
    response = customer_client.post(
        f"/api/v1/tasks/{task.pk}/offers/", {"amount_egp": "30.00"}, format="json"
    )
    assert response.status_code == 403


def test_amount_is_stored_as_integer_piasters(seeded, customer, executor):
    task = published_task(customer)
    offer = submit_offer(task_id=task.pk, executor=executor, amount_egp=Decimal("42.50"))
    assert offer.amount_piasters == 4250


def test_price_factor_tells_two_offers_apart(seeded, customer):
    """Two offers under budget must not both score full on price.

    Judging price against the budget made both a 65 and a 78 pound offer draw a
    full bar; the customer read that as "equal on price", which was wrong.
    """
    task = published_task(customer)
    cheap_executor = ExecutorFactory()
    dear_executor = ExecutorFactory()
    submit_offer(task_id=task.pk, executor=cheap_executor, amount_egp="65.00", eta_minutes=45)
    submit_offer(task_id=task.pk, executor=dear_executor, amount_egp="78.00", eta_minutes=20)

    client = APIClient()
    client.force_login(customer)
    payload = client.get(f"/api/v1/tasks/{task.pk}/offers/").json()
    by_executor = {row["executor"]: row for row in payload["offers"]}

    cheap = by_executor[cheap_executor.pk]["factors"]["price"]
    dear = by_executor[dear_executor.pk]["factors"]["price"]
    assert cheap == pytest.approx(1.0)
    assert dear == pytest.approx(65 / 78, abs=1e-3)
    assert cheap > dear


def test_single_offer_scores_full_on_price(seeded, customer, executor):
    """With nothing to compare against, the executor's own view is neutral."""
    task = published_task(customer)
    offer = submit_offer(task_id=task.pk, executor=executor, amount_egp="78.00")
    from apps.marketplace.services import ranked_offers_for

    ranked = ranked_offers_for(task)
    assert ranked[0].factors["price"] == pytest.approx(1.0)


def test_each_offer_carries_the_executor_rating(seeded, customer):
    """The customer choosing sees the executor's standing, not a bare name."""
    from rest_framework.test import APIClient

    from apps.marketplace.services import select_offer

    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    executor = ExecutorFactory()
    offer = submit_offer(task_id=task.pk, executor=executor, amount_egp="60.00")
    select_offer(offer_id=offer.pk, customer=customer)

    client = APIClient()
    client.force_authenticate(customer)
    body = client.get(f"/api/v1/tasks/{task.pk}/").json()
    row = body["offers"][0]
    assert row["executor_rating"] == {"average": 0.0, "count": 0}
