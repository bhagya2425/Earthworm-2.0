from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import logging
from typing import List

import httpx

from app.core.config import get_settings
from app.services.indices_pipeline import compute_spectral_indices

logger = logging.getLogger(__name__)

SENTINEL2_EVALSCRIPT = """
//VERSION=3
function setup() {
  return {
    input: [{ bands: ["B03", "B04", "B08", "B11", "SCL", "dataMask"] }],
    output: [
      { id: "bands", bands: 4, sampleType: "FLOAT32" },
      { id: "dataMask", bands: 1 }
    ]
  };
}
function evaluatePixel(sample) {
  // Mask out clouds and shadows (SCL 3, 8, 9, 10)
  const isCloud = sample.SCL === 3 || sample.SCL === 8 || sample.SCL === 9 || sample.SCL === 10;
  const valid = sample.dataMask === 1 && !isCloud ? 1 : 0;
  return {
    bands: [sample.B03, sample.B04, sample.B08, sample.B11],
    dataMask: [valid]
  };
}
"""


@dataclass(frozen=True)
class SatelliteFetchResult:
    pass_date: str
    cloud_cover: float
    b03_green: float
    b04_red: float
    b08_nir: float
    b11_swir: float
    ndvi_value: float
    ndvi_status: str
    ndvi_percent: int
    ndvi_trend: List[int]
    ndmi_value: float
    ndmi_status: str
    ndmi_percent: int
    ndmi_trend: List[int]
    cir_status: str
    cir_percent: int
    is_demo_data: bool
    data_source: str
    data_label: str
    fallback_reason: str | None = None


def _build_demo_fallback(
    field_id: str, reason: str
) -> SatelliteFetchResult:
    """
    Deterministic, clearly labelled demonstration fallback.
    NEVER presents demonstration metrics as live Copernicus Sentinel-2 data.
    """
    if field_id == "cauvery-b":
        b03, b04, b08, b11 = 0.095, 0.080, 0.470, 0.140
        ndvi_trend = [48, 56, 65, 72, 70, 76]
        ndmi_trend = [70, 64, 58, 55, 52, 54]
        cloud_cover = 2.1
    else:
        b03, b04, b08, b11 = 0.088, 0.066, 0.534, 0.125
        ndvi_trend = [50, 66, 75, 100, 83, 100]
        ndmi_trend = [66, 60, 75, 80, 100, 80]
        cloud_cover = 1.2

    indices = compute_spectral_indices(
        b03_green=b03,
        b04_red=b04,
        b08_nir=b08,
        b11_swir=b11,
    )

    return SatelliteFetchResult(
        pass_date="Oct 24, 2023 (Demo)",
        cloud_cover=cloud_cover,
        b03_green=b03,
        b04_red=b04,
        b08_nir=b08,
        b11_swir=b11,
        ndvi_value=indices.ndvi_value,
        ndvi_status=indices.ndvi_status,
        ndvi_percent=indices.ndvi_percent,
        ndvi_trend=ndvi_trend,
        ndmi_value=indices.ndmi_value,
        ndmi_status=indices.ndmi_status,
        ndmi_percent=indices.ndmi_percent,
        ndmi_trend=ndmi_trend,
        cir_status=indices.cir_status,
        cir_percent=indices.cir_percent,
        is_demo_data=True,
        data_source="DEMONSTRATION_FALLBACK",
        data_label="DEMONSTRATION DATA",
        fallback_reason=reason,
    )


def _fetch_copernicus_token(client: httpx.Client) -> str:
    settings = get_settings()
    response = client.post(
        settings.copernicus_token_url,
        data={
            "grant_type": "client_credentials",
            "client_id": settings.copernicus_client_id,
            "client_secret": settings.copernicus_client_secret,
        },
        timeout=15.0,
    )
    response.raise_for_status()
    token = response.json().get("access_token")
    if not token:
        raise RuntimeError("Copernicus OAuth2 response did not include access_token.")
    return str(token)


def fetch_sentinel2_observation(
    field_id: str, latitude: float, longitude: float
) -> SatelliteFetchResult:
    """
    Fetch Sentinel-2 Level-2A bands (B03, B04, B08, B11) from Copernicus Data Space
    Ecosystem (CDSE) Statistical API and compute NDVI, NDMI, and CIR indices.

    If Copernicus credentials are unavailable or the remote query fails, returns
    clearly labelled demonstration data (`is_demo_data=True`, `data_source="DEMONSTRATION_FALLBACK"`).
    """
    settings = get_settings()
    if not settings.has_copernicus_credentials:
        return _build_demo_fallback(
            field_id=field_id,
            reason="Copernicus CDSE credentials are not configured in backend/.env.",
        )

    now = datetime.now(timezone.utc)
    start = now - timedelta(days=30)
    delta = 0.0045  # ~500m parcel window around centroid
    bbox = [longitude - delta, latitude - delta, longitude + delta, latitude + delta]

    payload = {
        "input": {
            "bounds": {
                "bbox": bbox,
                "properties": {"crs": "http://www.opengis.net/def/crs/OGC/1.3/CRS84"},
            },
            "data": [
                {
                    "type": "sentinel-2-l2a",
                    "dataFilter": {
                        "mosaickingOrder": "leastCC",
                        "maxCloudCoverage": 40,
                    },
                }
            ],
        },
        "aggregation": {
            "timeRange": {
                "from": start.strftime("%Y-%m-%dT00:00:00Z"),
                "to": now.strftime("%Y-%m-%dT23:59:59Z"),
            },
            "aggregationInterval": {"of": "P5D"},
            "evalscript": SENTINEL2_EVALSCRIPT,
            "resx": 10,
            "resy": 10,
        },
    }

    try:
        with httpx.Client() as client:
            token = _fetch_copernicus_token(client)
            resp = client.post(
                settings.copernicus_statistical_url,
                headers={"Authorization": f"Bearer {token}"},
                json=payload,
                timeout=25.0,
            )
            resp.raise_for_status()
            intervals = resp.json().get("data", [])

        valid_entries = []
        for entry in intervals:
            outputs = entry.get("outputs", {}).get("bands", {}).get("bands", {})
            b0 = outputs.get("B0", {}).get("stats", {})
            b1 = outputs.get("B1", {}).get("stats", {})
            b2 = outputs.get("B2", {}).get("stats", {})
            b3 = outputs.get("B3", {}).get("stats", {})
            means = [b0.get("mean"), b1.get("mean"), b2.get("mean"), b3.get("mean")]
            if all(isinstance(v, (int, float)) for v in means):
                valid_entries.append((entry.get("interval", {}), means, b0))

        if not valid_entries:
            return _build_demo_fallback(
                field_id=field_id,
                reason="No cloud-free Sentinel-2 L2A intervals returned for the last 30 days.",
            )

        ndvi_trend: List[int] = []
        ndmi_trend: List[int] = []
        for _, means, _ in valid_entries[-6:]:
            idx = compute_spectral_indices(means[0], means[1], means[2], means[3])
            ndvi_trend.append(max(idx.ndvi_percent, 10))
            ndmi_trend.append(max(idx.ndmi_percent, 10))

        latest_interval, latest_means, latest_stats = valid_entries[-1]
        latest_idx = compute_spectral_indices(
            b03_green=float(latest_means[0]),
            b04_red=float(latest_means[1]),
            b08_nir=float(latest_means[2]),
            b11_swir=float(latest_means[3]),
        )

        raw_to = latest_interval.get("to", now.isoformat())
        try:
            parsed_date = datetime.fromisoformat(raw_to.replace("Z", "+00:00"))
            pass_date = parsed_date.strftime("%b %d, %Y")
        except ValueError:
            pass_date = now.strftime("%b %d, %Y")

        no_data_count = float(latest_stats.get("noDataCount", 0) or 0)
        sample_count = float(latest_stats.get("sampleCount", 1) or 1)
        cloud_cover = round(min(max((no_data_count / sample_count) * 100.0, 0.0), 100.0), 1)

        return SatelliteFetchResult(
            pass_date=pass_date,
            cloud_cover=cloud_cover,
            b03_green=round(float(latest_means[0]), 4),
            b04_red=round(float(latest_means[1]), 4),
            b08_nir=round(float(latest_means[2]), 4),
            b11_swir=round(float(latest_means[3]), 4),
            ndvi_value=latest_idx.ndvi_value,
            ndvi_status=latest_idx.ndvi_status,
            ndvi_percent=latest_idx.ndvi_percent,
            ndvi_trend=ndvi_trend,
            ndmi_value=latest_idx.ndmi_value,
            ndmi_status=latest_idx.ndmi_status,
            ndmi_percent=latest_idx.ndmi_percent,
            ndmi_trend=ndmi_trend,
            cir_status=latest_idx.cir_status,
            cir_percent=latest_idx.cir_percent,
            is_demo_data=False,
            data_source="COPERNICUS_SENTINEL_2_LIVE",
            data_label="LIVE SENTINEL-2",
            fallback_reason=None,
        )
    except Exception as exc:
        logger.warning("Copernicus Sentinel-2 live fetch failed; falling back to demo data: %s", exc)
        return _build_demo_fallback(
            field_id=field_id,
            reason=f"Copernicus API unavailable ({exc.__class__.__name__}); serving demonstration fallback.",
        )
