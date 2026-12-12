from app.core.config import get_settings
from app.services.copernicus_service import fetch_sentinel2_observation


def test_copernicus_missing_credentials_strictly_labels_demo_data(monkeypatch):
    get_settings.cache_clear()
    monkeypatch.setenv("COPERNICUS_CLIENT_ID", "")
    monkeypatch.setenv("COPERNICUS_CLIENT_SECRET", "")

    result = fetch_sentinel2_observation(
        field_id="mandya-a4", latitude=12.5244, longitude=76.8950
    )

    assert result.is_demo_data is True
    assert result.data_source == "DEMONSTRATION_FALLBACK"
    assert result.data_label == "DEMONSTRATION DATA"
    assert "not configured" in (result.fallback_reason or "").lower()
    assert result.ndvi_value == 0.78
    assert result.ndmi_value == 0.62
    get_settings.cache_clear()
