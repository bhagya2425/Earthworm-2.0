from fastapi.testclient import TestClient

from app.db.models import FieldParcelModel, SatelliteObservationModel
from app.main import app
from app.services.advisory_engine import generate_irrigation_advisory
from app.services.weather_service import WeatherSnapshot


def _sample_field(crop: str = "Paddy", stage: str = "Flowering / Panicle Initiation") -> FieldParcelModel:
    return FieldParcelModel(
        id="test-field",
        estate_name="Test Farm",
        sector_name="Main Field",
        area_hectares=4.0,
        crop_type=crop,
        crop_variety=crop,
        latitude=12.52,
        longitude=76.89,
        coordinates_label="12.5200° N, 76.8900° E",
        sowing_date="2026-08-01",
        growth_stage=stage,
        basic_details="",
        polygon_points=[],
        nodes_count=4,
    )


def _sample_weather(rain_mm: float = 0.0) -> WeatherSnapshot:
    return WeatherSnapshot(
        temperature_c=29,
        condition="Partly Cloudy" if rain_mm == 0 else "Rain Showers",
        humidity=68,
        mobile_humidity=68,
        expected_rainfall_mm=f"{rain_mm:.1f} mm (Next 24h)",
        rainfall_numeric_mm=rain_mm,
        wind_speed="10 km/h",
        forecast=[],
        is_demo_data=False,
        weather_source="OPEN_METEO_LIVE",
    )


def test_irrigation_advisory_alerts_for_low_ndmi_and_declining_ndvi():
    field = _sample_field()
    prev_obs = SatelliteObservationModel(
        id=1,
        field_id="test-field",
        pass_date="Oct 19, 2023 (Demo)",
        cloud_cover=1.5,
        b03_green=0.09,
        b04_red=0.08,
        b08_nir=0.49,
        b11_swir=0.14,
        ndvi_value=0.72,
        ndvi_status="Vigorous",
        ndvi_percent=72,
        ndvi_trend=[68, 70, 72],
        ndmi_value=0.55,
        ndmi_status="Adequate",
        ndmi_percent=55,
        ndmi_trend=[52, 54, 55],
        cir_status="Active Biomass",
        cir_percent=74,
        is_demo_data=True,
        data_source="DEMONSTRATION_FALLBACK",
        data_label="DEMONSTRATION DATA",
    )
    obs = SatelliteObservationModel(
        id=2,
        field_id="test-field",
        pass_date="Oct 24, 2023 (Demo)",
        cloud_cover=2.0,
        b03_green=0.09,
        b04_red=0.14,
        b08_nir=0.36,
        b11_swir=0.22,
        ndvi_value=0.44,
        ndvi_status="Moderate",
        ndvi_percent=44,
        ndvi_trend=[68, 65, 62, 58, 56, 44],
        ndmi_value=0.24,
        ndmi_status="Low Canopy Moisture",
        ndmi_percent=24,
        ndmi_trend=[52, 48, 45, 38, 30, 24],
        cir_status="Moderate Canopy",
        cir_percent=50,
        is_demo_data=True,
        data_source="DEMONSTRATION_FALLBACK",
        data_label="DEMONSTRATION DATA",
    )
    res = generate_irrigation_advisory(field, obs, _sample_weather(0.0), previous_observation=prev_obs)
    assert res.status == "Action Suggested"
    assert res.is_demo_data is True
    assert res.analyzed_at
    assert "not a direct ground soil moisture probe" in res.limitations.lower()
    assert any("ndmi" in a.message.lower() for a in res.alerts)
    assert any("vegetation indicators declining" in a.message.lower() for a in res.alerts)


def test_irrigation_advisory_holds_for_forecast_rainfall():
    field = _sample_field()
    obs = SatelliteObservationModel(
        id=3,
        field_id="test-field",
        pass_date="Oct 24, 2023",
        cloud_cover=4.0,
        b03_green=0.08,
        b04_red=0.07,
        b08_nir=0.52,
        b11_swir=0.14,
        ndvi_value=0.76,
        ndvi_status="Vigorous",
        ndvi_percent=76,
        ndvi_trend=[70, 72, 74, 75, 76, 76],
        ndmi_value=0.58,
        ndmi_status="Adequate",
        ndmi_percent=58,
        ndmi_trend=[55, 56, 56, 57, 58, 58],
        cir_status="Vigorous",
        cir_percent=82,
        is_demo_data=False,
        data_source="COPERNICUS_SENTINEL_2_LIVE",
        data_label="LIVE SENTINEL-2",
    )
    res = generate_irrigation_advisory(field, obs, _sample_weather(16.0))
    assert res.status == "Action Suggested"
    assert res.is_demo_data is False
    assert "hold irrigation" in res.title.lower()
    assert any("rainfall" in a.message.lower() for a in res.alerts)


def test_irrigation_api_returns_structured_fields():
    with TestClient(app) as client:
        resp = client.get("/api/v1/fields/mandya-a4/irrigation/advisory")
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] in ("Good", "Attention", "Action Suggested")
        assert body["analysisState"] == "completed"
        assert isinstance(body["alerts"], list)
        assert body["analyzedAt"]
        assert body["limitations"]


def test_fertilizer_analyze_crop_specific_ranges_and_missing_values():
    with TestClient(app) as client:
        # All missing -> unavailable (never invents soil values)
        empty = client.post(
            "/api/v1/soil-reports/analyze",
            json={"cropType": "Paddy", "sourceMethod": "ocr"},
        )
        assert empty.status_code == 200
        assert empty.json()["analysisState"] == "unavailable"

        # Partial Sugarcane soil report with low Nitrogen and missing Phosphorus
        resp = client.post(
            "/api/v1/soil-reports/analyze",
            json={
                "cropType": "Sugarcane",
                "sourceMethod": "manual",
                "nitrogenKgHa": 210.0,
                "phosphorusKgHa": None,
                "potassiumKgHa": 240.0,
                "soilPh": 6.8,
            },
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["analysisState"] == "completed"
        assert body["status"] == "Action Suggested"
        assert body["cropReferenceUsed"] == "Sugarcane"
        assert "Phosphorus (P)" in body["missingFields"]
        assert any("missing" in a["message"].lower() for a in body["alerts"])
        assert body["analyzedAt"]


def test_crop_protection_detects_unclear_image_and_clear_symptoms():
    with TestClient(app) as client:
        # Too dark & blurry -> unavailable, requests clearer photo
        unclear = client.post(
            "/api/v1/crop-protection/analyze",
            json={
                "cropType": "Paddy",
                "greenPercent": 5,
                "yellowPercent": 2,
                "brownDarkPercent": 2,
                "palePercent": 0,
                "brightness": 22,
                "sharpnessScore": 2.5,
                "width": 800,
                "height": 600,
            },
        )
        assert unclear.status_code == 200
        u_body = unclear.json()
        assert u_body["analysisState"] == "unavailable"
        assert u_body["imageClarity"] == "unclear"
        assert "clearer" in u_body["title"].lower()

        # Clear photo with prominent brown spots and yellowing -> Action Suggested + non-AI disclaimer
        clear = client.post(
            "/api/v1/crop-protection/analyze",
            json={
                "cropType": "Cotton",
                "greenPercent": 42,
                "yellowPercent": 25,
                "brownDarkPercent": 26,
                "palePercent": 4,
                "brightness": 135,
                "sharpnessScore": 18.0,
                "width": 1200,
                "height": 900,
            },
        )
        assert clear.status_code == 200
        c_body = clear.json()
        assert c_body["analysisState"] == "completed"
        assert c_body["status"] == "Action Suggested"
        assert c_body["imageClarity"] == "clear"
        assert "not a confirmed disease diagnosis" in c_body["limitations"].lower()
        assert len(c_body["ipmSteps"]) >= 3


def test_residue_advisory_and_connection_accept_alerts():
    with TestClient(app) as client:
        # Farmer A posts listing
        listing_resp = client.post(
            "/api/v1/residue/listings",
            json={
                "farmerName": "Mahesh",
                "mobileNumber": "9811122233",
                "village": "Maddur",
                "district": "Mandya",
                "cropType": "Paddy",
                "quantityTonnes": 6.0,
                "preferredReuse": "Mulching",
            },
        )
        assert listing_resp.status_code == 201
        listing_id = listing_resp.json()["id"]

        # Farmer B sends real connection request
        conn_resp = client.post(
            f"/api/v1/residue/listings/{listing_id}/connect",
            json={
                "requesterName": "Kiran",
                "requesterMobile": "9844455566",
                "requesterVillage": "Mandya",
                "intendedUse": "Composting / Vermicompost",
            },
        )
        assert conn_resp.status_code == 201
        conn_id = conn_resp.json()["id"]
        assert conn_resp.json()["status"] == "PENDING"

        # Farmer A checks advisory -> sees Action Suggested alert for pending incoming request
        adv_pending = client.post(
            "/api/v1/residue/advisory",
            json={
                "cropType": "Paddy",
                "quantityTonnes": 6.0,
                "district": "Mandya",
                "farmerMobile": "9811122233",
            },
        )
        assert adv_pending.status_code == 200
        assert adv_pending.json()["status"] == "Action Suggested"
        assert any("pending connection request" in a["message"].lower() for a in adv_pending.json()["alerts"])

        # Farmer A accepts connection request
        accept_resp = client.patch(
            f"/api/v1/residue/connections/{conn_id}",
            json={"status": "ACCEPTED"},
        )
        assert accept_resp.status_code == 200
        assert accept_resp.json()["status"] == "ACCEPTED"

        # Farmer B checks advisory -> sees accepted connection alert
        adv_accepted = client.post(
            "/api/v1/residue/advisory",
            json={
                "cropType": "Paddy",
                "quantityTonnes": 2.0,
                "district": "Mandya",
                "farmerMobile": "9844455566",
            },
        )
        assert adv_accepted.status_code == 200
        assert any("accepted" in a["message"].lower() for a in adv_accepted.json()["alerts"])
