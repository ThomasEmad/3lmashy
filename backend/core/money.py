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
    commission_piasters: int,
    service_fee_piasters: int,
) -> int:
    """The all-in economic value of an order, in piasters.

    PRD 6.2: the limit covers everything the customer pays for the task, so this
    is the number compared against the EGP 1,000 ceiling.
    """
    for part in (
        budget_piasters,
        approved_purchase_amount_piasters,
        commission_piasters,
        service_fee_piasters,
    ):
        if not isinstance(part, int) or isinstance(part, bool) or part < 0:
            raise MoneyError("Order value components must be non-negative integers of piasters.")
    return (
        budget_piasters
        + approved_purchase_amount_piasters
        + commission_piasters
        + service_fee_piasters
    )
