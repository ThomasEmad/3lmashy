"""Money handling: integer piasters only."""

from decimal import Decimal

import pytest

from core.money import (
    compute_executor_net_piasters,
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


def test_order_value_is_what_the_customer_pays():
    # The commission is not a component of this: it comes out of the executor's
    # side, so the customer's total is the budget plus the purchase money.
    assert (
        compute_order_value_piasters(
            budget_piasters=5000,
            approved_purchase_amount_piasters=3000,
            service_fee_piasters=0,
        )
        == 8000
    )


def test_the_fee_and_the_net_add_back_to_the_agreed_amount():
    for amount in (2_000, 6_000, 100_000, 3_333):
        fee = compute_commission_piasters(amount, 2_500)
        net = compute_executor_net_piasters(amount, fee)
        assert fee + net == amount


def test_the_customers_charge_does_not_move_with_the_rate(settings, customer, seeded):
    """At 0% and at 25% the customer pays the same for the same task."""
    from apps.marketplace.services import create_task

    def charge(rate: int) -> int:
        settings.COMMISSION_RATE_BPS = rate
        task = create_task(
            customer=customer,
            category_id=seeded["delivery"].pk,
            title="مشوار لقياس العمولة",
            pickup_address="الدقي",
            destination_address="المهندسين",
            budget_egp="60.00",
            weight_kg=3,
            category_data={"item_description": "شنطة", "is_fragile": False},
        )
        return task.order_value_piasters

    assert charge(0) == charge(2_500) == 6_000
