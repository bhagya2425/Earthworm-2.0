from dataclasses import dataclass, replace
from datetime import datetime, timezone
import logging
import time
from typing import Dict, List, Optional, Tuple

import httpx

from app.core.config import get_settings

logger = logging.getLogger(__name__)

# Short 5-minute in-process TTL cache keyed to 4-decimal farm coordinates (~11m)
_WEATHER_CACHE: Dict[Tuple[float, float], Tuple[float, "WeatherSnapshot"]] = {}
CACHE_TTL_SECONDS = 300.0


@dataclass(frozen=True)
class ForecastDayData:
    day: str
    temp: int
    icon: str
    temp_max: Optional[float] = None
    temp_min: Optional[float] = None


@dataclass(frozen=True)
class WeatherSnapshot:
    temperature_c: float
    condition: str
    humidity: int
    mobile_humidity: int
    expected_rainfall_mm: str
    rainfall_numeric_mm: float
    wind_speed: str
    forecast: List[ForecastDayData]
    is_demo_data: bool
    weather_source: str
    observed_at: Optional[str] = None
    timezone_name: Optional[str] = None
    timezone_abbreviation: Optional[str] = None
    fetched_at: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    grid_latitude: Optional[float] = None
    grid_longitude: Optional[float] = None
    weather_code: Optional[int] = None
    source_url: Optional[str] = None
    from_cache: bool = False
    error_message: Optional[str] = None


def _wmo_code_to_condition_and_icon(code: int) -> Tuple[str, str]:
    if code == 0:
        return "Clear & Sunny", "wb_sunny"
    if code in (1, 2):
        return "Partly Cloudy & Humid", "partly_cloudy_day"
    if code == 3:
        return "Overcast", "cloud"
    if code in (45, 48):
        return "Misty / Foggy", "foggy"
    if code in (51, 53, 55, 61, 63, 65, 80, 81, 82):
        return "Light to Moderate Rain", "rainy"
    if code in (95, 96, 99):
        return "Thunderstorms", "thunderstorm"
    return "Partly Cloudy", "partly_cloudy_day"


def _degrees_to_compass(degrees: float) -> str:
    directions = [
        "N", "NNE", "NE", "ENE",
        "E", "ESE", "SE", "SSE",
        "S", "SSW", "SW", "WSW",
        "W", "WNW", "NW", "NNW",
    ]
    idx = int((degrees % 360) / 22.5 + 0.5) % 16
    return directions[idx]


def _fallback_weather(
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
    error_message: str = "Live Open-Meteo weather API is currently unavailable.",
    source_url: Optional[str] = None,
) -> WeatherSnapshot:
    return WeatherSnapshot(
        temperature_c=0.0,
        condition="Weather API Unavailable",
        humidity=0,
        mobile_humidity=0,
        expected_rainfall_mm="Unavailable",
        rainfall_numeric_mm=0.0,
        wind_speed="Unavailable",
        forecast=[],
        is_demo_data=True,
        weather_source="DEMONSTRATION_FALLBACK",
        observed_at=None,
        timezone_name=None,
        timezone_abbreviation=None,
        fetched_at=datetime.now(timezone.utc).isoformat(),
        latitude=round(latitude, 6) if latitude is not None else None,
        longitude=round(longitude, 6) if longitude is not None else None,
        grid_latitude=None,
        grid_longitude=None,
        weather_code=None,
        source_url=source_url,
        from_cache=False,
        error_message=error_message,
    )


def _compute_next_24h_rainfall_mm(payload: dict, current_time: Optional[str]) -> float:
    """
    Prefer summing the next 24 hourly precipitation forecasts from current.time
    (true rolling 24h window); fall back to daily.precipitation_sum[0] when hourly
    data is not supplied.
    """
    hourly = payload.get("hourly")
    if isinstance(hourly, dict):
        times = hourly.get("time") or []
        precips = hourly.get("precipitation") or []
        if times and precips:
            start_idx = 0
            if current_time:
                hour_prefix = str(current_time)[:13]
                for idx, ts in enumerate(times):
                    if str(ts)[:13] >= hour_prefix:
                        start_idx = idx
                        break
            window = precips[start_idx : start_idx + 24]
            if window:
                total = sum(float(v) for v in window if v is not None)
                return round(max(0.0, total), 1)

    daily = payload.get("daily", {})
    precip_list = daily.get("precipitation_sum", [])
    if precip_list and precip_list[0] is not None:
        return round(max(0.0, float(precip_list[0])), 1)
    return 0.0


def parse_open_meteo_payload(
    payload: dict,
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
    fetched_at: Optional[str] = None,
    source_url: Optional[str] = None,
) -> WeatherSnapshot:
    """Parse live Open-Meteo /v1/forecast response into EARTHWORM 2.0 weather schema."""
    current = payload.get("current")
    if not isinstance(current, dict) or current.get("temperature_2m") is None:
        raise ValueError("Open-Meteo response missing current temperature_2m reading.")

    daily = payload.get("daily", {}) if isinstance(payload.get("daily"), dict) else {}

    temp_c = round(float(current["temperature_2m"]), 1)
    humidity = round(float(current.get("relative_humidity_2m", 0.0)))
    wind_kmh = round(float(current.get("wind_speed_10m", 0.0)), 1)
    wind_dir = _degrees_to_compass(float(current.get("wind_direction_10m", 0.0)))
    weather_code = int(current.get("weather_code", 0))
    condition, _ = _wmo_code_to_condition_and_icon(weather_code)

    observed_at = current.get("time")
    next_24h_rain = _compute_next_24h_rainfall_mm(payload, observed_at)

    dates = daily.get("time", [])
    max_temps = daily.get("temperature_2m_max", [])
    min_temps = daily.get("temperature_2m_min", [])
    daily_codes = daily.get("weather_code", [])

    forecast: List[ForecastDayData] = []
    # Next 4 upcoming days (indices 1..4 when available, else 0..3)
    start_idx = 1 if len(dates) >= 5 else 0
    for i in range(start_idx, min(start_idx + 4, len(dates))):
        try:
            day_label = datetime.strptime(dates[i], "%Y-%m-%d").strftime("%a")
        except ValueError:
            day_label = f"D+{i}"
        day_max = (
            round(float(max_temps[i]), 1)
            if i < len(max_temps) and max_temps[i] is not None
            else temp_c
        )
        day_min = (
            round(float(min_temps[i]), 1)
            if i < len(min_temps) and min_temps[i] is not None
            else None
        )
        day_code = int(daily_codes[i]) if i < len(daily_codes) else weather_code
        _, icon = _wmo_code_to_condition_and_icon(day_code)
        forecast.append(
            ForecastDayData(
                day=day_label,
                temp=round(day_max),
                icon=icon,
                temp_max=day_max,
                temp_min=day_min,
            )
        )

    grid_lat = payload.get("latitude")
    grid_lon = payload.get("longitude")
    queried_lat = latitude if latitude is not None else grid_lat
    queried_lon = longitude if longitude is not None else grid_lon

    return WeatherSnapshot(
        temperature_c=temp_c,
        condition=condition,
        humidity=humidity,
        mobile_humidity=humidity,
        expected_rainfall_mm=f"{next_24h_rain:.1f} mm (Next 24h)",
        rainfall_numeric_mm=next_24h_rain,
        wind_speed=f"{wind_kmh:.1f} km/h {wind_dir}",
        forecast=forecast,
        is_demo_data=False,
        weather_source="OPEN_METEO_LIVE",
        observed_at=str(observed_at) if observed_at else None,
        timezone_name=payload.get("timezone"),
        timezone_abbreviation=payload.get("timezone_abbreviation"),
        fetched_at=fetched_at or datetime.now(timezone.utc).isoformat(),
        latitude=round(float(queried_lat), 6) if queried_lat is not None else None,
        longitude=round(float(queried_lon), 6) if queried_lon is not None else None,
        grid_latitude=round(float(grid_lat), 6) if grid_lat is not None else None,
        grid_longitude=round(float(grid_lon), 6) if grid_lon is not None else None,
        weather_code=weather_code,
        source_url=source_url,
        from_cache=False,
        error_message=None,
    )


def fetch_open_meteo_weather(
    latitude: float, longitude: float, bypass_cache: bool = False
) -> WeatherSnapshot:
    """Fetch live weather data from Open-Meteo API for the given parcel coordinates."""
    cache_key = (round(latitude, 4), round(longitude, 4))
    now = time.monotonic()

    if not bypass_cache and cache_key in _WEATHER_CACHE:
        cached_at, snapshot = _WEATHER_CACHE[cache_key]
        if now - cached_at < CACHE_TTL_SECONDS:
            return replace(snapshot, from_cache=True)

    settings = get_settings()
    params = {
        "latitude": round(latitude, 6),
        "longitude": round(longitude, 6),
        "current": "temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,weather_code",
        "hourly": "precipitation",
        "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum",
        "timezone": "auto",
        "forecast_days": 5,
    }
    request_url = str(httpx.URL(settings.open_meteo_base_url, params=params))

    try:
        response = httpx.get(
            settings.open_meteo_base_url,
            params=params,
            timeout=10.0,
        )
        response.raise_for_status()
        resolved_url = str(getattr(response, "url", None) or request_url)
        snapshot = parse_open_meteo_payload(
            response.json(),
            latitude=latitude,
            longitude=longitude,
            fetched_at=datetime.now(timezone.utc).isoformat(),
            source_url=resolved_url,
        )
        _WEATHER_CACHE[cache_key] = (now, snapshot)
        return snapshot
    except Exception as exc:
        logger.warning(
            "Open-Meteo live fetch failed for (%s, %s); returning error fallback: %s",
            latitude,
            longitude,
            exc,
        )
        return _fallback_weather(
            latitude=latitude,
            longitude=longitude,
            source_url=request_url,
            error_message=f"Could not load live Open-Meteo weather ({type(exc).__name__}). No live readings are currently available.",
        )
