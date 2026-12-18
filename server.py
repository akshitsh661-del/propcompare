"""
PropCompare REST API & Static File Server.
Zero external dependencies — runs using Python 3 standard library only.
"""

import base64
import json
import mimetypes
import os
import re
import secrets
import sys
from contextlib import closing
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from db import (
    ALL_AMENITIES,
    CONFIGURATIONS,
    DB_PATH,
    DISTRICTS,
    PROPERTY_TYPES,
    get_connection,
    hash_password,
    init_db,
    serialize_property,
    verify_password,
)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PUBLIC_DIR = os.path.join(BASE_DIR, "public")
UPLOAD_DIR = os.path.join(PUBLIC_DIR, "uploads")

DEFAULT_IMAGE_BY_TYPE = {
    "Flat": "/images/flat-1.svg",
    "House": "/images/house-1.svg",
    "Plot": "/images/plot-1.svg",
    "Commercial": "/images/commercial-1.svg",
}


class PropCompareHandler(SimpleHTTPRequestHandler):
    """Serves static frontend assets from ./public and JSON REST endpoints under /api."""

    db_path = DB_PATH

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=PUBLIC_DIR, **kwargs)

    def log_message(self, format, *args):
        # Keep console logs clean and readable during live presentations
        sys.stdout.write(f"[HTTP] {self.address_string()} - {format % args}\n")

    # ---- JSON & Auth Helpers ----

    def send_json(self, status: int, payload: dict):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def read_json_body(self) -> dict | None:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return None
        if length <= 0 or length > 8 * 1024 * 1024:  # 8 MB limit
            return None
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
            return data if isinstance(data, dict) else None
        except (UnicodeDecodeError, json.JSONDecodeError):
            return None

    def get_authenticated_broker(self):
        auth_header = self.headers.get("Authorization", "")
        if not auth_header.startswith("Bearer "):
            return None
        token = auth_header.split(" ", 1)[1].strip()
        if not token:
            return None
        with closing(get_connection(self.db_path)) as conn:
            row = conn.execute(
                """
                SELECT b.id, b.name, b.agency_name, b.email, b.phone
                FROM sessions s
                JOIN brokers b ON b.id = s.broker_id
                WHERE s.token = ?
                """,
                (token,),
            ).fetchone()
            return dict(row) if row else None

    # ---- HTTP Verb Dispatchers ----

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/"):
            self.handle_api_get(parsed)
            return

        # Serve SPA fallback for clean paths
        if parsed.path == "/" or parsed.path == "":
            self.path = "/index.html"
        return super().do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/auth/register":
            self.handle_register()
        elif parsed.path == "/api/auth/login":
            self.handle_login()
        elif parsed.path == "/api/auth/logout":
            self.handle_logout()
        elif parsed.path == "/api/properties":
            self.handle_create_property()
        elif parsed.path == "/api/upload":
            self.handle_image_upload()
        else:
            self.send_json(HTTPStatus.NOT_FOUND, {"error": "Endpoint not found"})

    def do_PUT(self):
        parsed = urlparse(self.path)
        match = re.fullmatch(r"/api/properties/(\d+)", parsed.path)
        if match:
            self.handle_update_property(int(match.group(1)))
        else:
            self.send_json(HTTPStatus.NOT_FOUND, {"error": "Endpoint not found"})

    def do_DELETE(self):
        parsed = urlparse(self.path)
        match = re.fullmatch(r"/api/properties/(\d+)", parsed.path)
        if match:
            self.handle_delete_property(int(match.group(1)))
        else:
            self.send_json(HTTPStatus.NOT_FOUND, {"error": "Endpoint not found"})

    # ---- API Handlers ----

    def handle_api_get(self, parsed):
        path = parsed.path
        if path == "/api/health":
            self.send_json(HTTPStatus.OK, {"status": "ok", "service": "PropCompare"})
            return

        if path == "/api/meta":
            self.send_json(
                HTTPStatus.OK,
                {
                    "districts": DISTRICTS,
                    "property_types": PROPERTY_TYPES,
                    "configurations": CONFIGURATIONS,
                    "amenities": ALL_AMENITIES,
                },
            )
            return

        if path == "/api/auth/me":
            broker = self.get_authenticated_broker()
            if not broker:
                self.send_json(HTTPStatus.UNAUTHORIZED, {"error": "Not authenticated"})
                return
            self.send_json(HTTPStatus.OK, {"broker": broker})
            return

        if path == "/api/properties":
            self.handle_list_properties(parse_qs(parsed.query))
            return

        match = re.fullmatch(r"/api/properties/(\d+)", path)
        if match:
            prop_id = int(match.group(1))
            with closing(get_connection(self.db_path)) as conn:
                row = conn.execute("SELECT * FROM properties WHERE id = ?", (prop_id,)).fetchone()
                if not row:
                    self.send_json(HTTPStatus.NOT_FOUND, {"error": "Property not found"})
                    return
                self.send_json(HTTPStatus.OK, {"property": serialize_property(row)})
            return

        self.send_json(HTTPStatus.NOT_FOUND, {"error": "Endpoint not found"})

    def handle_list_properties(self, query_params: dict):
        clauses = []
        args = []

        district = (query_params.get("district", [""])[0] or "").strip()
        if district and district.lower() != "all":
            clauses.append("district = ?")
            args.append(district)

        prop_type = (query_params.get("property_type", [""])[0] or "").strip()
        if prop_type and prop_type.lower() != "all":
            clauses.append("property_type = ?")
            args.append(prop_type)

        max_budget_raw = (query_params.get("max_budget", [""])[0] or "").strip()
        if max_budget_raw:
            try:
                max_budget = int(float(max_budget_raw))
                if max_budget > 0:
                    clauses.append("price <= ?")
                    args.append(max_budget)
            except ValueError:
                pass

        broker_id_raw = (query_params.get("broker_id", [""])[0] or "").strip()
        if broker_id_raw:
            try:
                clauses.append("broker_id = ?")
                args.append(int(broker_id_raw))
            except ValueError:
                pass

        search_q = (query_params.get("q", [""])[0] or "").strip().lower()
        if search_q:
            clauses.append("(LOWER(title) LIKE ? OR LOWER(locality) LIKE ? OR LOWER(broker_agency) LIKE ?)")
            like = f"%{search_q}%"
            args.extend([like, like, like])

        sql = "SELECT * FROM properties"
        if clauses:
            sql += " WHERE " + " AND ".join(clauses)
        sql += " ORDER BY id DESC"

        with closing(get_connection(self.db_path)) as conn:
            rows = conn.execute(sql, args).fetchall()
            items = [serialize_property(r) for r in rows]

        self.send_json(HTTPStatus.OK, {"properties": items, "count": len(items)})

    def handle_register(self):
        data = self.read_json_body()
        if not data:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid JSON payload"})
            return

        name = str(data.get("name", "")).strip()
        agency_name = str(data.get("agency_name", "")).strip()
        email = str(data.get("email", "")).strip().lower()
        phone = str(data.get("phone", "")).strip()
        password = str(data.get("password", ""))

        if not all([name, agency_name, email, phone, password]):
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "All registration fields are required"})
            return
        if len(password) < 6:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Password must be at least 6 characters"})
            return

        now = datetime.now(timezone.utc).isoformat()
        pw_hash = hash_password(password)

        try:
            with closing(get_connection(self.db_path)) as conn:
                cur = conn.execute(
                    """
                    INSERT INTO brokers (name, agency_name, email, phone, password_hash, created_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (name, agency_name, email, phone, pw_hash, now),
                )
                broker_id = cur.lastrowid
                token = secrets.token_urlsafe(32)
                conn.execute(
                    "INSERT INTO sessions (token, broker_id, created_at) VALUES (?, ?, ?)",
                    (token, broker_id, now),
                )
                conn.commit()
        except Exception as exc:
            if "UNIQUE constraint failed" in str(exc):
                self.send_json(HTTPStatus.CONFLICT, {"error": "A broker with this email already exists"})
                return
            self.send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": "Registration failed"})
            return

        self.send_json(
            HTTPStatus.CREATED,
            {
                "token": token,
                "broker": {
                    "id": broker_id,
                    "name": name,
                    "agency_name": agency_name,
                    "email": email,
                    "phone": phone,
                },
            },
        )

    def handle_login(self):
        data = self.read_json_body()
        if not data:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid JSON payload"})
            return

        email = str(data.get("email", "")).strip().lower()
        password = str(data.get("password", ""))
        if not email or not password:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Email and password are required"})
            return

        with closing(get_connection(self.db_path)) as conn:
            row = conn.execute("SELECT * FROM brokers WHERE LOWER(email) = ?", (email,)).fetchone()
            if not row or not verify_password(password, row["password_hash"]):
                self.send_json(HTTPStatus.UNAUTHORIZED, {"error": "Invalid email or password"})
                return

            token = secrets.token_urlsafe(32)
            now = datetime.now(timezone.utc).isoformat()
            conn.execute(
                "INSERT INTO sessions (token, broker_id, created_at) VALUES (?, ?, ?)",
                (token, row["id"], now),
            )
            conn.commit()

            broker = {
                "id": row["id"],
                "name": row["name"],
                "agency_name": row["agency_name"],
                "email": row["email"],
                "phone": row["phone"],
            }

        self.send_json(HTTPStatus.OK, {"token": token, "broker": broker})

    def handle_logout(self):
        auth_header = self.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header.split(" ", 1)[1].strip()
            if token:
                with closing(get_connection(self.db_path)) as conn:
                    conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
                    conn.commit()
        self.send_json(HTTPStatus.OK, {"message": "Logged out"})

    def validate_property_payload(self, data: dict, broker: dict):
        title = str(data.get("title", "")).strip()
        property_type = str(data.get("property_type", "")).strip()
        district = str(data.get("district", "")).strip()
        locality = str(data.get("locality", "")).strip()
        configuration = str(data.get("configuration", "")).strip()
        description = str(data.get("description", "")).strip()
        image_url = str(data.get("image_url", "")).strip()

        if property_type not in PROPERTY_TYPES:
            return None, f"Property type must be one of: {', '.join(PROPERTY_TYPES)}"
        if district not in DISTRICTS:
            return None, f"District must be one of: {', '.join(DISTRICTS)}"
        if not title or not locality or not configuration:
            return None, "Title, locality, and configuration are required"

        try:
            price = int(float(data.get("price", 0)))
            area_sqft = int(float(data.get("area_sqft", 0)))
        except (TypeError, ValueError):
            return None, "Price and Area must be valid numbers"

        if price <= 0 or area_sqft <= 0:
            return None, "Price and Area must be greater than zero"

        raw_amenities = data.get("amenities", [])
        if not isinstance(raw_amenities, list):
            return None, "Amenities must be a list"
        amenities = [a for a in raw_amenities if a in ALL_AMENITIES]

        if not image_url:
            image_url = DEFAULT_IMAGE_BY_TYPE.get(property_type, "/images/flat-1.svg")
        if not description:
            description = f"{configuration} {property_type} in {locality}, {district}."

        broker_name = str(data.get("broker_name", "")).strip() or broker["name"]
        broker_agency = str(data.get("broker_agency", "")).strip() or broker["agency_name"]
        broker_phone = str(data.get("broker_phone", "")).strip() or broker["phone"]
        broker_email = str(data.get("broker_email", "")).strip() or broker["email"]

        return {
            "title": title,
            "property_type": property_type,
            "district": district,
            "locality": locality,
            "price": price,
            "area_sqft": area_sqft,
            "configuration": configuration,
            "amenities_json": json.dumps(amenities),
            "image_url": image_url,
            "description": description,
            "broker_name": broker_name,
            "broker_agency": broker_agency,
            "broker_phone": broker_phone,
            "broker_email": broker_email,
        }, None

    def handle_create_property(self):
        broker = self.get_authenticated_broker()
        if not broker:
            self.send_json(HTTPStatus.UNAUTHORIZED, {"error": "Please log in as a broker first"})
            return

        data = self.read_json_body()
        if not data:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid JSON payload"})
            return

        clean, err = self.validate_property_payload(data, broker)
        if err:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": err})
            return

        now = datetime.now(timezone.utc).isoformat()
        with closing(get_connection(self.db_path)) as conn:
            cur = conn.execute(
                """
                INSERT INTO properties (
                    broker_id, title, property_type, district, locality,
                    price, area_sqft, configuration, amenities_json,
                    image_url, description, broker_name, broker_agency,
                    broker_phone, broker_email, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    broker["id"],
                    clean["title"],
                    clean["property_type"],
                    clean["district"],
                    clean["locality"],
                    clean["price"],
                    clean["area_sqft"],
                    clean["configuration"],
                    clean["amenities_json"],
                    clean["image_url"],
                    clean["description"],
                    clean["broker_name"],
                    clean["broker_agency"],
                    clean["broker_phone"],
                    clean["broker_email"],
                    now,
                ),
            )
            prop_id = cur.lastrowid
            conn.commit()
            row = conn.execute("SELECT * FROM properties WHERE id = ?", (prop_id,)).fetchone()

        self.send_json(HTTPStatus.CREATED, {"property": serialize_property(row)})

    def handle_update_property(self, prop_id: int):
        broker = self.get_authenticated_broker()
        if not broker:
            self.send_json(HTTPStatus.UNAUTHORIZED, {"error": "Please log in as a broker first"})
            return

        data = self.read_json_body()
        if not data:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid JSON payload"})
            return

        with closing(get_connection(self.db_path)) as conn:
            existing = conn.execute("SELECT * FROM properties WHERE id = ?", (prop_id,)).fetchone()
            if not existing:
                self.send_json(HTTPStatus.NOT_FOUND, {"error": "Property not found"})
                return
            if existing["broker_id"] != broker["id"]:
                self.send_json(HTTPStatus.FORBIDDEN, {"error": "You can only edit your own listings"})
                return

            clean, err = self.validate_property_payload(data, broker)
            if err:
                self.send_json(HTTPStatus.BAD_REQUEST, {"error": err})
                return

            conn.execute(
                """
                UPDATE properties
                SET title = ?, property_type = ?, district = ?, locality = ?,
                    price = ?, area_sqft = ?, configuration = ?, amenities_json = ?,
                    image_url = ?, description = ?, broker_name = ?, broker_agency = ?,
                    broker_phone = ?, broker_email = ?
                WHERE id = ?
                """,
                (
                    clean["title"],
                    clean["property_type"],
                    clean["district"],
                    clean["locality"],
                    clean["price"],
                    clean["area_sqft"],
                    clean["configuration"],
                    clean["amenities_json"],
                    clean["image_url"],
                    clean["description"],
                    clean["broker_name"],
                    clean["broker_agency"],
                    clean["broker_phone"],
                    clean["broker_email"],
                    prop_id,
                ),
            )
            conn.commit()
            updated = conn.execute("SELECT * FROM properties WHERE id = ?", (prop_id,)).fetchone()

        self.send_json(HTTPStatus.OK, {"property": serialize_property(updated)})

    def handle_delete_property(self, prop_id: int):
        broker = self.get_authenticated_broker()
        if not broker:
            self.send_json(HTTPStatus.UNAUTHORIZED, {"error": "Please log in as a broker first"})
            return

        with closing(get_connection(self.db_path)) as conn:
            existing = conn.execute("SELECT broker_id FROM properties WHERE id = ?", (prop_id,)).fetchone()
            if not existing:
                self.send_json(HTTPStatus.NOT_FOUND, {"error": "Property not found"})
                return
            if existing["broker_id"] != broker["id"]:
                self.send_json(HTTPStatus.FORBIDDEN, {"error": "You can only delete your own listings"})
                return
            conn.execute("DELETE FROM properties WHERE id = ?", (prop_id,))
            conn.commit()

        self.send_json(HTTPStatus.OK, {"deleted_id": prop_id})

    def handle_image_upload(self):
        """Accepts a base64 data URL image from a logged-in broker and saves it locally."""
        broker = self.get_authenticated_broker()
        if not broker:
            self.send_json(HTTPStatus.UNAUTHORIZED, {"error": "Please log in to upload images"})
            return

        data = self.read_json_body()
        if not data or not isinstance(data.get("data_url"), str):
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Missing data_url"})
            return

        match = re.match(r"^data:(image/(?:png|jpeg|jpg|webp|gif));base64,(.+)$", data["data_url"], re.IGNORECASE)
        if not match:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Unsupported image format. Use PNG, JPG, WEBP, or GIF."})
            return

        mime_type = match.group(1).lower()
        ext = mimetypes.guess_extension(mime_type) or ".png"
        if ext == ".jpe":
            ext = ".jpg"

        try:
            binary = base64.b64decode(match.group(2), validate=True)
        except Exception:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid base64 image data"})
            return

        if len(binary) > 4 * 1024 * 1024:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Image size must be under 4 MB"})
            return

        os.makedirs(UPLOAD_DIR, exist_ok=True)
        filename = f"prop_{broker['id']}_{secrets.token_hex(6)}{ext}"
        filepath = os.path.join(UPLOAD_DIR, filename)
        with open(filepath, "wb") as f:
            f.write(binary)

        self.send_json(HTTPStatus.CREATED, {"image_url": f"/uploads/{filename}"})


def create_server(host="127.0.0.1", port=8000, db_path=DB_PATH):
    """Initialize DB and return a configured ThreadingHTTPServer instance."""
    init_db(db_path)

    class CustomHandler(PropCompareHandler):
        pass

    CustomHandler.db_path = db_path
    return ThreadingHTTPServer((host, port), CustomHandler)


def main():
    port = int(os.environ.get("PORT", "8000"))
    host = os.environ.get("HOST", "127.0.0.1")
    server = create_server(host=host, port=port)
    print(f"PropCompare server running at http://{host}:{port}")
    print("Press Ctrl+C to stop.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
        server.server_close()


if __name__ == "__main__":
    main()
