"""Free-text fields must not carry a way to leave the platform."""

import pytest

from apps.marketplace.contact_guard import find_contact_detail
from core.exceptions import ValidationFailed
from apps.marketplace.contact_guard import assert_no_contact_details


@pytest.mark.parametrize(
    "text",
    [
        "كلمني على 01001234567",
        "٠١٠٠١٢٣٤٥٦٧",
        "رقمي 0100 123 4567",
        "+201001234567",
        "0020 100 123 4567",
        "اتصل على 0100-123-4567",
        "whatsapp me",
        "كلمني واتساب",
        "my telegram is here",
        "t.me/someone",
        "mail me at someone@example.com",
        "follow @someone_here",
        "التليفون 25987654",
    ],
)
def test_contact_details_are_detected(text):
    assert find_contact_detail(text) is not None


@pytest.mark.parametrize(
    "text",
    [
        "شنطة من وسط البلد للهرم",
        "محتاج حد يشتري 2 كيلو طماطم ويرجعلي",
        "الميزانية 800 جنيه ومشوار قصير",
        "شارع 15 مايو، الدور الرابع",
        "هاتها قبل الساعة 7 بالليل",
        "1,000 جنيه",
    ],
)
def test_ordinary_text_passes(text):
    assert find_contact_detail(text) is None


def test_error_names_the_field():
    with pytest.raises(ValidationFailed) as caught:
        assert_no_contact_details([("title", "شغل"), ("description", "كلمني 01001234567")])
    assert caught.value.code == "contact_details_blocked"
    assert caught.value.details["field"] == "description"


# --- The guard through the real API -----------------------------------------

pytestmark_api = pytest.mark.django_db


@pytest.mark.django_db
def test_api_rejects_a_phone_number_in_the_description(customer_client, seeded):
    from tests.test_tasks import _task_payload

    payload = _task_payload(seeded["delivery"], description="كلمني على 01001234567 قبل ما تيجي")
    response = customer_client.post("/api/v1/tasks/", payload, format="json")

    assert response.status_code == 400
    error = response.data["error"]
    assert error["code"] == "contact_details_blocked"
    assert error["details"]["field"] == "description"
    assert error["details"]["kind"] == "phone"


@pytest.mark.django_db
def test_api_rejects_a_whatsapp_handle_in_the_title(customer_client, seeded):
    from tests.test_tasks import _task_payload

    payload = _task_payload(seeded["delivery"], title="شنطة — واتساب 0100 123 4567")
    response = customer_client.post("/api/v1/tasks/", payload, format="json")

    assert response.status_code == 400
    assert response.data["error"]["code"] == "contact_details_blocked"


@pytest.mark.django_db
def test_api_accepts_a_clean_task(customer_client, seeded):
    from apps.marketplace.models import Task
    from tests.test_tasks import _task_payload

    payload = _task_payload(seeded["delivery"], description="شنطة سفر صغيرة، هاتها قبل ٧ بالليل")
    response = customer_client.post("/api/v1/tasks/", payload, format="json")

    assert response.status_code == 201
    assert Task.objects.count() == 1


@pytest.mark.django_db
def test_public_list_does_not_name_the_poster(customer_client, api_client, customer, seeded):
    from tests.test_tasks import _published_task

    task = _published_task(customer, seeded["delivery"])

    anonymous = api_client.get("/api/v1/tasks/")
    assert anonymous.status_code == 200
    row = next(item for item in anonymous.data["results"] if item["id"] == task.pk)
    assert row["customer_name"] == ""
    assert row["title"]

    own = customer_client.get("/api/v1/tasks/")
    mine = next(item for item in own.data["results"] if item["id"] == task.pk)
    assert mine["customer_name"] == customer.name
