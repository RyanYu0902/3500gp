import os
import re
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone
from functools import wraps

from flask import Flask, abort, flash, g, redirect, render_template, request, session, url_for
from werkzeug.security import check_password_hash, generate_password_hash


STATUS_FLOW = {
    "Booked": ["Picked up", "Exception"],
    "Picked up": ["In transit", "Exception"],
    "In transit": ["Out for delivery", "Exception"],
    "Out for delivery": ["Delivered", "Exception"],
    "Exception": ["In transit", "Out for delivery"],
    "Delivered": [],
}
STATUSES = list(STATUS_FLOW)


def create_app(test_config=None):
    app = Flask(__name__, instance_relative_config=True)
    app.config.from_mapping(
        SECRET_KEY=os.environ.get("SECRET_KEY") or secrets.token_hex(32),
        DATABASE=os.path.join(app.instance_path, "logistics.sqlite3"),
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
    )
    if test_config:
        app.config.update(test_config)
    os.makedirs(os.path.dirname(app.config["DATABASE"]), exist_ok=True)

    def db():
        if "db" not in g:
            g.db = sqlite3.connect(app.config["DATABASE"])
            g.db.row_factory = sqlite3.Row
            g.db.execute("PRAGMA foreign_keys = ON")
        return g.db

    @app.teardown_appcontext
    def close_db(error):
        connection = g.pop("db", None)
        if connection is not None:
            connection.close()

    with app.app_context():
        connection = db()
        connection.executescript("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('customer','admin')),
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS shipments (
                id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
                tracking_no TEXT NOT NULL UNIQUE, sender_name TEXT NOT NULL, sender_phone TEXT NOT NULL,
                sender_address TEXT NOT NULL, recipient_name TEXT NOT NULL, recipient_phone TEXT NOT NULL,
                recipient_address TEXT NOT NULL, origin TEXT NOT NULL, destination TEXT NOT NULL,
                description TEXT NOT NULL, weight REAL NOT NULL CHECK(weight BETWEEN 0.1 AND 70),
                service TEXT NOT NULL CHECK(service IN ('Standard','Express')),
                status TEXT NOT NULL, created_at TEXT NOT NULL, estimated_delivery TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS tracking_events (
                id INTEGER PRIMARY KEY, shipment_id INTEGER NOT NULL REFERENCES shipments(id),
                status TEXT NOT NULL, description TEXT NOT NULL, event_time TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS shipment_issues (
                id INTEGER PRIMARY KEY, shipment_id INTEGER NOT NULL REFERENCES shipments(id),
                issue_type TEXT NOT NULL CHECK(issue_type IN ('Shipping failure','Wrong goods')),
                description TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('Open','Resolved')),
                created_at TEXT NOT NULL, resolution TEXT, resolved_at TEXT
            );
            CREATE INDEX IF NOT EXISTS shipment_user_idx ON shipments(user_id);
            CREATE INDEX IF NOT EXISTS event_shipment_idx ON tracking_events(shipment_id);
            CREATE INDEX IF NOT EXISTS issue_shipment_idx ON shipment_issues(shipment_id);
        """)
        if not connection.execute("SELECT 1 FROM users LIMIT 1").fetchone():
            now = "2026-11-06 09:00:00"
            connection.executemany("INSERT INTO users (name,email,password_hash,role,created_at) VALUES (?,?,?,?,?)", [
                ("Alex Morgan", "customer@swiftroute.test", generate_password_hash("Customer123!", method="pbkdf2:sha256"), "customer", now),
                ("Operations Admin", "admin@swiftroute.test", generate_password_hash("Admin123!", method="pbkdf2:sha256"), "admin", now),
            ])
            examples = [
                ("SRL202611060001", "Hong Kong", "Kowloon", "Express", 2.5, "In transit", "2026-11-07"),
                ("SRL202611060002", "Hong Kong", "Sha Tin", "Standard", 1.2, "Delivered", "2026-11-09"),
                ("SRL202611060003", "Kowloon", "Hong Kong", "Standard", 3.0, "Booked", "2026-11-09"),
            ]
            for number, origin, destination, service, weight, status, eta in examples:
                cursor = connection.execute("""INSERT INTO shipments
                    (user_id,tracking_no,sender_name,sender_phone,sender_address,recipient_name,recipient_phone,
                     recipient_address,origin,destination,description,weight,service,status,created_at,estimated_delivery)
                    VALUES (1,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""", (number, "Alex Morgan", "+852 5555 0101", "12 Sample Street", "Jamie Lee", "+852 5555 0102", "8 Example Road", origin, destination, "Sample parcel", weight, service, status, now, eta))
                shipment_id = cursor.lastrowid
                connection.execute("INSERT INTO tracking_events (shipment_id,status,description,event_time) VALUES (?,?,?,?)", (shipment_id, "Booked", "Shipment created. Awaiting courier pickup.", now))
                if status in ("In transit", "Delivered"):
                    connection.execute("INSERT INTO tracking_events (shipment_id,status,description,event_time) VALUES (?,?,?,?)", (shipment_id, "Picked up", "Parcel collected by operations.", "2026-11-06 11:15:00"))
                    connection.execute("INSERT INTO tracking_events (shipment_id,status,description,event_time) VALUES (?,?,?,?)", (shipment_id, "In transit", "Parcel is moving through the network.", "2026-11-06 14:30:00"))
                if status == "Delivered":
                    connection.execute("INSERT INTO tracking_events (shipment_id,status,description,event_time) VALUES (?,?,?,?)", (shipment_id, "Out for delivery", "Parcel is out for delivery.", "2026-11-07 09:00:00"))
                    connection.execute("INSERT INTO tracking_events (shipment_id,status,description,event_time) VALUES (?,?,?,?)", (shipment_id, "Delivered", "Parcel delivered successfully.", "2026-11-07 15:00:00"))
            connection.commit()

    @app.before_request
    def load_user_and_check_csrf():
        g.user = db().execute("SELECT id,name,email,role FROM users WHERE id = ?", (session.get("user_id"),)).fetchone() if session.get("user_id") else None
        if "csrf_token" not in session:
            session["csrf_token"] = secrets.token_urlsafe(32)
        if request.method == "POST" and not secrets.compare_digest(session["csrf_token"], request.form.get("csrf_token", "")):
            abort(400, "Invalid or missing CSRF token.")

    @app.context_processor
    def globals_for_templates():
        return {"csrf_token": session.get("csrf_token"), "status_flow": STATUS_FLOW}

    def login_required(view):
        @wraps(view)
        def wrapped(*args, **kwargs):
            if not g.user:
                flash("Please sign in to continue.", "info")
                return redirect(url_for("login"))
            return view(*args, **kwargs)
        return wrapped

    def admin_required(view):
        @wraps(view)
        @login_required
        def wrapped(*args, **kwargs):
            if g.user["role"] != "admin":
                abort(403)
            return view(*args, **kwargs)
        return wrapped

    def timestamp():
        return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")

    def events_for(shipment_id):
        return db().execute("SELECT * FROM tracking_events WHERE shipment_id = ? ORDER BY event_time DESC, id DESC", (shipment_id,)).fetchall()

    @app.route("/")
    def home():
        return render_template("home.html")

    @app.route("/track")
    def track():
        number = request.args.get("number", "").strip().upper()
        shipment = db().execute("SELECT id,tracking_no,origin,destination,service,weight,status,created_at,estimated_delivery FROM shipments WHERE tracking_no = ?", (number,)).fetchone() if number else None
        return render_template("track.html", number=number, shipment=shipment, events=events_for(shipment["id"]) if shipment else [])

    @app.route("/register", methods=["GET", "POST"])
    def register():
        if request.method == "POST":
            name, email, password = request.form.get("name", "").strip(), request.form.get("email", "").strip().lower(), request.form.get("password", "")
            if not name or len(name) > 100 or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email) or len(email) > 254 or not 8 <= len(password) <= 128:
                flash("Enter a name, a valid email and a password of at least 8 characters.", "error")
            else:
                try:
                    db().execute("INSERT INTO users (name,email,password_hash,role,created_at) VALUES (?,?,?,?,?)", (name, email, generate_password_hash(password, method="pbkdf2:sha256"), "customer", timestamp()))
                    db().commit()
                    flash("Your account is ready. Sign in to get started.", "success")
                    return redirect(url_for("login"))
                except sqlite3.IntegrityError:
                    flash("An account with that email already exists.", "error")
        return render_template("auth.html", mode="register")

    @app.route("/login", methods=["GET", "POST"])
    def login():
        if request.method == "POST":
            user = db().execute("SELECT * FROM users WHERE email = ?", (request.form.get("email", "").strip().lower(),)).fetchone()
            if user and check_password_hash(user["password_hash"], request.form.get("password", "")):
                session.clear()
                session["user_id"] = user["id"]
                return redirect(url_for("admin" if user["role"] == "admin" else "dashboard"))
            flash("Incorrect email or password.", "error")
        return render_template("auth.html", mode="login")

    @app.post("/logout")
    def logout():
        session.clear()
        return redirect(url_for("home"))

    @app.route("/ship", methods=["GET", "POST"])
    @login_required
    def ship():
        if g.user["role"] != "customer":
            abort(403)
        if request.method == "POST":
            fields = ["sender_name", "sender_phone", "sender_address", "recipient_name", "recipient_phone", "recipient_address", "origin", "destination", "description"]
            values = {field: request.form.get(field, "").strip() for field in fields}
            service = request.form.get("service", "")
            try:
                weight = float(request.form.get("weight", ""))
            except ValueError:
                weight = 0
            phones_valid = all(re.fullmatch(r"[+\d ()-]{7,25}", values[field]) and sum(char.isdigit() for char in values[field]) >= 7 for field in ("sender_phone", "recipient_phone"))
            if any(not value or len(value) > 200 for value in values.values()) or not phones_valid or service not in ("Standard", "Express") or not 0.1 <= weight <= 70:
                flash("Complete all fields, use valid phone numbers and enter a weight between 0.1 and 70 kg.", "error")
            else:
                now = datetime.now(timezone.utc)
                eta = (now + timedelta(days=1 if service == "Express" else 3)).date().isoformat()
                number = "SRL" + now.strftime("%Y%m%d") + secrets.token_hex(4).upper()
                cursor = db().execute("""INSERT INTO shipments (user_id,tracking_no,sender_name,sender_phone,sender_address,recipient_name,recipient_phone,recipient_address,origin,destination,description,weight,service,status,created_at,estimated_delivery) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""", (g.user["id"], number, *(values[field] for field in fields), weight, service, "Booked", timestamp(), eta))
                db().execute("INSERT INTO tracking_events (shipment_id,status,description,event_time) VALUES (?,?,?,?)", (cursor.lastrowid, "Booked", "Shipment created. Awaiting courier pickup.", timestamp()))
                db().commit()
                flash("Your shipment has been booked successfully.", "success")
                return redirect(url_for("shipment_detail", shipment_id=cursor.lastrowid))
        return render_template("ship.html")

    @app.route("/dashboard")
    @login_required
    def dashboard():
        if g.user["role"] == "admin":
            return redirect(url_for("admin"))
        shipments = db().execute("SELECT * FROM shipments WHERE user_id = ? ORDER BY id DESC", (g.user["id"],)).fetchall()
        return render_template("dashboard.html", shipments=shipments)

    @app.route("/shipment/<int:shipment_id>")
    @login_required
    def shipment_detail(shipment_id):
        shipment = db().execute("SELECT * FROM shipments WHERE id = ?", (shipment_id,)).fetchone()
        if not shipment:
            abort(404)
        if g.user["role"] != "admin" and shipment["user_id"] != g.user["id"]:
            abort(403)
        issues = db().execute("SELECT * FROM shipment_issues WHERE shipment_id = ? ORDER BY id DESC", (shipment_id,)).fetchall()
        return render_template("detail.html", shipment=shipment, events=events_for(shipment_id), issues=issues)

    @app.post("/shipment/<int:shipment_id>/issues")
    @login_required
    def report_issue(shipment_id):
        shipment = db().execute("SELECT * FROM shipments WHERE id = ?", (shipment_id,)).fetchone()
        if not shipment:
            abort(404)
        if g.user["role"] != "customer" or shipment["user_id"] != g.user["id"]:
            abort(403)
        issue_type = request.form.get("issue_type", "")
        description = request.form.get("description", "").strip()
        if issue_type not in ("Shipping failure", "Wrong goods") or not 1 <= len(description) <= 500:
            flash("Choose an issue type and provide a description of up to 500 characters.", "error")
        else:
            db().execute("INSERT INTO shipment_issues (shipment_id,issue_type,description,status,created_at) VALUES (?,?,?,?,?)", (shipment_id, issue_type, description, "Open", timestamp()))
            db().commit()
            flash("Your issue has been reported to operations.", "success")
        return redirect(url_for("shipment_detail", shipment_id=shipment_id))

    @app.route("/admin")
    @admin_required
    def admin():
        shipments = db().execute("SELECT * FROM shipments ORDER BY id DESC").fetchall()
        counts = {status: sum(shipment["status"] == status for shipment in shipments) for status in STATUSES}
        issues = db().execute("""SELECT shipment_issues.*, shipments.tracking_no FROM shipment_issues
            JOIN shipments ON shipments.id = shipment_issues.shipment_id
            WHERE shipment_issues.status = 'Open' ORDER BY shipment_issues.id DESC""").fetchall()
        return render_template("admin.html", shipments=shipments, counts=counts, issues=issues)

    @app.post("/admin/issues/<int:issue_id>/resolve")
    @admin_required
    def resolve_issue(issue_id):
        issue = db().execute("SELECT * FROM shipment_issues WHERE id = ?", (issue_id,)).fetchone()
        if not issue:
            abort(404)
        resolution = request.form.get("resolution", "").strip()
        if not 1 <= len(resolution) <= 500:
            flash("Provide a resolution note of up to 500 characters.", "error")
        else:
            cursor = db().execute("UPDATE shipment_issues SET status = 'Resolved', resolution = ?, resolved_at = ? WHERE id = ? AND status = 'Open'", (resolution, timestamp(), issue_id))
            if cursor.rowcount:
                db().commit()
                flash("Issue marked as resolved.", "success")
            else:
                flash("This issue has already been resolved.", "error")
        return redirect(url_for("admin"))

    @app.post("/admin/shipment/<int:shipment_id>/status")
    @admin_required
    def update_status(shipment_id):
        shipment = db().execute("SELECT * FROM shipments WHERE id = ?", (shipment_id,)).fetchone()
        if not shipment:
            abort(404)
        status, note = request.form.get("status", ""), request.form.get("note", "").strip()
        if status not in STATUS_FLOW[shipment["status"]] or len(note) > 200:
            flash("That status transition or note is invalid.", "error")
        else:
            cursor = db().execute("UPDATE shipments SET status = ? WHERE id = ? AND status = ?", (status, shipment_id, shipment["status"]))
            if cursor.rowcount:
                db().execute("INSERT INTO tracking_events (shipment_id,status,description,event_time) VALUES (?,?,?,?)", (shipment_id, status, note or f"Shipment status updated to {status}.", timestamp()))
                db().commit()
                flash("Shipment status updated.", "success")
            else:
                flash("The shipment changed. Refresh and try again.", "error")
        return redirect(url_for("admin"))

    return app


app = create_app()

if __name__ == "__main__":
    app.run()
