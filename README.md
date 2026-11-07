# SwiftRoute Logistics

A responsive, student-scale logistics management prototype built with Flask and SQLite. Customers can register, book shipments and track their parcels; administrators can manage shipment statuses and event histories.

Shipment owners can report a shipping failure or wrong goods from the private shipment detail page. Operations can review open reports and record a resolution; the owner can see the outcome on that page. Reports and resolution notes are not shown on public tracking pages. Reporting or resolving an issue does not automatically change the shipment status; operations can separately use the existing Exception transition when appropriate.

## Run locally

Requires Python 3.9 or later.

```bash
python3 -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
python -m pip install -r requirements.txt
python app.py
```

Open http://127.0.0.1:5000. The database is created and seeded automatically at `instance/logistics.sqlite3`. Stop the application and delete this file to reset the demo data. For stable sessions across restarts, set the `SECRET_KEY` environment variable to a long, random value.

## Demo accounts

| Role | Email | Password |
| --- | --- | --- |
| Customer | customer@swiftroute.test | Customer123! |
| Administrator | admin@swiftroute.test | Admin123! |

Try tracking `SRL202611060001` (in transit), `SRL202611060002` (delivered), or `SRL202611060003` (booked). Sample dates are illustrative. Admin notes are publicly visible, so do not put private information in them.

## Test

```bash
pytest -q
```

## Prototype boundary

SwiftRoute is fictional and is not affiliated with SF Express. It does not dispatch couriers or connect to live tracking, payments, GPS or notifications. Status updates and issue resolutions are entered manually; reporting an issue does not arrange a replacement, return or refund. Estimated delivery is a simple demonstration rule: one day for Express and three days for Standard. The seeded accounts and development server are for local demonstration only, not production deployment.
