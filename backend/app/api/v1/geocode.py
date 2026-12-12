import logging
from typing import List

from fastapi import APIRouter, Query
import httpx

from app.schemas.farmer import GeocodeResultSchema

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/geocode", tags=["Geocoding"])

NOMINATIM_SEARCH_URL = "https://nominatim.openstreetmap.org/search"

# Offline fallback locations for key Indian agricultural districts if Nominatim is unreachable
FALLBACK_PLACES = [
    ("Mandya, Karnataka, India", 12.5218, 76.8951),
    ("Mysuru, Karnataka, India", 12.2958, 76.6394),
    ("Bengaluru Rural, Karnataka, India", 13.2257, 77.5750),
    ("Hassan, Karnataka, India", 13.0072, 76.0962),
    ("Tumakuru, Karnataka, India", 13.3379, 77.1173),
    ("Thanjavur, Tamil Nadu, India", 10.7870, 79.1378),
    ("Guntur, Andhra Pradesh, India", 16.3067, 80.4365),
    ("Nashik, Maharashtra, India", 19.9975, 73.7898),
    ("Ludhiana, Punjab, India", 30.9010, 75.8573),
]


@router.get("", response_model=List[GeocodeResultSchema])
def geocode_location(
    q: str = Query(min_length=2, max_length=160, description="Village, town, or district name"),
    limit: int = Query(default=5, ge=1, le=10),
) -> List[GeocodeResultSchema]:
    """Search real farm locations using OpenStreetMap Nominatim."""
    query = q.strip()
    try:
        resp = httpx.get(
            NOMINATIM_SEARCH_URL,
            params={
                "q": query,
                "format": "json",
                "limit": limit,
                "addressdetails": 1,
            },
            headers={
                "User-Agent": "EARTHWORM-2.0-AgriPlatform/2.0 (farmer-boundary-search)",
                "Accept-Language": "en",
            },
            timeout=10.0,
        )
        resp.raise_for_status()
        items = resp.json()
        return [
            GeocodeResultSchema(
                displayName=str(item.get("display_name", query)),
                latitude=round(float(item["lat"]), 6),
                longitude=round(float(item["lon"]), 6),
                source="OPENSTREETMAP_NOMINATIM",
            )
            for item in items
            if "lat" in item and "lon" in item
        ]
    except Exception as exc:
        logger.warning("OpenStreetMap Nominatim lookup failed: %s", exc)
        q_lower = query.lower()
        matches = [
            GeocodeResultSchema(
                displayName=name,
                latitude=lat,
                longitude=lon,
                source="OFFLINE_FALLBACK",
            )
            for name, lat, lon in FALLBACK_PLACES
            if q_lower in name.lower()
        ]
        return matches[:limit]
