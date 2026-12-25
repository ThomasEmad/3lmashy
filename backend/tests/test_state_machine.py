"""The transition table is the specification; these tests pin it exactly."""

import pytest

from core.exceptions import InvalidTransition
from core.state_machine import TRANSITIONS, allowed_targets, assert_allowed, is_allowed
from core.statuses import TaskStatus

SPEC = {
    "CREATED": {"PUBLISHED", "CANCELLED"},
    "PUBLISHED": {"RECEIVING_OFFERS", "EXPIRED", "CANCELLED"},
    "RECEIVING_OFFERS": {"OFFER_SELECTED", "EXPIRED", "CANCELLED"},
    "OFFER_SELECTED": {"ACCEPTED", "CANCELLED"},
    "ACCEPTED": {"GOING_TO_PICKUP", "CANCELLED", "INTERVENTION_REQUIRED"},
    "GOING_TO_PICKUP": {"PICKED_UP", "INTERVENTION_REQUIRED", "FAILED_DELIVERY"},
    "PICKED_UP": {"IN_TRANSIT", "INTERVENTION_REQUIRED", "FAILED_DELIVERY"},
    "IN_TRANSIT": {"DELIVERED", "INTERVENTION_REQUIRED", "FAILED_DELIVERY"},
    "DELIVERED": {"COMPLETED", "DISPUTED"},
    "COMPLETED": {"DISPUTED"},
    "CANCELLED": set(),
    "EXPIRED": set(),
    "DISPUTED": set(),
    "INTERVENTION_REQUIRED": set(),
    "FRAUD_REVIEW": set(),
    "FAILED_DELIVERY": set(),
}


def test_table_matches_the_specification():
    for status, targets in SPEC.items():
        assert set(TRANSITIONS[status]) == targets, status
    assert set(TRANSITIONS) == set(SPEC)


def test_every_status_is_covered():
    assert set(TRANSITIONS) == set(TaskStatus.values)


@pytest.mark.parametrize("status", [s for s in SPEC if s not in {"COMPLETED", "CANCELLED", "FRAUD_REVIEW"}])
def test_fraud_review_is_reachable_from_every_other_status(status):
    assert TaskStatus.FRAUD_REVIEW in allowed_targets(status)


@pytest.mark.parametrize("status", ["COMPLETED", "CANCELLED"])
def test_fraud_review_is_not_reachable_from_terminal_statuses(status):
    assert TaskStatus.FRAUD_REVIEW not in allowed_targets(status)


def test_fraud_review_returns_only_to_its_recorded_origin():
    assert allowed_targets("FRAUD_REVIEW", "PICKED_UP") == frozenset({"PICKED_UP"})
    assert allowed_targets("FRAUD_REVIEW") == frozenset()
    assert not is_allowed("FRAUD_REVIEW", "COMPLETED", "PICKED_UP")


@pytest.mark.parametrize(
    "source,target",
    [
        ("PUBLISHED", "DELIVERED"),
        ("CREATED", "ACCEPTED"),
        ("PUBLISHED", "PICKED_UP"),
        ("COMPLETED", "CANCELLED"),
        ("IN_TRANSIT", "COMPLETED"),
        ("OFFER_SELECTED", "PUBLISHED"),
    ],
)
def test_illegal_transitions_are_rejected(source, target):
    with pytest.raises(InvalidTransition) as exc:
        assert_allowed(source, target)
    assert exc.value.details["from"] == source
    assert exc.value.details["to"] == target


def test_unknown_status_is_rejected():
    with pytest.raises(InvalidTransition):
        assert_allowed("PUBLISHED", "TELEPORTED")
