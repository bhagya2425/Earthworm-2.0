import httpx

from app.services import weather_service
from app.services.weather_service import (
    fetch_open_meteo_weather,
    parse_open_meteo_payload,
)


def test_parse_open_meteo_payload_maps_live_fields():
    raw = {
        "latitude": 13.0112,
        "longitude": 77.9425,
        "timezone": "Asia/Kolkata",
        "timezone_abbreviation": "IST",
        "current": {
            "time": "2026-12-12T07:30",
            "temperature_2m": 30.2,
            "relative_humidity_2m": 61,
            "wind_speed_10m": 14.3,
            "wind_direction_10m": 90,
            "weather_code": 0,
        },
        "daily": {
            "time": [
                "2026-12-11",
                "2026-12-12",
                "2026-12-13",
                "2026-12-14",
                "2026-12-15",
            ],
            "weather_code": [0, 1, 61, 3, 0],
            "temperature_2m_max": [30.2, 31.0, 27.8, 28.4, 30.9],
            "temperature_2m_min": [16.1, 17.4, 15.8, 16.5, 17.0],
            "precipitation_sum": [1.5, 0.0, 8.2, 0.4, 0.0],
        },
    }

    parsed = parse_open_meteo_payload(
        raw,
        latitude=13.0055,
        longitude=77.938,
        source_url="https://api.open-meteo.com/v1/forecast?latitude=13.0055&longitude=77.938",
    )
    assert parsed.is_demo_data is False
    assert parsed.weather_source == "OPEN_METEO_LIVE"
    assert parsed.temperature_c == 30.2
    assert parsed.humidity == 61
    assert parsed.wind_speed == "14.3 km/h E"
    assert parsed.expected_rainfall_mm == "1.5 mm (Next 24h)"
    assert parsed.condition == "Clear & Sunny"
    assert parsed.weather_code == 0
    assert parsed.observed_at == "2026-12-12T07:30"
    assert parsed.timezone_name == "Asia/Kolkata"
    assert parsed.timezone_abbreviation == "IST"
    # Queried farm coordinates stay distinct from Open-Meteo snapped grid cell
    assert parsed.latitude == 13.0055
    assert parsed.longitude == 77.938
    assert parsed.grid_latitude == 13.0112
    assert parsed.grid_longitude == 77.9425
    assert parsed.source_url is not None and "13.0055" in parsed.source_url
    assert parsed.error_message is None
    assert len(parsed.forecast) == 4
    assert parsed.forecast[0].temp_min == 17.4
    assert parsed.forecast[0].temp_max == 31.0
    assert parsed.forecast[1].icon == "rainy"


def test_parse_open_meteo_uses_rolling_24h_hourly_rainfall():
    # Past hours had 12.0mm, next 24h from 07:00 have 4.2mm total
    hours = [f"2026-12-12T{h:02d}:00" for h in range(24)] + [
        f"2026-12-13T{h:02d}:00" for h in range(24)
    ]
    precips = [0.0] * 48
    precips[2] = 12.0  # earlier in the day before current.time (should be ignored)
    precips[8] = 1.7   # +1h from current
    precips[20] = 2.5  # +13h from current
    precips[35] = 9.0  # +28h from current (outside next 24h window)

    raw = {
        "latitude": 15.3647,
        "longitude": 75.124,
        "timezone": "Asia/Kolkata",
        "timezone_abbreviation": "IST",
        "current": {
            "time": "2026-12-12T07:15",
            "temperature_2m": 26.4,
            "relative_humidity_2m": 74,
            "wind_speed_10m": 8.2,
            "wind_direction_10m": 225,
            "weather_code": 61,
        },
        "hourly": {"time": hours, "precipitation": precips},
        "daily": {
            "time": ["2026-12-12", "2026-12-13"],
            "weather_code": [61, 1],
            "temperature_2m_max": [28.0, 29.0],
            "precipitation_sum": [16.2, 9.0],
        },
    }

    parsed = parse_open_meteo_payload(raw)
    assert parsed.rainfall_numeric_mm == 4.2
    assert parsed.expected_rainfall_mm == "4.2 mm (Next 24h)"
    assert parsed.temperature_c == 26.4
    assert parsed.wind_speed == "8.2 km/h SW"


def test_weather_uses_registered_farm_coordinates_and_respects_cache(
    client, monkeypatch
):
    weather_service._WEATHER_CACHE.clear()
    captured_params = []

    class DummyResponse:
        url = "https://api.open-meteo.com/v1/forecast?latitude=15.3647&longitude=75.124"

        def raise_for_status(self):
            return None

        def json(self):
            return {
                "latitude": 15.3712,
                "longitude": 75.1305,
                "timezone": "Asia/Kolkata",
                "timezone_abbreviation": "IST",
                "current": {
                    "time": "2026-12-12T07:30",
                    "temperature_2m": 27.6,
                    "relative_humidity_2m": 58,
                    "wind_speed_10m": 11.2,
                    "wind_direction_10m": 180,
                    "weather_code": 1,
                },
                "daily": {
                    "time": [
                        "2026-12-12",
                        "2026-12-13",
                        "2026-12-14",
                        "2026-12-15",
                        "2026-12-16",
                    ],
                    "weather_code": [1, 0, 2, 3, 0],
                    "temperature_2m_max": [28.0, 29.0, 27.0, 26.0, 28.5],
                    "temperature_2m_min": [15.4, 16.2, 15.1, 14.8, 15.9],
                    "precipitation_sum": [0.5, 0.0, 1.0, 0.0, 0.0],
                },
            }

    def fake_httpx_get(url, params=None, timeout=10.0):
        captured_params.append(dict(params or {}))
        return DummyResponse()

    # Restore real fetch_open_meteo_weather on weather endpoint for this test
    monkeypatch.setattr(
        "app.api.v1.weather.fetch_open_meteo_weather", fetch_open_meteo_weather
    )
    monkeypatch.setattr("app.services.weather_service.httpx.get", fake_httpx_get)

    create_resp = client.post(
        "/api/v1/fields",
        json={
            "id": "hubballi-test-farm",
            "estateName": "Hubballi Cotton Plot",
            "sectorName": "Main Field",
            "areaHectares": 3.1,
            "cropType": "Cotton",
            "cropVariety": "DCH-32",
            "coordinates": "15.3647° N, 75.1240° E",
            "latitude": 15.3647,
            "longitude": 75.124,
            "sowingDate": "2026-07-01",
            "growthStage": "Flowering / Panicle Initiation",
            "polygonPoints": [
                {"lat": 15.3655, "lng": 75.1230},
                {"lat": 15.3655, "lng": 75.1250},
                {"lat": 15.3639, "lng": 75.1250},
                {"lat": 15.3639, "lng": 75.1230},
            ],
        },
    )
    assert create_resp.status_code == 201

    # First call hits Open-Meteo with exact registered farm coordinates
    r1 = client.get("/api/v1/fields/hubballi-test-farm/weather")
    assert r1.status_code == 200
    w1 = r1.json()
    assert len(captured_params) == 1
    assert abs(captured_params[0]["latitude"] - 15.3647) < 1e-4
    assert abs(captured_params[0]["longitude"] - 75.124) < 1e-4
    assert w1["weatherSource"] == "OPEN_METEO_LIVE"
    assert w1["isDemoData"] is False
    assert w1["fromCache"] is False
    assert w1["temperatureC"] == 27.6
    assert w1["windSpeed"] == "11.2 km/h S"
    assert w1["weatherCode"] == 1
    assert abs(w1["latitude"] - 15.3647) < 1e-4
    assert abs(w1["longitude"] - 75.124) < 1e-4
    assert abs(w1["gridLatitude"] - 15.3712) < 1e-4
    assert abs(w1["gridLongitude"] - 75.1305) < 1e-4
    assert w1["sourceUrl"] is not None and "15.3647" in w1["sourceUrl"]
    assert w1["forecast"][0]["tempMin"] == 16.2
    assert w1["forecast"][0]["tempMax"] == 29.0
    assert w1["observedAt"] == "2026-12-12T07:30"
    assert w1["timezone"] == "Asia/Kolkata"

    # Second call within TTL serves cache and labels fromCache=True
    r2 = client.get("/api/v1/fields/hubballi-test-farm/weather")
    assert r2.status_code == 200
    assert len(captured_params) == 1
    assert r2.json()["fromCache"] is True

    # refresh=true bypasses cache and fetches fresh Open-Meteo response
    r3 = client.get("/api/v1/fields/hubballi-test-farm/weather?refresh=true")
    assert r3.status_code == 200
    assert len(captured_params) == 2
    assert r3.json()["fromCache"] is False


def test_open_meteo_failure_returns_honest_error_fallback_and_never_caches(
    monkeypatch,
):
    weather_service._WEATHER_CACHE.clear()
    calls = 0

    def failing_get(*args, **kwargs):
        nonlocal calls
        calls += 1
        raise httpx.ConnectError("network down")

    monkeypatch.setattr("app.services.weather_service.httpx.get", failing_get)

    snap1 = fetch_open_meteo_weather(13.0827, 80.2707)
    assert snap1.is_demo_data is True
    assert snap1.weather_source == "DEMONSTRATION_FALLBACK"
    assert snap1.error_message is not None and "ConnectError" in snap1.error_message
    assert snap1.forecast == []
    assert snap1.observed_at is None
    assert snap1.latitude == 13.0827
    assert snap1.longitude == 80.2707

    # Failure must never be cached — next call retries live API
    fetch_open_meteo_weather(13.0827, 80.2707)
    assert calls == 2


def test_malformed_open_meteo_payload_does_not_fabricate_live_weather(monkeypatch):
    weather_service._WEATHER_CACHE.clear()

    class BadResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {"current": {}, "daily": {}}

    monkeypatch.setattr(
        "app.services.weather_service.httpx.get", lambda *a, **k: BadResponse()
    )

    snap = fetch_open_meteo_weather(11.0168, 76.9558)
    assert snap.is_demo_data is True
    assert snap.weather_source == "DEMONSTRATION_FALLBACK"
    assert snap.error_message is not None
    assert snap.forecast == []
