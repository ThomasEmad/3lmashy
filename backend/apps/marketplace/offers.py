"""Offer rules and ranking (PRD section 7).

Two jobs live here, both pure so they can be tested without a database:

* the rules an offer must satisfy before it is stored (value bounds, the offer
  window, duplicates), and
* the ranking, which the PRD insists must never be price alone and must give a
  new executor a fair chance. Weights are configurable through
  ``settings.OFFER_RANKING_WEIGHTS`` and every offer reports its own factor
  breakdown, so the customer can see why an offer sits where it does.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any, Iterable, Mapping

from django.conf import settings
from django.utils import timezone

from core.exceptions import BusinessRuleViolation
from core.statuses import VerificationStatus

#: Factors the ranking uses, in the order the customer sees them.
RANKING_FACTORS = ("price", "speed", "reliability", "trust", "verification")

DEFAULT_WEIGHTS: dict[str, float] = {
    "price": 0.40,
    "speed": 0.20,
    "reliability": 0.20,
    "trust": 0.10,
    "verification": 0.10,
}

#: A brand new executor has no history, so reliability sits at a neutral prior
#: and the total gets a small boost. Without it the reverse auction would only
#: ever surface accounts that already finished work.
DEFAULT_NEW_EXECUTOR_BOOST = 0.05

#: Used when an offer gives no arrival estimate: neither rewarded nor punished.
NEUTRAL_SCORE = 0.5

_VERIFICATION_SCORES = {
    VerificationStatus.VERIFIED: 1.0,
    VerificationStatus.PENDING: 0.6,
    VerificationStatus.UNDER_REVIEW: 0.6,
    VerificationStatus.UNVERIFIED: 0.3,
    VerificationStatus.RESTRICTED: 0.2,
    VerificationStatus.SUSPENDED: 0.0,
}


def ranking_weights() -> dict[str, float]:
    """The configured weights, validated.

    A configuration that ranks on price alone (or that leaves a factor at zero)
    is rejected here rather than silently producing the behaviour the PRD
    forbids.
    """
    configured = getattr(settings, "OFFER_RANKING_WEIGHTS", None) or DEFAULT_WEIGHTS
    weights = {factor: float(configured.get(factor, 0.0)) for factor in RANKING_FACTORS}
    total = sum(weights.values())
    if total <= 0:
        raise ValueError("OFFER_RANKING_WEIGHTS must not be all zero.")
    weights = {factor: value / total for factor, value in weights.items()}
    if weights["price"] >= 1.0:
        raise ValueError("OFFER_RANKING_WEIGHTS cannot rank on price alone.")
    for factor, value in weights.items():
        if value <= 0:
            raise ValueError(f"OFFER_RANKING_WEIGHTS must give {factor} a positive weight.")
    return weights


def new_executor_boost() -> float:
    return float(getattr(settings, "OFFER_NEW_EXECUTOR_BOOST", DEFAULT_NEW_EXECUTOR_BOOST))


def offer_window_closes_at(task) -> datetime | None:
    """When this task stops taking offers, or ``None`` when it never closes.

    The window runs from publication, so a task that was never published has no
    window to close.
    """
    hours = getattr(settings, "OFFER_WINDOW_HOURS", 0)
    if not hours or task.published_at is None:
        return None
    return task.published_at + timedelta(hours=float(hours))


def assert_offer_window_open(task, now: datetime | None = None) -> None:
    closes_at = offer_window_closes_at(task)
    if closes_at is None:
        return
    now = now or timezone.now()
    if now >= closes_at:
        raise BusinessRuleViolation(
            "This task is no longer taking offers.",
            code="offer_window_closed",
            details={"closes_at": closes_at.isoformat()},
        )


def assert_offer_amount_allowed(amount_piasters: int) -> None:
    minimum = int(getattr(settings, "OFFER_MIN_PIASTERS", 0))
    maximum = int(getattr(settings, "OFFER_MAX_PIASTERS", 0))
    if minimum and amount_piasters < minimum:
        raise BusinessRuleViolation(
            "That offer is below the smallest offer the platform accepts.",
            code="offer_amount_out_of_range",
            details={"minimum_piasters": minimum},
        )
    if maximum and amount_piasters > maximum:
        raise BusinessRuleViolation(
            "That offer is above the largest offer the platform accepts.",
            code="offer_amount_out_of_range",
            details={"maximum_piasters": maximum},
        )


def assert_eta_allowed(eta_minutes: int | None) -> None:
    if eta_minutes is None:
        return
    limit = int(getattr(settings, "OFFER_MAX_ETA_MINUTES", 0))
    if limit and eta_minutes > limit:
        raise BusinessRuleViolation(
            "That arrival estimate is longer than a task may run.",
            code="offer_eta_out_of_range",
            details={"maximum_minutes": limit},
        )


@dataclass(frozen=True)
class ExecutorHistory:
    """What the ranking knows about an executor's record on this platform."""

    completed: int = 0
    cancelled: int = 0
    risk_score: int = 0
    verification_status: str = VerificationStatus.UNVERIFIED
    #: What people said after working with them, once anyone has said anything.
    rating_average: float = 0.0
    rating_count: int = 0

    @property
    def is_new(self) -> bool:
        return self.completed == 0 and self.cancelled == 0

    @property
    def completion_share(self) -> float:
        """Completed share of accepted work, smoothed towards one half.

        The prior keeps a single bad job from burying a new account, and a
        single good job from putting it top.
        """
        return (self.completed + 2.0) / (self.completed + self.cancelled + 4.0)

    @property
    def reliability(self) -> float:
        """Finished work, adjusted by what people said afterwards.

        Ratings never replace the record of what got done; they move it by up
        to a fifth, and only once somebody has actually rated them.
        """
        if self.rating_count == 0:
            return self.completion_share
        rating_share = max(0.0, min(1.0, self.rating_average / 5.0))
        return 0.8 * self.completion_share + 0.2 * rating_share

    @property
    def trust(self) -> float:
        return max(0.0, min(1.0, 1.0 - (self.risk_score / 100.0)))

    @property
    def verification(self) -> float:
        return _VERIFICATION_SCORES.get(self.verification_status, 0.3)


@dataclass(frozen=True)
class RankedOffer:
    offer: Any
    score: float
    factors: dict[str, float]
    history: ExecutorHistory


def score_offer(
    *,
    amount_piasters: int,
    budget_piasters: int,
    eta_minutes: int | None,
    history: ExecutorHistory,
    weights: Mapping[str, float] | None = None,
    max_eta_minutes: int | None = None,
    cheapest_piasters: int | None = None,
) -> tuple[float, dict[str, float]]:
    """Score one offer in [0, 1] and return its factor breakdown."""
    weights = dict(weights or ranking_weights())
    max_eta = max_eta_minutes or int(getattr(settings, "OFFER_MAX_ETA_MINUTES", 240)) or 240

    # Price is judged against the cheapest live offer, not against the budget.
    # Judging against the budget made every offer at or under it score a full
    # 1.0, so a 65 pound offer and a 78 pound offer drew the same bar - a bar
    # that says "equal" when one is a fifth dearer is worse than no bar. With no
    # comparison set (an executor looking at their own offer) there is nothing
    # to be cheaper than, so the offer simply scores full on price.
    if cheapest_piasters is None:
        price = 1.0
    elif amount_piasters <= 0:
        price = 1.0
    else:
        price = cheapest_piasters / amount_piasters
    price = max(0.0, min(1.0, price))

    if eta_minutes is None:
        speed = NEUTRAL_SCORE
    else:
        speed = max(0.0, min(1.0, 1.0 - (eta_minutes / max_eta)))

    factors = {
        "price": price,
        "speed": speed,
        "reliability": history.reliability,
        "trust": history.trust,
        "verification": history.verification,
    }
    total = sum(weights[factor] * factors[factor] for factor in RANKING_FACTORS)
    if history.is_new:
        total += new_executor_boost()
    total = max(0.0, min(1.0, total))
    return total, {factor: round(value, 4) for factor, value in factors.items()}


def rank_offers(offers: Iterable[Any], *, task, histories: Mapping[int, ExecutorHistory]) -> list[RankedOffer]:
    """Rank offers for one task, best first.

    Ties break on the lower amount, then on the earlier offer, so the order is
    stable between refreshes.
    """
    weights = ranking_weights()
    offers = list(offers)
    cheapest = min((offer.amount_piasters for offer in offers), default=None)
    ranked: list[RankedOffer] = []
    for offer in offers:
        history = histories.get(offer.executor_id, ExecutorHistory())
        score, factors = score_offer(
            amount_piasters=offer.amount_piasters,
            budget_piasters=task.budget_piasters,
            eta_minutes=offer.eta_minutes,
            history=history,
            weights=weights,
            cheapest_piasters=cheapest,
        )
        ranked.append(RankedOffer(offer=offer, score=score, factors=factors, history=history))
    ranked.sort(key=lambda item: (-item.score, item.offer.amount_piasters, item.offer.created_at))
    return ranked
