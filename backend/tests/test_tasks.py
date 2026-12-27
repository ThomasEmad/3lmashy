"""Acceptance criteria 2, 3, 4 and the role/visibility rules."""

from __future__ import annotations

import pytest

from apps.marketplace.models import Task, TaskStateHistory
from apps.marketplace.services import create_task, publish_task
from core.exceptions import InvalidTransition, OrderValueExceeded
from tests.factories import UserFactory

pytestmark = pytest.mark.django_db


def _task_payload(category, budget="80.00", purchase="0.00", **overrides):
    payload = {
        "category": category.id,
        "title": "توصيل شنطة من وسط البلد",
        "description": "شنطة سفر صغيرة",
        "category_data": {"item_description": "شنطة سفر"},
        "pickup_address": "١٢ شارع الجيش، القاهرة",
        "destination_address": "٥ شارع الهرم، الجيزة",
        "budget_egp": budget,
        "approved_purchase_amount_egp": purchase,
        "weight_kg": "3",
    }
    payload.update(overrides)
    return payload


def _published_task(customer, category):
    task = create_task(
        customer=customer,
        category_id=category.id,
        title="توصيل طلب",
        category_data={"item_description": "شنطة"},
        pickup_address="شارع الجيش",
        destination_address="شارع الهرم",
        budget_egp="70.00",
    )
    return publish_task(task_id=task.pk, customer=customer)


# --- Criterion 2: the published task shows up for staff with history ---------


def test_published_task_appears_in_the_staff_task_list(staff_client, customer, seeded):
    task = _published_task(customer, seeded["delivery"])

    listing = staff_client.get("/api/v1/admin/tasks/")
    assert listing.status_code == 200
    ids = [row["id"] for row in listing.data["results"]]
    assert task.pk in ids

    detail = staff_client.get(f"/api/v1/admin/tasks/{task.pk}/")
    assert detail.status_code == 200
    history = detail.data["state_history"]
    assert [(row["from_status"], row["to_status"]) for row in history] == [
        ("", "CREATED"),
        ("CREATED", "PUBLISHED"),
    ]
    assert history[-1]["actor"] == customer.pk
    assert detail.data["status"] == "PUBLISHED"


# --- Criterion 3: a direct API call cannot skip the state machine -----------


def test_direct_api_request_published_to_delivered_is_rejected(customer_client, customer, seeded):
    task = _published_task(customer, seeded["delivery"])
    before = TaskStateHistory.objects.filter(task=task).count()

    response = customer_client.post(
        f"/api/v1/tasks/{task.pk}/transitions/",
        {"to_status": "DELIVERED", "code": "123456"},
        format="json",
    )

    assert response.status_code == 409
    assert response.data["error"]["code"] == "invalid_transition"
    assert response.data["error"]["details"]["from"] == "PUBLISHED"
    assert response.data["error"]["details"]["to"] == "DELIVERED"

    task.refresh_from_db()
    assert task.status == "PUBLISHED"
    assert TaskStateHistory.objects.filter(task=task).count() == before


def test_executor_cannot_jump_a_published_task_to_completed(executor_client, customer, seeded):
    task = _published_task(customer, seeded["delivery"])
    response = executor_client.post(
        f"/api/v1/tasks/{task.pk}/transitions/", {"to_status": "COMPLETED"}, format="json"
    )
    assert response.status_code == 409
    task.refresh_from_db()
    assert task.status == "PUBLISHED"


# --- Criterion 4: the EGP 1,000 all-in ceiling ------------------------------


def test_task_above_the_all_in_limit_is_rejected(customer_client, customer, seeded):
    payload = _task_payload(seeded["purchase-and-deliver"], budget="950.00", purchase="100.00")
    payload["category_data"] = {"item_description": "بضاعة", "store_name": "سوبرماركت"}
    response = customer_client.post("/api/v1/tasks/", payload, format="json")
    assert response.status_code == 422
    error = response.data["error"]
    assert error["code"] == "order_value_exceeded"
    assert error["details"]["limit_piasters"] == 100_000
    assert error["details"]["order_value_piasters"] == 105_000
    assert Task.objects.count() == 0


def test_a_budget_above_the_limit_is_rejected_even_alone(customer_client, seeded):
    response = customer_client.post(
        "/api/v1/tasks/", _task_payload(seeded["delivery"], budget="1001.00"), format="json"
    )
    assert response.status_code == 422
    assert response.data["error"]["code"] == "order_value_exceeded"


def test_a_task_exactly_at_the_limit_is_accepted(customer_client, seeded):
    response = customer_client.post(
        "/api/v1/tasks/", _task_payload(seeded["delivery"], budget="1000.00"), format="json"
    )
    assert response.status_code == 201, response.data
    assert response.data["order_value_piasters"] == 100_000


def test_the_commission_does_not_count_toward_the_customers_limit(customer_client, seeded, settings):
    """A 950 task at 10% commission is still a 950 task to the customer."""
    settings.COMMISSION_RATE_BPS = 1000  # 10%
    response = customer_client.post(
        "/api/v1/tasks/", _task_payload(seeded["delivery"], budget="950.00"), format="json"
    )
    assert response.status_code == 201
    assert response.data["order_value_piasters"] == 95_000
    # The site's cut is recorded, and it is the executor's side of the money.
    assert response.data["commission_piasters"] == 9_500


def test_service_layer_also_refuses_an_over_limit_task(customer, seeded):
    with pytest.raises(OrderValueExceeded):
        create_task(
            customer=customer,
            category_id=seeded["delivery"].id,
            title="تجاوز الحد",
            category_data={"item_description": "حاجة"},
            pickup_address="شارع الجيش",
            destination_address="شارع الهرم",
            budget_egp="1000.00",
            approved_purchase_amount_egp="0.50",
        )


# --- Category validation ----------------------------------------------------


def test_category_required_fields_are_enforced(customer_client, seeded):
    payload = _task_payload(seeded["delivery"])
    payload["category_data"] = {}
    response = customer_client.post("/api/v1/tasks/", payload, format="json")
    assert response.status_code == 400
    assert response.data["error"]["details"]["missing_field"] == "item_description"


def test_unknown_category_fields_are_rejected(customer_client, seeded):
    payload = _task_payload(seeded["delivery"])
    payload["category_data"] = {"item_description": "شنطة", "smuggled": "x"}
    response = customer_client.post("/api/v1/tasks/", payload, format="json")
    assert response.status_code == 400
    assert response.data["error"]["details"]["unknown_fields"] == ["smuggled"]


def test_inactive_category_cannot_be_used(customer_client, seeded):
    seeded["errand"].is_active = False
    seeded["errand"].save(update_fields=["is_active"])
    payload = _task_payload(seeded["errand"])
    payload["category_data"] = {"errand_description": "مشوار"}
    response = customer_client.post("/api/v1/tasks/", payload, format="json")
    assert response.status_code == 400


# --- Visibility and role guards --------------------------------------------


def test_customer_sees_only_their_own_tasks(customer_client, customer, seeded):
    mine = _published_task(customer, seeded["delivery"])
    other = UserFactory()
    _published_task(other, seeded["delivery"])

    listing = customer_client.get("/api/v1/tasks/")
    assert listing.status_code == 200
    assert [row["id"] for row in listing.data["results"]] == [mine.pk]


def test_executor_sees_published_tasks(executor_client, customer, seeded):
    published = _published_task(customer, seeded["delivery"])
    draft = create_task(
        customer=customer,
        category_id=seeded["delivery"].id,
        title="مسودة",
        category_data={"item_description": "حاجة"},
        pickup_address="شارع الجيش",
        destination_address="شارع الهرم",
        budget_egp="30.00",
    )

    listing = executor_client.get("/api/v1/tasks/")
    ids = [row["id"] for row in listing.data["results"]]
    assert published.pk in ids
    assert draft.pk not in ids

    forbidden = executor_client.get(f"/api/v1/tasks/{draft.pk}/")
    assert forbidden.status_code == 403


def test_staff_sees_every_task(staff_client, customer, seeded):
    _published_task(customer, seeded["delivery"])
    other = UserFactory()
    _published_task(other, seeded["delivery"])
    listing = staff_client.get("/api/v1/tasks/")
    assert listing.data["count"] == 2


def test_executor_cannot_create_a_task(executor_client, seeded):
    response = executor_client.post(
        "/api/v1/tasks/", _task_payload(seeded["delivery"]), format="json"
    )
    assert response.status_code == 403
    assert response.data["error"]["code"] == "forbidden_role"


def test_customer_cannot_accept_a_task(customer_client, customer, seeded):
    task = _published_task(customer, seeded["delivery"])
    response = customer_client.post(f"/api/v1/tasks/{task.pk}/accept/", {}, format="json")
    assert response.status_code == 403
    task.refresh_from_db()
    assert task.status == "PUBLISHED"


def test_the_task_list_needs_an_account_and_hides_the_address(
    api_client, executor_client, customer_client, customer, executor, seeded
):
    """The list published every address and coordinate to anyone who asked.

    A stranger's map pin is the area; the door is for the two people on the task.
    """
    from apps.marketplace.models import Task

    task = _published_task(customer, seeded["delivery"])
    Task.objects.filter(pk=task.pk).update(pickup_lat="30.045512", pickup_lng="31.240312")
    task.refresh_from_db()
    Task.objects.create(
        customer=customer,
        category=seeded["delivery"],
        title="مسودة مش منشورة",
        status="CREATED",
        pickup_address="شارع الجيش",
        destination_address="شارع الهرم",
        budget_piasters=5_000,
        commission_rate_bps=1_000,
        commission_piasters=500,
        service_fee_piasters=0,
        order_value_piasters=5_000,
        currency="EGP",
    )

    # No account, no list.
    assert api_client.get("/api/v1/tasks/").status_code in {401, 403}

    # Signed in but not on the task: the area, never the door.
    listing = executor_client.get("/api/v1/tasks/")
    assert listing.status_code == 200
    row = next(item for item in listing.data["results"] if item["id"] == task.pk)
    assert row["location_is_approximate"] is True
    assert row["pickup_address"] != task.pickup_address
    assert row["pickup_lat"] is not None and abs(float(row["pickup_lat"]) - float(task.pickup_lat)) < 0.02
    titles = [item["title"] for item in listing.data["results"]]
    assert "مسودة مش منشورة" not in titles
    assert all(item["customer_name"] == "" for item in listing.data["results"])

    # The customer on the task reads the address they typed.
    mine = customer_client.get("/api/v1/tasks/")
    own = next(item for item in mine.data["results"] if item["id"] == task.pk)
    assert own["location_is_approximate"] is False
    assert own["pickup_address"] == task.pickup_address
    assert float(own["pickup_lat"]) == float(task.pickup_lat)

    assert api_client.get("/api/v1/admin/dashboard/").status_code in {401, 403}
    assert api_client.get("/api/v1/admin/tasks/").status_code in {401, 403}


def test_executor_accepts_and_walks_the_lifecycle(executor_client, executor, customer, seeded):
    task = _published_task(customer, seeded["delivery"])

    accepted = executor_client.post(f"/api/v1/tasks/{task.pk}/accept/", {}, format="json")
    assert accepted.status_code == 200, accepted.data
    assert accepted.data["status"] == "ACCEPTED"
    assert accepted.data["accepted_offer"] is not None

    steps = [
        ("GOING_TO_PICKUP", 200),
        ("PICKED_UP", 200),
        ("IN_TRANSIT", 200),
        ("DELIVERED", 200),
    ]
    # Pickup and delivery hand something over, so they need the customer's code.
    for target, expected in steps:
        body = {"to_status": target}
        if target in {"PICKED_UP", "DELIVERED"}:
            kind = "PICKUP" if target == "PICKED_UP" else "DELIVERY"
            body["code"] = (
                customer_client_for(customer)
                .get(f"/api/v1/tasks/{task.pk}/codes/{kind}/")
                .json()["code"]
            )
        response = executor_client.post(
            f"/api/v1/tasks/{task.pk}/transitions/", body, format="json"
        )
        assert response.status_code == expected, (target, response.data)

    task.refresh_from_db()
    assert task.status == "DELIVERED"

    completed = customer_client_for(customer).post(
        f"/api/v1/tasks/{task.pk}/transitions/", {"to_status": "COMPLETED"}, format="json"
    )
    assert completed.status_code == 200, completed.data
    task.refresh_from_db()
    assert task.status == "COMPLETED"
    assert TaskStateHistory.objects.filter(task=task).count() == 10


def customer_client_for(user):
    from rest_framework.test import APIClient

    client = APIClient()
    client.force_login(user)
    return client


# --- The place a task starts and ends at keeps its name ---------------------


def test_a_tapped_place_keeps_its_name_on_the_task(customer_client, customer, seeded):
    """The name the map gave a place travels with the pin.

    A person who picked "صيدلية العزبي" told the executor which pharmacy; the
    street alone sends him to the right road with no way to know which door.
    """
    payload = _task_payload(
        seeded["delivery"],
        pickup_place_name="صيدلية العزبي",
        destination_place_name="مسجد نور",
        pickup_lat="27.180900",
        pickup_lng="31.183700",
        destination_lat="27.190000",
        destination_lng="31.170000",
    )
    response = customer_client.post("/api/v1/tasks/", payload, format="json")
    assert response.status_code == 201, response.data
    assert response.data["pickup_place_name"] == "صيدلية العزبي"
    assert response.data["destination_place_name"] == "مسجد نور"

    task = Task.objects.get(pk=response.data["id"])
    assert task.pickup_place_name == "صيدلية العزبي"
    #: The address is kept as it was given, name or no name.
    assert task.pickup_address == "١٢ شارع الجيش، القاهرة"

    listing = customer_client.get("/api/v1/tasks/")
    row = next(item for item in listing.data["results"] if item["id"] == task.pk)
    assert row["pickup_place_name"] == "صيدلية العزبي"


def test_a_pin_on_a_plain_street_stores_no_place_name(customer_client, customer, seeded):
    """No name is a normal answer, not a gap: the address is then the whole of it."""
    response = customer_client.post(
        "/api/v1/tasks/", _task_payload(seeded["delivery"]), format="json"
    )
    assert response.status_code == 201, response.data
    assert response.data["pickup_place_name"] == ""
    assert response.data["destination_place_name"] == ""


def test_a_place_name_is_tidied_and_not_rewritten(customer_client, customer, seeded):
    payload = _task_payload(seeded["delivery"], pickup_place_name="  صيدلية   العزبي ")
    response = customer_client.post("/api/v1/tasks/", payload, format="json")
    assert response.status_code == 201, response.data
    assert response.data["pickup_place_name"] == "صيدلية العزبي"


def test_the_customer_can_fix_the_place_name_before_anyone_accepts(
    customer_client, customer, seeded
):
    task = create_task(
        customer=customer,
        category_id=seeded["delivery"].id,
        title="توصيل طلب",
        category_data={"item_description": "شنطة"},
        pickup_address="شارع الجيش",
        destination_address="شارع الهرم",
        pickup_place_name="صيدلية",
        budget_egp="70.00",
    )
    publish_task(task_id=task.pk, customer=customer)

    response = customer_client.patch(
        f"/api/v1/tasks/{task.pk}/edit/",
        {"pickup_place_name": "صيدلية العزبي"},
        format="json",
    )
    assert response.status_code == 200, response.data
    assert response.data["pickup_place_name"] == "صيدلية العزبي"
    task.refresh_from_db()
    assert task.pickup_place_name == "صيدلية العزبي"


def test_a_visitor_gets_a_number_instead_of_an_empty_map(api_client, customer, seeded):
    """The list needs an account now, so the landing page had nothing to show."""
    from tests.test_tasks import _published_task

    task = _published_task(customer, seeded["delivery"])

    response = api_client.get("/api/v1/tasks/open-count/")
    assert response.status_code == 200, response.data
    assert response.data["open_tasks"] >= 1
    assert any(slug == "delivery" for slug, _total in response.data["categories"])
    #: A number and the catalogue, never an address or a coordinate.
    body = response.content.decode()
    assert task.pickup_address not in body
