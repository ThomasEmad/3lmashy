"""The transition table is the specification; these tests pin it exactly."""

import pytest

from core.exceptions import InvalidTransition
from core.state_machine import TRANSITIONS, allowed_targets, assert_allowed, is_allowed
from core.statuses import TaskStatus

SPEC = {
    "CREATED": {"PUBLISHED", "CANCELLED", "INTERVENTION_REQUIRED"},
    "PUBLISHED": {"RECEIVING_OFFERS", "EXPIRED", "CANCELLED", "INTERVENTION_REQUIRED"},
    "RECEIVING_OFFERS": {
        "OFFER_SELECTED",
        "EXPIRED",
        "CANCELLED",
        "INTERVENTION_REQUIRED",
    },
    "OFFER_SELECTED": {"ACCEPTED", "CANCELLED", "INTERVENTION_REQUIRED"},
    # RECEIVING_OFFERS: «مش قادر أكمّل» hands the errand back to the market.
    "ACCEPTED": {"GOING_TO_PICKUP", "CANCELLED", "INTERVENTION_REQUIRED", "RECEIVING_OFFERS"},
    # The customer can call it off before the goods are in the executor's hands.
    "GOING_TO_PICKUP": {"PICKED_UP", "CANCELLED", "INTERVENTION_REQUIRED", "FAILED_DELIVERY"},
    "PICKED_UP": {"IN_TRANSIT", "CANCELLED", "INTERVENTION_REQUIRED", "FAILED_DELIVERY"},
    "IN_TRANSIT": {"DELIVERED", "CANCELLED", "INTERVENTION_REQUIRED", "FAILED_DELIVERY"},
    "DELIVERED": {"COMPLETED", "DISPUTED"},
    "COMPLETED": {"DISPUTED"},
    "CANCELLED": set(),
    "EXPIRED": {"CANCELLED", "PUBLISHED"},
    "DISPUTED": {"COMPLETED", "CANCELLED"},
    "INTERVENTION_REQUIRED": {"CANCELLED"},
    "FRAUD_REVIEW": set(),
    # IN_TRANSIT is the executor's second attempt; CANCELLED is either side
    # ending it. Every exit from here used to be staff-only, so both people
    # were stuck on a task nobody could move.
    "FAILED_DELIVERY": {"IN_TRANSIT", "INTERVENTION_REQUIRED", "CANCELLED"},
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


def test_staff_intervention_is_reachable_before_acceptance():
    for status in ("CREATED", "PUBLISHED", "RECEIVING_OFFERS", "OFFER_SELECTED"):
        assert "INTERVENTION_REQUIRED" in allowed_targets(status), status


def test_intervention_can_resume_where_it_was_interrupted():
    with_origin = allowed_targets("INTERVENTION_REQUIRED", intervention_origin="PUBLISHED")
    assert {"CANCELLED", "PUBLISHED"} <= set(with_origin)
    assert "COMPLETED" not in with_origin

    without_origin = allowed_targets("INTERVENTION_REQUIRED")
    assert "CANCELLED" in without_origin
    assert "PUBLISHED" not in without_origin
    assert not is_allowed(
        "INTERVENTION_REQUIRED", "COMPLETED", intervention_origin="PUBLISHED"
    )


def test_dead_end_statuses_now_have_exits():
    disputed = set(allowed_targets("DISPUTED"))
    assert {"COMPLETED", "CANCELLED"} <= disputed

    expired = set(allowed_targets("EXPIRED"))
    assert {"CANCELLED", "PUBLISHED"} <= expired

    failed = set(allowed_targets("FAILED_DELIVERY"))
    assert {"INTERVENTION_REQUIRED", "CANCELLED"} <= failed

    # Nothing new leaks in beyond the fraud-review edge.
    assert disputed - {"COMPLETED", "CANCELLED"} == {"FRAUD_REVIEW"}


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
