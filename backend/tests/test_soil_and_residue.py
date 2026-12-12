from fastapi.testclient import TestClient

from app.main import app


def test_soil_ocr_parser_extracts_only_available_values():
    with TestClient(app) as client:
        # Card with Nitrogen and pH only — Phosphorus and Potassium are missing
        resp = client.post(
            "/api/v1/soil-reports/parse-text",
            json={"text": "Soil Health Card\nAvailable Nitrogen (N): 265 kg/ha\nSoil pH: 6.7"},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["nitrogenKgHa"] == 265.0
        assert body["soilPh"] == 6.7
        assert body["phosphorusKgHa"] is None
        assert body["potassiumKgHa"] is None
        assert "Nitrogen (N)" in body["detectedFields"]
        assert "Phosphorus (P)" in body["missingFields"]
        assert "Potassium (K)" in body["missingFields"]


def test_soil_report_save_and_retrieve_latest():
    with TestClient(app) as client:
        # Reject report with zero real measurements
        empty_resp = client.post(
            "/api/v1/soil-reports",
            json={
                "fieldId": "mandya-a4",
                "farmerName": "Ramesh Gowda",
                "cropType": "Paddy",
                "sourceMethod": "manual",
            },
        )
        assert empty_resp.status_code == 400

        # Save real partial soil report (only N and pH provided)
        create_resp = client.post(
            "/api/v1/soil-reports",
            json={
                "fieldId": "mandya-a4",
                "farmerName": "Ramesh Gowda",
                "cropType": "Paddy",
                "sourceMethod": "manual",
                "nitrogenKgHa": 240.0,
                "phosphorusKgHa": None,
                "potassiumKgHa": 195.0,
                "soilPh": 6.8,
            },
        )
        assert create_resp.status_code == 201
        created = create_resp.json()
        assert created["nitrogenKgHa"] == 240.0
        assert created["phosphorusKgHa"] is None
        assert created["potassiumKgHa"] == 195.0
        assert created["soilPh"] == 6.8

        latest_resp = client.get("/api/v1/soil-reports/latest?field_id=mandya-a4")
        assert latest_resp.status_code == 200
        latest = latest_resp.json()
        assert latest["id"] == created["id"]
        assert latest["phosphorusKgHa"] is None


def test_residue_listing_share_and_farmer_connection():
    with TestClient(app) as client:
        create_resp = client.post(
            "/api/v1/residue/listings",
            json={
                "farmerName": "Ramesh Gowda",
                "mobileNumber": "9845012345",
                "village": "Srirangapatna",
                "district": "Mandya",
                "cropType": "Paddy",
                "quantityTonnes": 5.5,
                "preferredReuse": "Mulching",
                "notes": "Dry straw ready after harvest",
            },
        )
        assert create_resp.status_code == 201
        listing = create_resp.json()
        assert listing["cropType"] == "Paddy"
        assert listing["quantityTonnes"] == 5.5

        connect_resp = client.post(
            f"/api/v1/residue/listings/{listing['id']}/connect",
            json={
                "requesterName": "Suresh Kumar",
                "requesterMobile": "9900112233",
                "requesterVillage": "Pandavapura",
                "intendedUse": "Composting / Vermicompost",
                "message": "Can collect 3 tonnes this weekend",
            },
        )
        assert connect_resp.status_code == 201
        connection = connect_resp.json()
        assert connection["requesterName"] == "Suresh Kumar"

        list_resp = client.get("/api/v1/residue/listings?district=Mandya")
        assert list_resp.status_code == 200
        rows = list_resp.json()
        matched = [r for r in rows if r["id"] == listing["id"]]
        assert len(matched) == 1
        assert len(matched[0]["connections"]) == 1
