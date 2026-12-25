"""Money handling: integer piasters only."""

from decimal import Decimal

import pytest

from core.money import (
    MoneyError,
    compute_commission_piasters,
    compute_order_value_piasters,
    egp_to_piasters,
    format_egp,
    piasters_to_egp,
)


@pytest.mark.parametrize(
    "value,expected",
    [("125.50", 12550), (Decimal("0.01"), 1), (1000, 100000), ("999.99", 99999)],
)
def test_egp_to_piasters(value, expected):
    assert egp_to_piasters(value) == expected


@pytest.mark.parametrize("value", [1.5, 0.1 + 0.2, True])
def test_floats_and_booleans_are_rejected(value):
    with pytest.raises(MoneyError):
        egp_to_piasters(value)


def test_negative_and_sub_piaster_amounts_are_rejected():
    with pytest.raises(MoneyError):
        egp_to_piasters("-1.00")
    with pytest.raises(MoneyError):
        egp_to_piasters("1.005")


def test_round_trip():
    assert piasters_to_egp(12550) == Decimal("125.50")
    assert format_egp(12550) == "125.50"


def test_commission_rounds_half_up():
    assert compute_commission_piasters(5000, 1000) == 500  # 10% of 50.00 EGP
    assert compute_commission_piasters(999, 1000) == 100
    assert compute_commission_piasters(5000, 0) == 0


def test_order_value_is_the_sum_of_components():
    assert (
        compute_order_value_piasters(
            budget_piasters=5000,
            approved_purchase_amount_piasters=3000,
            commission_piasters=500,
            service_fee_piasters=0,
        )
        == 8500
    )
