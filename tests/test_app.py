import pytest

from app import create_app


@pytest.fixture
def client(tmp_path):
    app = create_app({"TESTING": True, "DATABASE": str(tmp_path / "test.sqlite3"), "SECRET_KEY": "test-secret"})
    return app.test_client()


def post(client, url, data):
    with client.session_transaction() as session:
        token = session.get("csrf_token")
    if not token:
        client.get("/")
        with client.session_transaction() as session:
            token = session["csrf_token"]
    return client.post(url, data={**data, "csrf_token": token}, follow_redirects=True)


def login(client, email="customer@swiftroute.test", password="Customer123!"):
    return post(client, "/login", {"email": email, "password": password})


def booking(**overrides):
    return {**{
        "sender_name": "Test Sender", "sender_phone": "+852 5555 0101", "sender_address": "Private sender address",
        "recipient_name": "Test Recipient", "recipient_phone": "+852 5555 0102", "recipient_address": "Private recipient address",
        "origin": "Hong Kong", "destination": "Kowloon", "description": "Books", "weight": "2.5", "service": "Express",
    }, **overrides}


def test_home_and_public_tracking_privacy(client):
    assert client.get("/").status_code == 200
    response = client.get("/track?number=srl202611060001")
    assert b"In transit" in response.data
    assert b"Alex Morgan" not in response.data
    assert b"5555 0101" not in response.data
    assert b"12 Sample Street" not in response.data
    assert b"couldn't find" in client.get("/track?number=unknown").data


def test_authentication_and_access_control(client):
    assert client.get("/dashboard").status_code == 302
    assert b"Incorrect email or password" in login(client, password="wrongpass").data
    assert b"Recent shipments" in login(client).data
    assert client.get("/admin").status_code == 403
    assert client.post("/logout").status_code == 400


def test_registration_and_duplicate_email(client):
    data = {"name": "New Customer", "email": "new@example.com", "password": "password123"}
    assert b"Your account is ready" in post(client, "/register", data).data
    assert b"already exists" in post(client, "/register", data).data


def test_booking_validation_and_tracking(client):
    login(client)
    assert b"between 0.1 and 70" in post(client, "/ship", booking(weight="71")).data
    response = post(client, "/ship", booking())
    assert b"Your shipment has been booked successfully" in response.data
    assert b"Test Recipient" in response.data
    assert b"Booked" in response.data
    assert b"Test Recipient" not in client.get("/track?number=SRL202611060001").data


def test_status_transition_and_history(client):
    login(client, "admin@swiftroute.test", "Admin123!")
    response = post(client, "/admin/shipment/3/status", {"status": "Delivered", "note": "invalid"})
    assert b"status transition or note is invalid" in response.data
    response = post(client, "/admin/shipment/3/status", {"status": "Picked up", "note": "Collected from sender"})
    assert b"Shipment status updated" in response.data
    public = client.get("/track?number=SRL202611060003")
    assert b"Collected from sender" in public.data
    assert b"Shipment created. Awaiting courier pickup." in public.data


def test_other_customer_cannot_view_private_shipment(client):
    post(client, "/register", {"name": "Other", "email": "other@example.com", "password": "password123"})
    login(client, "other@example.com", "password123")
    assert client.get("/shipment/1").status_code == 403


@pytest.mark.parametrize("issue_type", ["Shipping failure", "Wrong goods"])
def test_customer_reports_issue_and_admin_resolves_it(client, issue_type):
    login(client)
    report = post(client, "/shipment/2/issues", {"issue_type": issue_type, "description": "Private issue details"})
    assert b"Your issue has been reported" in report.data
    assert issue_type.encode() in report.data
    assert b"Private issue details" in report.data
    public = client.get("/track?number=SRL202611060002")
    assert b"Private issue details" not in public.data
    assert b"Delivered" in public.data

    post(client, "/logout", {})
    admin = login(client, "admin@swiftroute.test", "Admin123!")
    assert b"Private issue details" in admin.data
    assert b"SRL202611060002" in admin.data
    assert b"Provide a resolution note" in post(client, "/admin/issues/1/resolve", {"resolution": "  "}).data
    assert b"Issue marked as resolved" in post(client, "/admin/issues/1/resolve", {"resolution": "Replacement arranged privately"}).data
    assert b"already been resolved" in post(client, "/admin/issues/1/resolve", {"resolution": "Second note"}).data
    assert b"Private issue details" not in client.get("/admin").data
    assert b"Replacement arranged privately" in client.get("/shipment/2").data
    assert b"Replacement arranged privately" not in client.get("/track?number=SRL202611060002").data

    post(client, "/logout", {})
    login(client)
    detail = client.get("/shipment/2")
    assert b"Resolved" in detail.data
    assert b"Replacement arranged privately" in detail.data


def test_issue_validation_and_permissions(client):
    assert post(client, "/shipment/1/issues", {"issue_type": "Wrong goods", "description": "Test"}).request.path == "/login"
    login(client)
    assert client.post("/shipment/1/issues", data={"issue_type": "Wrong goods", "description": "Test"}).status_code == 400
    for data in ({"issue_type": "Other", "description": "Test"}, {"issue_type": "Wrong goods", "description": " "}, {"issue_type": "Shipping failure", "description": "a" * 501}):
        assert b"Choose an issue type" in post(client, "/shipment/1/issues", data).data
    assert post(client, "/admin/issues/1/resolve", {"resolution": "Not authorized"}).status_code == 403
    assert post(client, "/shipment/999/issues", {"issue_type": "Wrong goods", "description": "Test"}).status_code == 404
    post(client, "/logout", {})
    post(client, "/register", {"name": "Other", "email": "other@example.com", "password": "password123"})
    login(client, "other@example.com", "password123")
    assert post(client, "/shipment/1/issues", {"issue_type": "Wrong goods", "description": "Test"}).status_code == 403
    assert client.get("/shipment/1").status_code == 403
