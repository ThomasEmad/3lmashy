"""Round two, batch three: the door in, the reset, and the address that leaked sideways."""

from __future__ import annotations

import pytest
from django.test import Client
from datetime import timedelta

from django.utils import timezone
from rest_framework.test import APIClient

from apps.marketplace.services import create_task, publish_task
from apps.trips.services import create_trip

pytestmark = pytest.mark.django_db


# --- batch 4 A: the login form nobody had to prove they came from ----------


def test_login_without_a_csrf_token_is_refused(customer):
    strict = APIClient(enforce_csrf_checks=True)
    response = strict.post(
        "/api/v1/auth/login/",
        {"phone": customer.phone, "password": "MashyTest!2026"},
        format="json",
    )
    assert response.status_code == 403
    assert response.data["error"]["code"] == "permission_denied"


def test_login_with_the_site_token_works(customer):
    customer.set_password("MashyTest!2026")
    customer.save(update_fields=["password"])
    strict = APIClient(enforce_csrf_checks=True)
    token = strict.get("/api/v1/auth/csrf/").data["csrfToken"]
    strict.credentials(HTTP_X_CSRFTOKEN=token)
    response = strict.post(
        "/api/v1/auth/login/",
        {"phone": customer.phone, "password": "MashyTest!2026"},
        format="json",
    )
    assert response.status_code == 200, response.data
    assert response.data["user"]["id"] == customer.pk


# --- batch 3 A: a login code that actually signs you in --------------------


def test_a_login_code_signs_the_person_in(api_client, otp_log, customer):
    sent = api_client.post(
        "/api/v1/auth/otp/send/",
        {"phone": customer.phone, "purpose": "LOGIN"},
        format="json",
    )
    assert sent.status_code in {200, 201, 202}, sent.data

    code = otp_log.code_for(customer.phone, "LOGIN")
    verified = api_client.post(
        "/api/v1/auth/otp/verify/",
        {"phone": customer.phone, "purpose": "LOGIN", "code": code},
        format="json",
    )
    assert verified.status_code == 200, verified.data
    assert verified.data["signed_in"] is True

    me = api_client.get("/api/v1/auth/me/")
    assert me.status_code == 200
    assert me.data["id"] == customer.pk


def test_a_registration_code_does_not_sign_anybody_in(api_client, otp_log):
    api_client.post(
        "/api/v1/auth/register/",
        {"phone": "01033330001", "password": "MashyTest!2026", "name": "تجربة"},
        format="json",
    )
    code = otp_log.code_for("01033330001", "REGISTRATION")
    verified = api_client.post(
        "/api/v1/auth/otp/verify/",
        {"phone": "01033330001", "purpose": "REGISTRATION", "code": code},
        format="json",
    )
    assert verified.status_code == 200
    assert verified.data["signed_in"] is False


# --- batch 3 A: changing a password while signed in ------------------------


def test_a_signed_in_person_can_change_their_password(customer):
    customer.set_password("MashyTest!2026")
    customer.save(update_fields=["password"])
    #: Signed in after the password is set: changing it invalidates sessions
    #: that were created before, which is the point of the field being hashed.
    customer_client = APIClient()
    customer_client.force_login(customer)
    wrong = customer_client.post(
        "/api/v1/auth/password/change/",
        {"current_password": "not-it", "new_password": "Brand!New2027"},
        format="json",
    )
    assert wrong.status_code == 400
    assert wrong.data["error"]["details"]["field"] == "current_password"

    changed = customer_client.post(
        "/api/v1/auth/password/change/",
        {"current_password": "MashyTest!2026", "new_password": "Brand!New2027"},
        format="json",
    )
    assert changed.status_code == 200, changed.data

    customer.refresh_from_db()
    assert customer.check_password("Brand!New2027")


def test_changing_a_password_needs_a_session(api_client, customer):
    response = api_client.post(
        "/api/v1/auth/password/change/",
        {"current_password": "MashyTest!2026", "new_password": "Brand!New2027"},
        format="json",
    )
    assert response.status_code in {401, 403}


# --- batch 3 B: the masked address that came back raw on the trip list -----


def test_trip_matches_show_the_same_masked_address_as_the_task(customer, executor, executor_client, seeded):
    task = create_task(
        customer=customer,
        category_id=seeded["delivery"].pk,
        title="شنطة من الدقي",
        pickup_address="مكتب المحامي، شارع الجمهورية",
        pickup_place_name="الدقي",
        pickup_lat="30.0380",
        pickup_lng="31.2110",
        destination_address="المهندسين",
        destination_place_name="المهندسين",
        destination_lat="30.0600",
        destination_lng="31.2000",
        budget_egp="50.00",
        weight_kg=1,
        category_data={"item_description": "شنطة", "is_fragile": False},
    )
    publish_task(task_id=task.pk, customer=customer)
    trip = create_trip(
        executor=executor,
        origin_address="الدقي",
        destination_address="المهندسين",
        departure_at=timezone.now() + timedelta(hours=2),
        origin_lat="30.0380",
        origin_lng="31.2110",
        destination_lat="30.0600",
        destination_lng="31.2000",
    )

    response = executor_client.get(f"/api/v1/trips/{trip.pk}/matches/")
    assert response.status_code == 200, response.data
    rows = [row for row in response.data["matches"] if row["task_id"] == task.pk]
    assert rows, response.data
    assert "شارع الجمهورية" not in rows[0]["pickup_address"]
    assert rows[0]["pickup_address"] == "الدقي"

    #: The task page must say the same thing, or the list is the way around it.
    detail = executor_client.get(f"/api/v1/tasks/{task.pk}/")
    assert detail.data["pickup_address"] == rows[0]["pickup_address"]
