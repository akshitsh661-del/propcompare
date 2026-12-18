"""
Database layer for PropCompare (Real Estate & Property Price Comparison Platform).
Uses Python's built-in sqlite3 module so the project runs with zero external dependencies.
"""

import hashlib
import json
import os
import secrets
import sqlite3
from datetime import datetime, timezone

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, "data")
DB_PATH = os.path.join(DATA_DIR, "realestate.db")

DISTRICTS = ["Pune", "Nagpur", "Nashik", "Thane"]
PROPERTY_TYPES = ["Flat", "Plot", "House", "Commercial"]
CONFIGURATIONS = ["1 BHK", "2 BHK", "3 BHK", "4 BHK", "Studio", "Open Plot", "Commercial Space"]
ALL_AMENITIES = [
    "Parking",
    "Lift",
    "24/7 Water",
    "Security",
    "Park",
    "Gym",
    "Power Backup",
    "Near Metro/Highway",
]


def get_connection(db_path=DB_PATH):
    """Return a SQLite connection with row_factory enabled."""
    os.makedirs(os.path.dirname(db_path), exist_ok=True)
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def hash_password(password: str, salt: str | None = None) -> str:
    """Hash a password with a per-user random salt using PBKDF2-HMAC-SHA256."""
    if salt is None:
        salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000)
    return f"{salt}${digest.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a plaintext password against a stored salt$hash string."""
    try:
        salt, _ = stored_hash.split("$", 1)
    except ValueError:
        return False
    return secrets.compare_digest(hash_password(password, salt), stored_hash)


def init_db(db_path=DB_PATH):
    """Create tables if needed and seed realistic sample brokers & properties on first run."""
    conn = get_connection(db_path)
    try:
        with conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS brokers (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    agency_name TEXT NOT NULL,
                    email TEXT NOT NULL UNIQUE,
                    phone TEXT NOT NULL,
                    password_hash TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS sessions (
                    token TEXT PRIMARY KEY,
                    broker_id INTEGER NOT NULL,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (broker_id) REFERENCES brokers(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS properties (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    broker_id INTEGER NOT NULL,
                    title TEXT NOT NULL,
                    property_type TEXT NOT NULL,
                    district TEXT NOT NULL,
                    locality TEXT NOT NULL,
                    price INTEGER NOT NULL,
                    area_sqft INTEGER NOT NULL,
                    configuration TEXT NOT NULL,
                    amenities_json TEXT NOT NULL,
                    image_url TEXT NOT NULL,
                    description TEXT NOT NULL,
                    broker_name TEXT NOT NULL,
                    broker_agency TEXT NOT NULL,
                    broker_phone TEXT NOT NULL,
                    broker_email TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (broker_id) REFERENCES brokers(id) ON DELETE CASCADE
                );
                """
            )

            existing = conn.execute("SELECT COUNT(*) AS cnt FROM properties").fetchone()["cnt"]
            if existing == 0:
                seed_data(conn)
    finally:
        conn.close()


def seed_data(conn: sqlite3.Connection):
    """Insert 3 realistic brokers and 14 sample property listings across 4 districts."""
    now = datetime.now(timezone.utc).isoformat()

    brokers = [
        ("Rajesh Kulkarni", "Sahyadri Realty Group", "rajesh@sahyadrirealty.in", "+91 98220 11234", hash_password("broker123")),
        ("Priya Deshmukh", "Vidarbha Prime Homes", "priya@vidarbhahomes.in", "+91 97650 44567", hash_password("broker123")),
        ("Amit Verma", "MetroEdge Properties", "amit@metroedge.in", "+91 98190 77890", hash_password("broker123")),
    ]

    broker_ids = []
    for b in brokers:
        cur = conn.execute(
            """
            INSERT INTO brokers (name, agency_name, email, phone, password_hash, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (*b, now),
        )
        broker_ids.append(cur.lastrowid)

    # 14 realistic listings across Pune, Nagpur, Nashik, and Thane
    # Includes multiple Flats in the ₹8 Lakh – ₹12 Lakh range for immediate demo of budget filter & Best Value comparison
    sample_properties = [
        # --- PUNE ---
        {
            "broker_idx": 0,
            "title": "GreenView Budget 1 BHK Flat",
            "property_type": "Flat",
            "district": "Pune",
            "locality": "Wagholi, Pune",
            "price": 920000,
            "area_sqft": 640,
            "configuration": "1 BHK",
            "amenities": ["Parking", "Lift", "24/7 Water", "Security", "Park", "Power Backup", "Near Metro/Highway"],
            "image_url": "/images/flat-1.svg",
            "description": "Well-ventilated 1 BHK apartment in a gated community near Pune-Nagar Highway with 24/7 water, backup power, and covered two-wheeler/car parking.",
        },
        {
            "broker_idx": 2,
            "title": "Shree Ganesh Cozy 1 BHK",
            "property_type": "Flat",
            "district": "Pune",
            "locality": "Chakan, Pune",
            "price": 850000,
            "area_sqft": 520,
            "configuration": "1 BHK",
            "amenities": ["Parking", "24/7 Water", "Security"],
            "image_url": "/images/flat-2.svg",
            "description": "Affordable starter home close to Chakan MIDC industrial hub with good bus connectivity and daily-needs market nearby.",
        },
        {
            "broker_idx": 1,
            "title": "Skyline Compact 2 BHK Flat",
            "property_type": "Flat",
            "district": "Pune",
            "locality": "Talegaon Dabhade, Pune",
            "price": 1150000,
            "area_sqft": 780,
            "configuration": "2 BHK",
            "amenities": ["Parking", "Lift", "24/7 Water", "Security", "Park", "Gym", "Power Backup"],
            "image_url": "/images/flat-3.svg",
            "description": "Spacious 2 BHK budget flat with modern clubhouse gym, landscaped garden, and quick access to Talegaon railway station.",
        },
        {
            "broker_idx": 0,
            "title": "Nisarga Residential NA Plot",
            "property_type": "Plot",
            "district": "Pune",
            "locality": "Pirangut, Pune",
            "price": 1000000,
            "area_sqft": 1200,
            "configuration": "Open Plot",
            "amenities": ["24/7 Water", "Security", "Near Metro/Highway"],
            "image_url": "/images/plot-1.svg",
            "description": "Clear-title NA residential plot with internal tar road, boundary demarcation, and electricity pole ready for construction.",
        },
        # --- NAGPUR ---
        {
            "broker_idx": 1,
            "title": "OrangeCity Smart 1 BHK Flat",
            "property_type": "Flat",
            "district": "Nagpur",
            "locality": "Hingna Road, Nagpur",
            "price": 890000,
            "area_sqft": 610,
            "configuration": "1 BHK",
            "amenities": ["Parking", "Lift", "24/7 Water", "Security", "Power Backup", "Near Metro/Highway"],
            "image_url": "/images/flat-2.svg",
            "description": "Ready-to-move 1 BHK flat just 800m from Hingna Metro Station. Ideal for working professionals and small families.",
        },
        {
            "broker_idx": 2,
            "title": "MetroSquare Value 2 BHK Flat",
            "property_type": "Flat",
            "district": "Nagpur",
            "locality": "Mihan Bypass, Nagpur",
            "price": 980000,
            "area_sqft": 740,
            "configuration": "2 BHK",
            "amenities": ["Parking", "Lift", "24/7 Water", "Security", "Park", "Gym", "Power Backup", "Near Metro/Highway"],
            "image_url": "/images/flat-1.svg",
            "description": "All-amenity 2 BHK apartment offering maximum square footage per rupee near MIHAN SEZ and Nagpur Metro corridor.",
        },
        {
            "broker_idx": 1,
            "title": "Saraswati Independent House",
            "property_type": "House",
            "district": "Nagpur",
            "locality": "Koradi Road, Nagpur",
            "price": 1850000,
            "area_sqft": 1100,
            "configuration": "2 BHK",
            "amenities": ["Parking", "24/7 Water", "Security", "Park", "Power Backup"],
            "image_url": "/images/house-1.svg",
            "description": "Independent ground-floor row house with private front yard, overhead tank, and dedicated car porch.",
        },
        # --- NASHIK ---
        {
            "broker_idx": 0,
            "title": "Godavari Breeze 1 BHK Flat",
            "property_type": "Flat",
            "district": "Nashik",
            "locality": "Pathardi Phata, Nashik",
            "price": 820000,
            "area_sqft": 585,
            "configuration": "1 BHK",
            "amenities": ["Parking", "Lift", "24/7 Water", "Security", "Park"],
            "image_url": "/images/flat-3.svg",
            "description": "Peaceful 1 BHK apartment near Mumbai-Agra Highway with children's play park and rainwater harvesting.",
        },
        {
            "broker_idx": 2,
            "title": "Vineyard Crest 2 BHK Flat",
            "property_type": "Flat",
            "district": "Nashik",
            "locality": "Adgaon, Nashik",
            "price": 1080000,
            "area_sqft": 790,
            "configuration": "2 BHK",
            "amenities": ["Parking", "Lift", "24/7 Water", "Security", "Park", "Power Backup", "Near Metro/Highway"],
            "image_url": "/images/flat-1.svg",
            "description": "East-facing 2 BHK flat with wide balcony, solar water heating, and easy highway connectivity.",
        },
        {
            "broker_idx": 0,
            "title": "Nashik Highway Commercial Shop",
            "property_type": "Commercial",
            "district": "Nashik",
            "locality": "Dwarka Circle, Nashik",
            "price": 1450000,
            "area_sqft": 420,
            "configuration": "Commercial Space",
            "amenities": ["Parking", "24/7 Water", "Security", "Power Backup", "Near Metro/Highway"],
            "image_url": "/images/commercial-1.svg",
            "description": "Road-facing ground-floor retail shop suitable for clinic, pharmacy, coaching class, or office setup.",
        },
        # --- THANE ---
        {
            "broker_idx": 2,
            "title": "Ambernath Sunrise 1 BHK Flat",
            "property_type": "Flat",
            "district": "Thane",
            "locality": "Ambernath East, Thane",
            "price": 960000,
            "area_sqft": 570,
            "configuration": "1 BHK",
            "amenities": ["Parking", "Lift", "24/7 Water", "Security", "Power Backup", "Near Metro/Highway"],
            "image_url": "/images/flat-2.svg",
            "description": "Well-maintained 1 BHK apartment 10 mins from Ambernath railway station with CCTV surveillance and lift backup.",
        },
        {
            "broker_idx": 1,
            "title": "Badlapur Palm 1 BHK Flat",
            "property_type": "Flat",
            "district": "Thane",
            "locality": "Badlapur West, Thane",
            "price": 875000,
            "area_sqft": 550,
            "configuration": "1 BHK",
            "amenities": ["Parking", "Lift", "24/7 Water", "Security", "Park", "Gym"],
            "image_url": "/images/flat-3.svg",
            "description": "Budget-friendly 1 BHK flat inside a clean residential complex with gym, landscaped garden, and 24-hour security.",
        },
        {
            "broker_idx": 0,
            "title": "Kalyan Heights 2 BHK Flat",
            "property_type": "Flat",
            "district": "Thane",
            "locality": "Kalyan East, Thane",
            "price": 1190000,
            "area_sqft": 710,
            "configuration": "2 BHK",
            "amenities": ["Parking", "Lift", "24/7 Water", "Security", "Power Backup", "Near Metro/Highway"],
            "image_url": "/images/flat-1.svg",
            "description": "Corner 2 BHK flat with modular kitchen platform, vitrified flooring, and fast access to upcoming metro line.",
        },
        {
            "broker_idx": 2,
            "title": "Shahapur Corner Villa House",
            "property_type": "House",
            "district": "Thane",
            "locality": "Shahapur, Thane",
            "price": 2250000,
            "area_sqft": 1350,
            "configuration": "3 BHK",
            "amenities": ["Parking", "24/7 Water", "Security", "Park", "Power Backup", "Near Metro/Highway"],
            "image_url": "/images/house-1.svg",
            "description": "Spacious 3 BHK independent bungalow near Mumbai-Nashik Expressway with private lawn and twin car parking.",
        },
    ]

    for item in sample_properties:
        b_idx = item["broker_idx"]
        b_name, b_agency, b_email, b_phone, _ = brokers[b_idx]
        conn.execute(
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
                broker_ids[b_idx],
                item["title"],
                item["property_type"],
                item["district"],
                item["locality"],
                item["price"],
                item["area_sqft"],
                item["configuration"],
                json.dumps(item["amenities"]),
                item["image_url"],
                item["description"],
                b_name,
                b_agency,
                b_phone,
                b_email,
                now,
            ),
        )
    conn.commit()


def serialize_property(row: sqlite3.Row) -> dict:
    """Convert a property DB row into a JSON-friendly dictionary with computed price_per_sqft."""
    amenities = json.loads(row["amenities_json"])
    area = max(int(row["area_sqft"]), 1)
    price = int(row["price"])
    return {
        "id": row["id"],
        "broker_id": row["broker_id"],
        "title": row["title"],
        "property_type": row["property_type"],
        "district": row["district"],
        "locality": row["locality"],
        "price": price,
        "area_sqft": area,
        "price_per_sqft": round(price / area),
        "configuration": row["configuration"],
        "amenities": amenities,
        "image_url": row["image_url"],
        "description": row["description"],
        "broker_name": row["broker_name"],
        "broker_agency": row["broker_agency"],
        "broker_phone": row["broker_phone"],
        "broker_email": row["broker_email"],
        "created_at": row["created_at"],
    }
