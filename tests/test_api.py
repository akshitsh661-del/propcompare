"""
Automated API integration tests for PropCompare.
Run with: python -m unittest discover -s tests -v
"""

import base64
import json
import os
import tempfile
import threading
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from server import create_server


class PropCompareApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmpdir = tempfile.TemporaryDirectory()
        cls.db_path = os.path.join(cls.tmpdir.name, "test_realestate.db")
        cls.server = create_server(host="127.0.0.1", port=0, db_path=cls.db_path)
        cls.port = cls.server.server_address[1]
        cls.base_url = f"http://127.0.0.1:{cls.port}"
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.tmpdir.cleanup()

    def request_json(self, method, path, body=None, token=None):
        headers = {}
        data = None
        if body is not None:
            data = json.dumps(body).encode("utf-8")
            headers["Content-Type"] = "application/json"
        if token:
            headers["Authorization"] = f"Bearer {token}"
        req = Request(f"{self.base_url}{path}", data=data, headers=headers, method=method)
        try:
            with urlopen(req) as resp:
                return resp.status, json.loads(resp.read().decode("utf-8"))
        except HTTPError as err:
            return err.code, json.loads(err.read().decode("utf-8"))

    def test_seeded_properties_and_budget_filter(self):
        status, data = self.request_json("GET", "/api/properties")
        self.assertEqual(status, 200)
        self.assertEqual(data["count"], 14)

        # Filter Flats up to ₹10,00,000
        status, filtered = self.request_json(
            "GET", "/api/properties?property_type=Flat&max_budget=1000000"
        )
        self.assertEqual(status, 200)
        self.assertGreaterEqual(filtered["count"], 5)
        for prop in filtered["properties"]:
            self.assertEqual(prop["property_type"], "Flat")
            self.assertLessEqual(prop["price"], 1000000)

        # Filter by District = Pune
        status, pune = self.request_json("GET", "/api/properties?district=Pune")
        self.assertEqual(status, 200)
        self.assertEqual(pune["count"], 4)
        self.assertTrue(all(p["district"] == "Pune" for p in pune["properties"]))

    def test_broker_auth_and_crud_flow(self):
        # Register a new broker
        status, reg = self.request_json(
            "POST",
            "/api/auth/register",
            {
                "name": "Test Broker",
                "agency_name": "Apex Estates",
                "email": "apex@example.com",
                "phone": "+91 90000 11111",
                "password": "password123",
            },
        )
        self.assertEqual(status, 201)
        token = reg["token"]

        # Create a property
        status, created = self.request_json(
            "POST",
            "/api/properties",
            {
                "title": "Test Sunrise 1 BHK Flat",
                "property_type": "Flat",
                "district": "Pune",
                "locality": "Hinjewadi Phase 1",
                "price": 950000,
                "area_sqft": 600,
                "configuration": "1 BHK",
                "amenities": ["Parking", "Lift", "24/7 Water", "Security"],
                "description": "Near IT Park",
            },
            token=token,
        )
        self.assertEqual(status, 201)
        prop_id = created["property"]["id"]
        self.assertEqual(created["property"]["price_per_sqft"], 1583)

        # Update own property
        status, updated = self.request_json(
            "PUT",
            f"/api/properties/{prop_id}",
            {
                "title": "Test Sunrise 1 BHK Updated",
                "property_type": "Flat",
                "district": "Pune",
                "locality": "Hinjewadi Phase 1",
                "price": 900000,
                "area_sqft": 600,
                "configuration": "1 BHK",
                "amenities": ["Parking", "Lift", "24/7 Water", "Security", "Gym"],
            },
            token=token,
        )
        self.assertEqual(status, 200)
        self.assertEqual(updated["property"]["price"], 900000)
        self.assertEqual(updated["property"]["price_per_sqft"], 1500)

        # Another broker should be forbidden from editing prop_id
        status, demo_login = self.request_json(
            "POST",
            "/api/auth/login",
            {"email": "rajesh@sahyadrirealty.in", "password": "broker123"},
        )
        self.assertEqual(status, 200)
        other_token = demo_login["token"]

        status, forbidden = self.request_json(
            "DELETE", f"/api/properties/{prop_id}", token=other_token
        )
        self.assertEqual(status, 403)

        # Owner deletes property
        status, deleted = self.request_json(
            "DELETE", f"/api/properties/{prop_id}", token=token
        )
        self.assertEqual(status, 200)
        self.assertEqual(deleted["deleted_id"], prop_id)

    def test_image_upload(self):
        status, login = self.request_json(
            "POST",
            "/api/auth/login",
            {"email": "rajesh@sahyadrirealty.in", "password": "broker123"},
        )
        self.assertEqual(status, 200)
        token = login["token"]

        # Minimal valid 1x1 PNG pixel
        tiny_png = base64.b64decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
        )
        data_url = "data:image/png;base64," + base64.b64encode(tiny_png).decode("ascii")

        status, res = self.request_json(
            "POST", "/api/upload", {"data_url": data_url}, token=token
        )
        self.assertEqual(status, 201)
        self.assertTrue(res["image_url"].startswith("/uploads/"))

        # Clean up uploaded test file
        uploaded_file = os.path.join(
            os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
            "public",
            res["image_url"].lstrip("/").replace("/", os.sep),
        )
        if os.path.exists(uploaded_file):
            os.remove(uploaded_file)


if __name__ == "__main__":
    unittest.main()
