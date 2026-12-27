"""Money handling.

Every monetary amount in the system is an integer number of piasters (EGP
minor units). Floats are rejected outright: a float reaching this module is a
bug, not a rounding inconvenience.
"""

from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

PIASTERS_PER_EGP = 100
_ONE = Decimal("1")
_CENT = Decimal("0.01")


class MoneyError(ValueError):
    """Raised when a value cannot be interpreted as money."""


def _to_decimal(value: object) -> Decimal:
    if isinstance(value, bool):
        raise MoneyError("A boolean is not a monetary amount.")
    if isinstance(value, float):
        raise MoneyError(
            "Floats are not accepted for money. Pass a Decimal, an integer number of "
            "piasters, or a decimal string."
        )
    if isinstance(value, Decimal):
        return value
    if isinstance(value, int):
        return Decimal(value)
    if isinstance(value, str):
        text = value.strip()
        if not text:
            raise MoneyError("An empty string is not a monetary amount.")
        try:
            return Decimal(text)
        except InvalidOperation as exc:
            raise MoneyError(f"{value!r} is not a valid decimal amount.") from exc
    raise MoneyError(f"Unsupported type for a monetary amount: {type(value).__name__}.")


def egp_to_piasters(value: object) -> int:
    """Convert an EGP amount to integer piasters, rounding half up."""
    amount = _to_decimal(value)
    if amount < 0:
        raise MoneyError("A monetary amount cannot be negative.")
    if amount != amount.quantize(_CENT):
        raise MoneyError(
            f"{amount} EGP has more precision than a piaster; amounts are stored in whole piasters."
        )
    return int((amount * PIASTERS_PER_EGP).quantize(_ONE, rounding=ROUND_HALF_UP))


def piasters_to_egp(piasters: int) -> Decimal:
    if not isinstance(piasters, int) or isinstance(piasters, bool):
        raise MoneyError("Piasters must be an integer.")
    return (Decimal(piasters) / PIASTERS_PER_EGP).quantize(_CENT)


def format_egp(piasters: int) -> str:
    return f"{piasters_to_egp(piasters):.2f}"


def resolved_commission_rate(stored_rate_bps: int | None, default_rate_bps: int) -> int:
    """The rate a task is charged at, stated once.

    A missing rate means the row predates the rate being recorded, and takes the
    configured one. A stored 0 is a rate like any other - a launch period, a free
    week - and stays 0. Reading both as "0 means unset" is how the number on the
    page and the number taken came apart; both sides ask this function now.
    """
    if stored_rate_bps is not None:
        return int(stored_rate_bps)
    return int(default_rate_bps or 0)


def compute_commission_piasters(amount_piasters: int, rate_bps: int) -> int:
    """Commission in piasters for *amount_piasters* at *rate_bps* basis points."""
    if amount_piasters < 0 or rate_bps < 0:
        raise MoneyError("Commission inputs cannot be negative.")
    raw = Decimal(amount_piasters) * Decimal(rate_bps) / Decimal(10_000)
    return int(raw.quantize(_ONE, rounding=ROUND_HALF_UP))


def compute_order_value_piasters(
    *,
    budget_piasters: int,
    approved_purchase_amount_piasters: int,
    service_fee_piasters: int,
) -> int:
    """What the customer pays for an order, in piasters.

    The site's commission is not part of this number: it comes out of the
    executor's side of the agreed amount, so the customer pays what he agreed to
    and no more. The EGP 1,000 ceiling is checked against this, because it is
    what a person is actually asked to pay.
    """
    for part in (
        budget_piasters,
        approved_purchase_amount_piasters,
        service_fee_piasters,
    ):
        if not isinstance(part, int) or isinstance(part, bool) or part < 0:
            raise MoneyError("Order value components must be non-negative integers of piasters.")
    return (
        budget_piasters
        + approved_purchase_amount_piasters
        + service_fee_piasters
    )


def compute_executor_net_piasters(amount_piasters: int, commission_piasters: int) -> int:
    """What the executor actually receives from an agreed amount."""
    if commission_piasters < 0 or commission_piasters > amount_piasters:
        raise MoneyError("The commission cannot exceed the agreed amount.")
    return amount_piasters - commission_piasters
