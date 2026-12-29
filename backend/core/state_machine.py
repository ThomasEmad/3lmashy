"""The task state machine.

One module owns the allowed transitions. Every status change in the system goes
through ``apps.marketplace.state_service.apply_transition``, which calls
``assert_allowed`` here, so a direct API call that skips steps is rejected
exactly like any other illegal transition.

The transition table is the one specified in the project's Section 19.1 and is
implemented literally.
"""

from __future__ import annotations

from core.exceptions import InvalidTransition
from core.statuses import TaskStatus

#: The transition table. A status absent from this mapping, or mapped to an
#: empty set, is terminal.
TRANSITIONS: dict[str, frozenset[str]] = {
    TaskStatus.CREATED: frozenset(
        {TaskStatus.PUBLISHED, TaskStatus.CANCELLED, TaskStatus.INTERVENTION_REQUIRED}
    ),
    TaskStatus.PUBLISHED: frozenset(
        {
            TaskStatus.RECEIVING_OFFERS,
            TaskStatus.EXPIRED,
            TaskStatus.CANCELLED,
            TaskStatus.INTERVENTION_REQUIRED,
        }
    ),
    TaskStatus.RECEIVING_OFFERS: frozenset(
        {
            TaskStatus.OFFER_SELECTED,
            TaskStatus.EXPIRED,
            TaskStatus.CANCELLED,
            TaskStatus.INTERVENTION_REQUIRED,
        }
    ),
    TaskStatus.OFFER_SELECTED: frozenset(
        {TaskStatus.ACCEPTED, TaskStatus.CANCELLED, TaskStatus.INTERVENTION_REQUIRED}
    ),
    TaskStatus.ACCEPTED: frozenset(
        {
            TaskStatus.GOING_TO_PICKUP,
            TaskStatus.CANCELLED,
            TaskStatus.INTERVENTION_REQUIRED,
            #: An executor who cannot do the errand after all puts it back on
            #: the table instead of pretending he set off. Without this his only
            #: move was a lie that the customer then had to chase.
            TaskStatus.RECEIVING_OFFERS,
        }
    ),
    TaskStatus.GOING_TO_PICKUP: frozenset(
        {
            TaskStatus.PICKED_UP,
            #: The customer can call it off before the goods are in the
            #: executor's hands. Without this the customer had no move at all
            #: once the executor tapped «في الطريق للاستلام» and went quiet.
            TaskStatus.CANCELLED,
            TaskStatus.INTERVENTION_REQUIRED,
            TaskStatus.FAILED_DELIVERY,
        }
    ),
    TaskStatus.PICKED_UP: frozenset(
        {
            TaskStatus.IN_TRANSIT,
            #: The customer can still call it off while it is being carried; the
            #: money stays where it is and a refund is a staff record.
            TaskStatus.CANCELLED,
            TaskStatus.INTERVENTION_REQUIRED,
            TaskStatus.FAILED_DELIVERY,
        }
    ),
    TaskStatus.IN_TRANSIT: frozenset(
        {
            TaskStatus.DELIVERED,
            TaskStatus.CANCELLED,
            TaskStatus.INTERVENTION_REQUIRED,
            TaskStatus.FAILED_DELIVERY,
        }
    ),
    TaskStatus.DELIVERED: frozenset({TaskStatus.COMPLETED, TaskStatus.DISPUTED}),
    TaskStatus.COMPLETED: frozenset({TaskStatus.DISPUTED}),
    TaskStatus.CANCELLED: frozenset(),
    TaskStatus.EXPIRED: frozenset({TaskStatus.CANCELLED, TaskStatus.PUBLISHED}),
    TaskStatus.DISPUTED: frozenset({TaskStatus.COMPLETED, TaskStatus.CANCELLED}),
    # CANCELLED, plus a return to the status it was entered from (dynamic).
    TaskStatus.INTERVENTION_REQUIRED: frozenset({TaskStatus.CANCELLED}),
    TaskStatus.FRAUD_REVIEW: frozenset(),
    TaskStatus.FAILED_DELIVERY: frozenset(
        {
            #: The executor still has the goods and can try the delivery again,
            #: or the customer can call it off. Both sides were stuck before:
            #: every exit from here was staff-only.
            TaskStatus.IN_TRANSIT,
            TaskStatus.INTERVENTION_REQUIRED,
            TaskStatus.CANCELLED,
        }
    ),
}

#: FRAUD_REVIEW is reachable from every status except these two.
FRAUD_REVIEW_EXCLUDED_SOURCES = frozenset({TaskStatus.COMPLETED, TaskStatus.CANCELLED})


def _can_enter_fraud_review(from_status: str) -> bool:
    return (
        from_status not in FRAUD_REVIEW_EXCLUDED_SOURCES
        and from_status != TaskStatus.FRAUD_REVIEW
    )


def allowed_targets(
    from_status: str,
    fraud_review_origin: str | None = None,
    intervention_origin: str | None = None,
) -> frozenset[str]:
    """Return every status reachable from *from_status* in one step."""
    if from_status == TaskStatus.FRAUD_REVIEW:
        # The only exit is the status the machine recorded as the origin.
        if fraud_review_origin:
            return frozenset({fraud_review_origin})
        return frozenset()

    targets = set(TRANSITIONS.get(from_status, frozenset()))

    if from_status == TaskStatus.INTERVENTION_REQUIRED:
        # Intervention can resume the task where it was interrupted, or cancel it.
        if intervention_origin and intervention_origin != TaskStatus.INTERVENTION_REQUIRED:
            targets.add(intervention_origin)

    if _can_enter_fraud_review(from_status):
        targets.add(TaskStatus.FRAUD_REVIEW)
    return frozenset(targets)


def is_allowed(
    from_status: str,
    to_status: str,
    fraud_review_origin: str | None = None,
    intervention_origin: str | None = None,
) -> bool:
    return to_status in allowed_targets(from_status, fraud_review_origin, intervention_origin)


def assert_allowed(
    from_status: str,
    to_status: str,
    fraud_review_origin: str | None = None,
    intervention_origin: str | None = None,
) -> None:
    """Raise :class:`InvalidTransition` unless the move is in the table."""
    if to_status not in TaskStatus.values:
        raise InvalidTransition(
            f"{to_status!r} is not a task status.",
            details={"from": from_status, "to": to_status},
        )
    if is_allowed(from_status, to_status, fraud_review_origin, intervention_origin):
        return
    raise InvalidTransition(
        f"A task cannot move from {from_status} to {to_status}.",
        details={
            "from": from_status,
            "to": to_status,
            "allowed": sorted(
                allowed_targets(from_status, fraud_review_origin, intervention_origin)
            ),
        },
    )
