def test_farmer_registration_and_update(client):
    get_initial = client.get("/api/v1/farmer")
    assert get_initial.status_code == 200

    put_resp = client.put(
        "/api/v1/farmer",
        json={
            "name": "Ramesh Gowda",
            "mobileNumber": "+91 98450 12345",
            "preferredLanguage": "kn",
            "village": "Srirangapatna",
            "district": "Mandya",
        },
    )
    assert put_resp.status_code == 200
    body = put_resp.json()
    assert body["name"] == "Ramesh Gowda"
    assert body["village"] == "Srirangapatna"
    assert body["district"] == "Mandya"
    assert body["preferredLanguage"] == "kn"
    assert body["registered"] is True

    get_after = client.get("/api/v1/farmer")
    assert get_after.status_code == 200
    assert get_after.json()["name"] == "Ramesh Gowda"


def test_real_geographic_polygon_registration_and_update(client):
    create_resp = client.post(
        "/api/v1/fields",
        json={
            "id": "geo-paddy-1",
            "estateName": "North Canal Farm",
            "sectorName": "Plot 1",
            "areaHectares": 2.4,
            "cropType": "Paddy",
            "sowingDate": "2026-08-15",
            "coordinates": "12.4200° N, 76.6900° E",
            "basicDetails": "Red loam soil with borewell + canal access",
            "polygonPoints": [
                {"lat": 12.4210, "lng": 76.6890},
                {"lat": 12.4210, "lng": 76.6910},
                {"lat": 12.4190, "lng": 76.6910},
                {"lat": 12.4190, "lng": 76.6890},
            ],
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert created["id"] == "geo-paddy-1"
    assert created["basicDetails"] == "Red loam soil with borewell + canal access"
    assert created["nodesCount"] == 4
    assert created["polygonPoints"][0]["lat"] == 12.421
    assert abs(created["latitude"] - 12.42) < 0.001
    assert abs(created["longitude"] - 76.69) < 0.001

    update_resp = client.put(
        "/api/v1/fields/geo-paddy-1",
        json={
            "basicDetails": "Updated drip irrigation note",
            "polygonPoints": [
                {"lat": 12.4220, "lng": 76.6890},
                {"lat": 12.4220, "lng": 76.6920},
                {"lat": 12.4190, "lng": 76.6920},
                {"lat": 12.4190, "lng": 76.6890},
            ],
        },
    )
    assert update_resp.status_code == 200
    updated = update_resp.json()
    assert updated["basicDetails"] == "Updated drip irrigation note"
    assert updated["polygonPoints"][1]["lng"] == 76.692


def test_geocode_endpoint_handles_fallback(client, monkeypatch):
    def fake_get(*args, **kwargs):
        raise RuntimeError("offline")

    monkeypatch.setattr("app.api.v1.geocode.httpx.get", fake_get)
    resp = client.get("/api/v1/geocode?q=Mandya")
    assert resp.status_code == 200
    results = resp.json()
    assert len(results) >= 1
    assert "Mandya" in results[0]["displayName"]


def test_clean_farmer_onboarding_multi_farm_and_no_demo_farms(monkeypatch):
    """
    With SEED_DEMO_DATA=false on a clean database:
    - GET /api/v1/farmer is null and GET /api/v1/fields is [] (no Mandya/Cauvery demo farms).
    - A new farmer registers, adds multiple farms with crop variety & polygon, edits a farm,
      and the dashboard API returns ONLY that farmer's farms with demo satellite clearly labelled.
    """
    from fastapi.testclient import TestClient
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool

    from app.core.config import get_settings
    from app.db.database import Base, get_db
    from app.main import app
    from app.services import weather_service

    monkeypatch.setenv("SEED_DEMO_DATA", "false")
    get_settings.cache_clear()

    fresh_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        future=True,
    )
    Base.metadata.create_all(bind=fresh_engine)
    FreshSession = sessionmaker(
        autocommit=False, autoflush=False, bind=fresh_engine, future=True
    )

    def override_get_db():
        db = FreshSession()
        try:
            yield db
        finally:
            db.close()

    sample_weather = weather_service.parse_open_meteo_payload(
        {
            "current": {
                "temperature_2m": 29.0,
                "relative_humidity_2m": 62,
                "wind_speed_10m": 9.5,
                "wind_direction_10m": 180,
                "weather_code": 1,
            },
            "daily": {
                "time": ["2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15"],
                "weather_code": [1, 0, 2, 0],
                "temperature_2m_max": [29.0, 30.0, 28.5, 29.5],
                "precipitation_sum": [0.0, 0.0, 1.5, 0.0],
            },
        }
    )
    monkeypatch.setattr(
        "app.api.v1.fields.fetch_open_meteo_weather",
        lambda lat, lon, bypass_cache=False: sample_weather,
    )
    app.dependency_overrides[get_db] = override_get_db

    try:
        with TestClient(app) as clean_client:
            # 1. Empty initial state — no preloaded demo farmer or demo farms
            assert clean_client.get("/api/v1/farmer").json() is None
            assert clean_client.get("/api/v1/fields").json() == []

            # 2. First-time farmer registration
            reg_resp = clean_client.put(
                "/api/v1/farmer",
                json={
                    "name": "Lakshmi Narayana",
                    "mobileNumber": "+91 99001 11223",
                    "preferredLanguage": "kn",
                    "village": "Malur",
                    "district": "Kolar",
                },
            )
            assert reg_resp.status_code == 200
            assert reg_resp.json()["name"] == "Lakshmi Narayana"

            # 3. Add first farm (with crop type & crop variety)
            farm1 = clean_client.post(
                "/api/v1/fields",
                json={
                    "id": "farmer-kolar-1",
                    "estateName": "Malur Paddy Plot",
                    "sectorName": "Main Field",
                    "areaHectares": 1.85,
                    "cropType": "Paddy",
                    "cropVariety": "BPT-5204 Sona Masoori",
                    "coordinates": "13.0055° N, 77.9380° E",
                    "latitude": 13.0055,
                    "longitude": 77.9380,
                    "sowingDate": "2026-07-20",
                    "growthStage": "Vegetative Growth",
                    "basicDetails": "Borewell irrigated red loam",
                    "polygonPoints": [
                        {"lat": 13.006, "lng": 77.937},
                        {"lat": 13.006, "lng": 77.939},
                        {"lat": 13.005, "lng": 77.939},
                        {"lat": 13.005, "lng": 77.937},
                    ],
                },
            )
            assert farm1.status_code == 201
            f1 = farm1.json()
            assert f1["cropVariety"] == "BPT-5204 Sona Masoori"
            assert f1["satelliteIsDemoData"] is True
            assert f1["satelliteDataLabel"] == "DEMONSTRATION DATA"

            # 4. Add second farm for the same farmer
            farm2 = clean_client.post(
                "/api/v1/fields",
                json={
                    "id": "farmer-kolar-2",
                    "estateName": "Malur Ragi Plot",
                    "sectorName": "Main Field",
                    "areaHectares": 1.2,
                    "cropType": "Ragi (Finger Millet)",
                    "cropVariety": "GPU-28",
                    "coordinates": "13.0100° N, 77.9420° E",
                    "sowingDate": "2026-08-05",
                    "growthStage": "Seedling / Germination",
                    "polygonPoints": [
                        {"lat": 13.011, "lng": 77.941},
                        {"lat": 13.011, "lng": 77.943},
                        {"lat": 13.009, "lng": 77.942},
                    ],
                },
            )
            assert farm2.status_code == 201

            # 5. Edit Farm #1 details
            edit1 = clean_client.put(
                "/api/v1/fields/farmer-kolar-1",
                json={
                    "cropVariety": "RNR-15048",
                    "growthStage": "Flowering / Panicle Initiation",
                    "areaHectares": 2.0,
                },
            )
            assert edit1.status_code == 200
            assert edit1.json()["cropVariety"] == "RNR-15048"
            assert edit1.json()["areaHectares"] == 2.0

            # 6. Dashboard fields list contains ONLY this farmer's farms (zero demo farms)
            listed = clean_client.get("/api/v1/fields").json()
            listed_ids = [f["id"] for f in listed]
            assert listed_ids == ["farmer-kolar-1", "farmer-kolar-2"]
            assert "mandya-a4" not in listed_ids
            assert "cauvery-b" not in listed_ids
            assert all(
                f["estateName"] not in ("Mandya Agro-Estate", "Cauvery Valley Farms")
                for f in listed
            )
    finally:
        app.dependency_overrides.pop(get_db, None)
        monkeypatch.setenv("SEED_DEMO_DATA", "true")
        get_settings.cache_clear()
