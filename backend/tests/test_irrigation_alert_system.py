from fastapi.testclient import TestClient

from app.db.database import SessionLocal
from app.db.models import FieldParcelModel, NotificationModel, SatelliteObservationModel
from app.main import app
from app.services.advisory_engine import generate_irrigation_advisory
from app.services.weather_service import WeatherSnapshot


def _make_field(
    field_id: str = "farm-alert-test",
    crop: str = "Paddy",
    stage: str = "Vegetative Growth",
) -> FieldParcelModel:
    return FieldParcelModel(
        id=field_id,
        estate_name="Green Valley Farm",
        sector_name="Main Plot",
        area_hectares=5.0,
        crop_type=crop,
        crop_variety=crop,
        latitude=12.5244,
        longitude=76.8950,
        coordinates_label="12.5244° N, 76.8950° E",
        sowing_date="2026-08-05",
        growth_stage=stage,
        basic_details="Alluvial loam",
        polygon_points=[],
        nodes_count=4,
    )


def _make_obs(
    obs_id: int,
    pass_date: str,
    ndvi: float,
    ndmi: float,
    cir_pct: int,
    is_demo: bool = False,
    cloud: float = 2.0,
) -> SatelliteObservationModel:
    return SatelliteObservationModel(
        id=obs_id,
        field_id="farm-alert-test",
        pass_date=pass_date,
        cloud_cover=cloud,
        b03_green=0.09,
        b04_red=0.08,
        b08_nir=0.50,
        b11_swir=0.14,
        ndvi_value=ndvi,
        ndvi_status="Vigorous" if ndvi >= 0.72 else "Healthy" if ndvi >= 0.55 else "Moderate",
        ndvi_percent=int(round(ndvi * 100)),
        ndvi_trend=[],
        ndmi_value=ndmi,
        ndmi_status="Adequate" if ndmi >= 0.55 else "Moderate" if ndmi >= 0.30 else "Low Canopy Moisture",
        ndmi_percent=int(round(max(ndmi, 0.0) * 100)),
        ndmi_trend=[],
        cir_status="Vigorous" if cir_pct >= 80 else "Active Biomass" if cir_pct >= 65 else "Moderate Canopy",
        cir_percent=cir_pct,
        is_demo_data=is_demo,
        data_source="DEMONSTRATION_FALLBACK" if is_demo else "COPERNICUS_SENTINEL_2_LIVE",
        data_label="DEMONSTRATION DATA" if is_demo else "LIVE SENTINEL-2",
    )


def _make_weather(rain_mm: float = 0.0, is_demo: bool = False) -> WeatherSnapshot:
    return WeatherSnapshot(
        temperature_c=28,
        condition="Rain Showers" if rain_mm >= 5.0 else "Partly Cloudy",
        humidity=66,
        mobile_humidity=66,
        expected_rainfall_mm=f"{rain_mm:.1f} mm (Next 24h)",
        rainfall_numeric_mm=rain_mm,
        wind_speed="10 km/h SSE",
        forecast=[],
        is_demo_data=is_demo,
        weather_source="DEMONSTRATION_FALLBACK" if is_demo else "OPEN_METEO_LIVE",
    )


def test_ndvi_increasing_trend_yields_good_status():
    field = _make_field()
    prev = _make_obs(1, "Oct 10, 2026", ndvi=0.62, ndmi=0.54, cir_pct=68)
    latest = _make_obs(2, "Oct 15, 2026", ndvi=0.74, ndmi=0.58, cir_pct=78)
    res = generate_irrigation_advisory(field, latest, _make_weather(0.0), prev)

    assert res.status == "Good"
    assert res.comparison is not None
    assert res.comparison.comparison_available is True
    assert res.comparison.ndvi_direction == "increasing"
    assert res.comparison.ndvi_delta == 0.12
    assert res.is_demo_data is False


def test_ndvi_decreasing_alone_gives_attention_not_red_alarm():
    """Never show red 'Action Suggested' solely because NDVI changed while NDMI is adequate."""
    field = _make_field()
    prev = _make_obs(1, "Oct 10, 2026", ndvi=0.75, ndmi=0.58, cir_pct=78)
    latest = _make_obs(2, "Oct 15, 2026", ndvi=0.64, ndmi=0.57, cir_pct=76)
    res = generate_irrigation_advisory(field, latest, _make_weather(0.0), prev)

    assert res.status == "Attention"
    assert res.comparison is not None
    assert res.comparison.ndvi_direction == "decreasing"
    assert "do not irrigate based on satellite index changes alone" in res.recommendation.lower()


def test_ndmi_and_ndvi_declining_with_dry_forecast_gives_action_suggested():
    field = _make_field(stage="Flowering / Panicle Initiation")
    prev = _make_obs(1, "Oct 10, 2026", ndvi=0.74, ndmi=0.56, cir_pct=78)
    latest = _make_obs(2, "Oct 15, 2026", ndvi=0.58, ndmi=0.38, cir_pct=66)
    res = generate_irrigation_advisory(field, latest, _make_weather(0.0), prev)

    assert res.status == "Action Suggested"
    assert res.comparison is not None
    assert res.comparison.ndvi_direction == "decreasing"
    assert res.comparison.ndmi_direction == "decreasing"
    assert "not a direct ground soil moisture probe" in res.limitations.lower()
    assert res.why_generated
    assert len(res.data_considered) >= 4


def test_moderate_rainfall_forecast_gives_attention_reassess_after_rain():
    field = _make_field()
    prev = _make_obs(1, "Oct 10, 2026", ndvi=0.72, ndmi=0.54, cir_pct=76)
    latest = _make_obs(2, "Oct 15, 2026", ndvi=0.71, ndmi=0.52, cir_pct=75)
    res = generate_irrigation_advisory(field, latest, _make_weather(8.5), prev)

    assert res.status == "Attention"
    assert "rainfall" in res.title.lower()
    assert any("reassess irrigation after the expected rainfall" in a.message.lower() for a in res.alerts)


def test_missing_previous_satellite_history_does_not_fabricate_trend():
    field = _make_field()
    latest = _make_obs(1, "Oct 15, 2026", ndvi=0.76, ndmi=0.60, cir_pct=80, is_demo=True)
    res = generate_irrigation_advisory(field, latest, _make_weather(0.0), previous_observation=None)

    assert res.comparison is not None
    assert res.comparison.comparison_available is False
    assert res.comparison.previous is None
    assert res.previous_observation_date is None
    assert "previous satellite observation unavailable" in res.comparison.summary.lower()
    assert "demonstration data" in res.limitations.lower()


def test_missing_satellite_and_missing_weather_handled_honestly():
    field = _make_field()
    # Satellite missing, weather available
    res_no_sat = generate_irrigation_advisory(field, None, _make_weather(0.0), None)
    assert res_no_sat.status == "Attention"
    assert "satellite data unavailable" in res_no_sat.title.lower()

    # Both satellite and weather missing
    res_none = generate_irrigation_advisory(field, None, None, None)
    assert res_none.analysis_state == "unavailable"
    assert res_none.status == "Attention"

    # Latest satellite available, weather missing
    latest = _make_obs(1, "Oct 15, 2026", ndvi=0.74, ndmi=0.58, cir_pct=78)
    res_no_weather = generate_irrigation_advisory(field, latest, None, None)
    assert res_no_weather.status == "Attention"
    assert any("weather forecast unavailable" in a.message.lower() for a in res_no_weather.alerts)


def test_refresh_endpoint_persistence_duplicate_prevention_and_notifications():
    with TestClient(app) as client:
        # First refresh creates a persisted advisory + unread irrigation notification
        r1 = client.post(
            "/api/v1/fields/mandya-a4/irrigation/refresh",
            json={"smsConsent": True},
        )
        assert r1.status_code == 200
        b1 = r1.json()
        assert b1["advisory"]["fieldId"] == "mandya-a4"
        assert b1["advisory"]["status"] in ("Good", "Attention", "Action Suggested")
        assert b1["advisory"]["whyGenerated"]
        assert b1["advisory"]["recommendation"]
        assert b1["advisory"]["dataConsidered"]
        # SMS is not configured in test env -> must NEVER claim delivered
        assert b1["smsStatus"] == "NOT_CONFIGURED"

        # Second refresh under unchanged conditions must prevent duplicate alert
        r2 = client.post(
            "/api/v1/fields/mandya-a4/irrigation/refresh",
            json={"smsConsent": False},
        )
        assert r2.status_code == 200
        b2 = r2.json()
        assert b2["duplicatePrevented"] is True
        assert b2["alertCreated"] is False
        assert b2["advisory"]["id"] == b1["advisory"]["id"]

        # Changing crop stage triggers a NEW alert while preserving prior history
        upd = client.put(
            "/api/v1/fields/mandya-a4",
            json={"growthStage": "Seedling / Germination"},
        )
        assert upd.status_code == 200

        r3 = client.post(
            "/api/v1/fields/mandya-a4/irrigation/refresh",
            json={"smsConsent": False},
        )
        assert r3.status_code == 200
        b3 = r3.json()
        assert b3["alertCreated"] is True
        assert b3["duplicatePrevented"] is False
        assert b3["advisory"]["id"] != b1["advisory"]["id"]

        # Verify history preserved both alerts
        hist = client.get("/api/v1/fields/mandya-a4/irrigation/history")
        assert hist.status_code == 200
        assert len(hist.json()) >= 2

        # Verify unread notification retrieval and mark-as-read
        notifs = client.get(
            "/api/v1/notifications?field_id=mandya-a4&category=irrigation&unread_only=true"
        )
        assert notifs.status_code == 200
        unread_list = notifs.json()
        assert len(unread_list) >= 1
        target_id = unread_list[0]["id"]

        read_resp = client.post(f"/api/v1/notifications/{target_id}/read")
        assert read_resp.status_code == 200
        assert read_resp.json()["read"] is True


def test_sequential_advisory_then_notifications_and_field_update_refresh(client):
    """
    Covers:
    1. Fetching notifications after GET /irrigation/advisory immediately returns the saved alert.
    2. Updating a field and re-fetching advisory + notifications adds the new alert while keeping prior history.
    3. On duplicate-prevented advisories, a missing notification is backfilled once without duplicating advisories or notifications.
    """
    field_id = "notif-sync-field-1"
    create_resp = client.post(
        "/api/v1/fields",
        json={
            "id": field_id,
            "estateName": "Sync Verification Plot",
            "sectorName": "Plot 1",
            "areaHectares": 4.2,
            "cropType": "Paddy",
            "sowingDate": "2026-08-01",
            "growthStage": "Vegetative Growth",
            "coordinates": "12.5244° N, 76.8950° E",
        },
    )
    assert create_resp.status_code == 201

    # Case 1: Advisory first, then notifications -> alert is immediately present (no race condition)
    adv1_resp = client.get(f"/api/v1/fields/{field_id}/irrigation/advisory")
    assert adv1_resp.status_code == 200
    adv1 = adv1_resp.json()

    notifs1_resp = client.get(
        f"/api/v1/notifications?field_id={field_id}&category=irrigation"
    )
    assert notifs1_resp.status_code == 200
    notifs1 = notifs1_resp.json()
    assert len(notifs1) == 1
    assert notifs1[0]["advisoryId"] == adv1["id"]

    # Repeating GET /advisory with unchanged conditions must NOT create duplicate notifications
    adv1_repeat = client.get(f"/api/v1/fields/{field_id}/irrigation/advisory")
    assert adv1_repeat.status_code == 200
    assert adv1_repeat.json()["id"] == adv1["id"]
    notifs1_again = client.get(
        f"/api/v1/notifications?field_id={field_id}&category=irrigation"
    ).json()
    assert len(notifs1_again) == 1

    # Case 2: Updating field growth stage + fetching advisory + fetching notifications adds new alert & preserves old
    upd_resp = client.put(
        f"/api/v1/fields/{field_id}",
        json={"growthStage": "Flowering / Panicle Initiation"},
    )
    assert upd_resp.status_code == 200

    adv2_resp = client.get(f"/api/v1/fields/{field_id}/irrigation/advisory")
    assert adv2_resp.status_code == 200
    adv2 = adv2_resp.json()
    assert adv2["id"] != adv1["id"]

    notifs2 = client.get(
        f"/api/v1/notifications?field_id={field_id}&category=irrigation"
    ).json()
    assert len(notifs2) == 2
    assert any(n["advisoryId"] == adv2["id"] for n in notifs2)
    assert any(n["advisoryId"] == adv1["id"] for n in notifs2)

    # Case 3: Duplicate-prevented advisory with missing notification backfills once without duplicates
    db = SessionLocal()
    try:
        db.query(NotificationModel).filter(
            NotificationModel.field_id == field_id,
            NotificationModel.advisory_id == adv2["id"],
        ).delete()
        db.commit()
    finally:
        db.close()

    before_backfill = client.get(
        f"/api/v1/notifications?field_id={field_id}&category=irrigation"
    ).json()
    assert len(before_backfill) == 1

    ref1 = client.post(
        f"/api/v1/fields/{field_id}/irrigation/refresh",
        json={"smsConsent": False},
    )
    assert ref1.status_code == 200
    ref1_body = ref1.json()
    assert ref1_body["duplicatePrevented"] is True
    assert ref1_body["alertCreated"] is False
    assert ref1_body["advisory"]["id"] == adv2["id"]

    after_backfill = client.get(
        f"/api/v1/notifications?field_id={field_id}&category=irrigation"
    ).json()
    assert len(after_backfill) == 2
    assert sum(1 for n in after_backfill if n["advisoryId"] == adv2["id"]) == 1

    # Calling refresh a second time must NOT duplicate the backfilled notification
    ref2 = client.post(
        f"/api/v1/fields/{field_id}/irrigation/refresh",
        json={"smsConsent": False},
    )
    assert ref2.status_code == 200
    assert ref2.json()["duplicatePrevented"] is True
    after_second_refresh = client.get(
        f"/api/v1/notifications?field_id={field_id}&category=irrigation"
    ).json()
    assert len(after_second_refresh) == 2
