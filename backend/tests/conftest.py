import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Always isolate automated pytest runs from any live Supabase DATABASE_URL in backend/.env
os.environ["DATABASE_URL"] = ""
# Enable demo seeding for isolated in-memory test fixtures (production default is false)
os.environ["SEED_DEMO_DATA"] = "true"

# Ensure `backend/` is importable when pytest runs from root or backend/
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import app  # noqa: E402
from app.services import weather_service  # noqa: E402


@pytest.fixture()
def client(monkeypatch: pytest.MonkeyPatch):
    """TestClient with mocked Open-Meteo HTTP call for fast deterministic API tests."""
    sample_open_meteo = {
        "current": {
            "temperature_2m": 28.4,
            "relative_humidity_2m": 67,
            "wind_speed_10m": 11.8,
            "wind_direction_10m": 160,
            "weather_code": 2,
        },
        "daily": {
            "time": [
                "2026-12-11",
                "2026-12-12",
                "2026-12-13",
                "2026-12-14",
                "2026-12-15",
            ],
            "weather_code": [2, 0, 1, 61, 0],
            "temperature_2m_max": [28.5, 29.1, 27.4, 26.2, 30.0],
            "precipitation_sum": [0.0, 0.0, 1.2, 6.4, 0.0],
        },
    }

    def fake_fetch(latitude: float, longitude: float, bypass_cache: bool = False):
        return weather_service.parse_open_meteo_payload(sample_open_meteo)

    monkeypatch.setattr("app.api.v1.fields.fetch_open_meteo_weather", fake_fetch)
    monkeypatch.setattr("app.api.v1.weather.fetch_open_meteo_weather", fake_fetch)
    monkeypatch.setattr("app.api.v1.irrigation.fetch_open_meteo_weather", fake_fetch)

    with TestClient(app) as test_client:
        yield test_client
