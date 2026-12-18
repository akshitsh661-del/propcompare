# PropCompare — Real Estate & Property Price Comparison Web Application

A full-stack **Real Estate & Property Price Comparison** web application built for a college Minor Project. Property Brokers/Dealers can register, log in, and manage listings across districts, while Customers can filter by district, property type, and maximum budget (e.g., ₹10 Lakhs), compare 2–4 properties side-by-side, and automatically spot the **Best Value Property**.

---

## 1. Folder Structure

```text
PRO/
├── server.py                  # Python HTTP server, REST API & image upload handler
├── db.py                      # SQLite schema initialization, PBKDF2 auth & 14 sample listings
├── data/
│   └── realestate.db          # SQLite database (auto-created & seeded on first startup)
├── public/
│   ├── index.html             # Single-page responsive app (Customer Portal + Broker Panel)
│   ├── css/
│   │   └── styles.css         # Modern responsive stylesheet (works 100% offline)
│   ├── js/
│   │   ├── api.js             # Fetch wrapper & auth token storage
│   │   ├── utils.js           # INR currency formatting & Best Value scoring algorithm
│   │   ├── customer.js        # Search/budget filters, Best Value badge, compare & details modals
│   │   ├── broker.js          # Broker registration/login, dashboard & add/edit/delete CRUD
│   │   └── app.js             # Navigation, toast notifications & bootstrapping
│   ├── images/                # Local SVG property illustrations (Flat, House, Plot, Commercial)
│   └── uploads/               # Uploaded broker property images (created on upload)
├── tests/
│   └── test_api.py            # Automated backend REST API test suite
└── README.md
```

---

## 2. Core Features Implemented

### A. Customer Portal
- **Smart Search & Budget Filter:** Filter by **District** (`Pune`, `Nagpur`, `Nashik`, `Thane`), **Property Type** (`Flat`, `Plot`, `House`, `Commercial`), **Maximum Budget (INR)** (with quick chips such as `₹9L`, `₹10L`, `₹12L`, `₹15L`, `₹25L`), and keyword search.
- **"Best Value" Smart Recommendation Badge:** Dynamically scores all properties within the user's current search/budget using:
  - **45%** Lowest Price per Sq. Ft. efficiency
  - **35%** Maximum Amenities coverage (out of 8 amenities)
  - **20%** Larger Area (Sq. Ft.)
  Highlights the #1 winner with a **★ BEST VALUE** card badge and a top recommendation banner.
- **Side-by-Side Comparison (2–4 Properties):** Select 2 to 4 properties into the sticky bottom tray and open a clean comparison matrix comparing Price, Price/Sq. Ft., Area, Value Score, Location, all 8 Amenities, and Broker details — highlighting the best metric in green.
- **Property Details Modal:** Displays Value Score breakdown, full 8-amenity availability checklist, description, and Broker contact card (`tel:` call & copy phone).

### B. Broker / Property Dealer Panel
- **Authentication:** Broker Registration & Login with salted PBKDF2-SHA256 password hashing and bearer token sessions, plus **one-click demo logins** for presentation.
- **Add / Edit / Delete Property Form:** Includes Property Title, Type, District, Exact Locality, Exact Price (INR) with live Lakhs preview, Area (Sq. Ft.) with live `₹/sq.ft.` preview, Configuration (`1 BHK`, `2 BHK`, `3 BHK`, etc.), all 8 Amenity checkboxes (`Parking`, `Lift`, `24/7 Water`, `Security`, `Park`, `Gym`, `Power Backup`, `Near Metro/Highway`), Image URL or direct device image upload, and Broker contact details.
- **Broker Dashboard:** Shows listing statistics and lets brokers edit or delete their own listings with immediate reflection on the Customer Portal.

---

## 3. Pre-Loaded Demo Data
On first startup, `db.py` automatically seeds **14 realistic listings** across **4 districts** (`Pune`, `Nagpur`, `Nashik`, `Thane`), including multiple flats in the **₹8.20 Lakhs – ₹11.90 Lakhs** range across 3 demo brokers:

| Broker Name | Agency | Email | Password |
| :--- | :--- | :--- | :--- |
| Rajesh Kulkarni | Sahyadri Realty Group | `rajesh@sahyadrirealty.in` | `broker123` |
| Priya Deshmukh | Vidarbha Prime Homes | `priya@vidarbhahomes.in` | `broker123` |
| Amit Verma | MetroEdge Properties | `amit@metroedge.in` | `broker123` |

---

## 4. How to Run & Test Locally

> **Zero external dependencies required!** Runs directly on Python 3 (built-in `http.server` + `sqlite3`).

### Step 1: Run Automated Tests
```powershell
python -m unittest discover -s tests -v
```

### Step 2: Start the Application Server
```powershell
python server.py
```

### Step 3: Open in Browser
Visit:
```text
http://127.0.0.1:8000
```
