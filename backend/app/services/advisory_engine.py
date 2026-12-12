from dataclasses import dataclass, field as dataclass_field
from datetime import datetime, timezone
import hashlib
from typing import List, Literal, Optional

from app.db.models import FieldParcelModel, SatelliteObservationModel
from app.services.weather_service import WeatherSnapshot

FeedbackStatus = Literal["Good", "Attention", "Action Suggested"]
TrendDirection = Literal["increasing", "decreasing", "stable", "unavailable"]


@dataclass(frozen=True)
class AdvisoryAlert:
    level: FeedbackStatus
    message: str


@dataclass(frozen=True)
class ObservationSnapshot:
    observation_id: int
    farm_id: str
    observation_date: str
    data_source: str
    data_label: str
    is_demo_data: bool
    cloud_cover: float
    ndvi_value: float
    ndvi_status: str
    ndmi_value: float
    ndmi_status: str
    cir_status: str
    cir_percent: int
    captured_at: str


@dataclass(frozen=True)
class SatelliteComparison:
    comparison_available: bool
    latest: Optional[ObservationSnapshot]
    previous: Optional[ObservationSnapshot]
    ndvi_delta: Optional[float]
    ndmi_delta: Optional[float]
    cir_delta: Optional[int]
    ndvi_direction: TrendDirection
    ndmi_direction: TrendDirection
    cir_direction: TrendDirection
    summary: str


@dataclass(frozen=True)
class AdvisoryResult:
    title: str
    summary: str
    why_generated: str
    recommendation: str
    is_demo_data: bool
    data_source: str
    status: FeedbackStatus = "Good"
    analysis_state: Literal["pending", "completed", "unavailable"] = "completed"
    alerts: List[AdvisoryAlert] = dataclass_field(default_factory=list)
    data_considered: List[str] = dataclass_field(default_factory=list)
    latest_observation_date: Optional[str] = None
    previous_observation_date: Optional[str] = None
    comparison: Optional[SatelliteComparison] = None
    limitations: str = ""
    weather_source: str = "OPEN_METEO_LIVE"
    analyzed_at: str = ""
    condition_fingerprint: str = ""


WATER_SENSITIVE_STAGES = (
    "flowering",
    "panicle",
    "grain",
    "fruiting",
    "seedling",
    "germination",
)


def _to_snapshot(obs: SatelliteObservationModel) -> ObservationSnapshot:
    captured = (
        obs.captured_at.isoformat()
        if getattr(obs, "captured_at", None) is not None
        else datetime.now(timezone.utc).isoformat()
    )
    return ObservationSnapshot(
        observation_id=int(obs.id or 0),
        farm_id=obs.field_id,
        observation_date=obs.pass_date,
        data_source=obs.data_source,
        data_label=obs.data_label,
        is_demo_data=bool(obs.is_demo_data),
        cloud_cover=float(obs.cloud_cover),
        ndvi_value=float(obs.ndvi_value),
        ndvi_status=obs.ndvi_status,
        ndmi_value=float(obs.ndmi_value),
        ndmi_status=obs.ndmi_status,
        cir_status=obs.cir_status,
        cir_percent=int(obs.cir_percent),
        captured_at=captured,
    )


def _classify_float_delta(delta: float, threshold: float = 0.03) -> TrendDirection:
    if delta <= -threshold:
        return "decreasing"
    if delta >= threshold:
        return "increasing"
    return "stable"


def _classify_int_delta(delta: int, threshold: int = 4) -> TrendDirection:
    if delta <= -threshold:
        return "decreasing"
    if delta >= threshold:
        return "increasing"
    return "stable"


def build_satellite_comparison(
    latest_obs: Optional[SatelliteObservationModel],
    previous_obs: Optional[SatelliteObservationModel],
) -> SatelliteComparison:
    """
    Compare latest and previous stored Sentinel-2 observations for the same farm.
    Never fabricates historical data when a previous observation is unavailable.
    """
    if latest_obs is None:
        return SatelliteComparison(
            comparison_available=False,
            latest=None,
            previous=None,
            ndvi_delta=None,
            ndmi_delta=None,
            cir_delta=None,
            ndvi_direction="unavailable",
            ndmi_direction="unavailable",
            cir_direction="unavailable",
            summary="Satellite observations are currently unavailable for this farm.",
        )

    latest_snap = _to_snapshot(latest_obs)
    if previous_obs is None:
        return SatelliteComparison(
            comparison_available=False,
            latest=latest_snap,
            previous=None,
            ndvi_delta=None,
            ndmi_delta=None,
            cir_delta=None,
            ndvi_direction="unavailable",
            ndmi_direction="unavailable",
            cir_direction="unavailable",
            summary="Previous satellite observation unavailable. Trend comparison cannot currently be performed.",
        )

    prev_snap = _to_snapshot(previous_obs)
    ndvi_delta = round(latest_snap.ndvi_value - prev_snap.ndvi_value, 2)
    ndmi_delta = round(latest_snap.ndmi_value - prev_snap.ndmi_value, 2)
    cir_delta = int(latest_snap.cir_percent - prev_snap.cir_percent)

    ndvi_dir = _classify_float_delta(ndvi_delta)
    ndmi_dir = _classify_float_delta(ndmi_delta)
    cir_dir = _classify_int_delta(cir_delta)

    parts: list[str] = []
    if ndvi_dir == "decreasing":
        parts.append(f"NDVI declined by {abs(ndvi_delta):.2f} ({prev_snap.ndvi_value:.2f} -> {latest_snap.ndvi_value:.2f})")
    elif ndvi_dir == "increasing":
        parts.append(f"NDVI improved by +{ndvi_delta:.2f} ({prev_snap.ndvi_value:.2f} -> {latest_snap.ndvi_value:.2f})")
    else:
        parts.append(f"NDVI remained steady ({latest_snap.ndvi_value:.2f})")

    if ndmi_dir == "decreasing":
        parts.append(f"NDMI canopy moisture declined by {abs(ndmi_delta):.2f} ({prev_snap.ndmi_value:.2f} -> {latest_snap.ndmi_value:.2f})")
    elif ndmi_dir == "increasing":
        parts.append(f"NDMI canopy moisture rose by +{ndmi_delta:.2f} ({prev_snap.ndmi_value:.2f} -> {latest_snap.ndmi_value:.2f})")
    else:
        parts.append(f"NDMI remained steady ({latest_snap.ndmi_value:.2f})")

    if cir_dir == "decreasing":
        parts.append(f"CIR false-colour biomass dropped by {abs(cir_delta)}%")
    elif cir_dir == "increasing":
        parts.append(f"CIR false-colour biomass increased by +{cir_delta}%")
    else:
        parts.append(f"CIR visual pattern stayed consistent ({latest_snap.cir_status})")

    return SatelliteComparison(
        comparison_available=True,
        latest=latest_snap,
        previous=prev_snap,
        ndvi_delta=ndvi_delta,
        ndmi_delta=ndmi_delta,
        cir_delta=cir_delta,
        ndvi_direction=ndvi_dir,
        ndmi_direction=ndmi_dir,
        cir_direction=cir_dir,
        summary="; ".join(parts) + ".",
    )


def _compute_fingerprint(parts: list[str]) -> str:
    joined = "|".join(parts)
    return hashlib.sha256(joined.encode("utf-8")).hexdigest()[:32]


def generate_irrigation_advisory(
    field: FieldParcelModel,
    observation: Optional[SatelliteObservationModel],
    weather: Optional[WeatherSnapshot],
    previous_observation: Optional[SatelliteObservationModel] = None,
) -> AdvisoryResult:
    """
    Data-driven, rule-based irrigation recommendation engine.
    Combines weather + rainfall forecast + latest vs previous Sentinel-2 NDVI/NDMI/CIR
    + crop + growth stage.

    Strict guardrails:
    - Never fabricates historical trends if previous_observation is None.
    - Never recommends irrigation solely because NDVI or NDMI changed.
    - Never claims NDMI directly measures ground soil moisture.
    - Never outputs unsupported irrigation volumes or triggers automatic valves.
    - Reserves red ("Action Suggested") strictly for evidence-supported urgent conditions.
    """
    now_iso = datetime.now(timezone.utc).isoformat()
    crop = field.crop_type or "crop"
    stage = field.growth_stage or "current growth stage"
    is_sensitive_stage = any(k in stage.lower() for k in WATER_SENSITIVE_STAGES)

    comparison = build_satellite_comparison(observation, previous_observation)
    data_considered: list[str] = [
        f"Farm: {field.estate_name} ({field.coordinates_label})",
        f"Crop & Stage: {crop} — {stage} (Sown: {field.sowing_date})",
    ]

    weather_available = weather is not None
    weather_is_fallback = bool(weather.is_demo_data) if weather is not None else True
    rain_mm = float(weather.rainfall_numeric_mm) if weather is not None else None
    weather_source = weather.weather_source if weather is not None else "WEATHER_UNAVAILABLE"

    if weather is not None:
        w_label = (
            "Open-Meteo Live Weather & Rainfall Forecast"
            if not weather.is_demo_data
            else "Fallback Weather Estimate (Live Open-Meteo Unavailable)"
        )
        data_considered.append(f"{w_label}: {weather.temperature_c}°C, {weather.expected_rainfall_mm}")
    else:
        data_considered.append("Weather: Unavailable")

    if observation is not None:
        sat_prefix = "DEMONSTRATION DATA" if observation.is_demo_data else "LIVE Sentinel-2"
        data_considered.append(
            f"Latest Satellite ({sat_prefix}, {observation.pass_date}, cloud {observation.cloud_cover}%): "
            f"NDVI {observation.ndvi_value:.2f}, NDMI {observation.ndmi_value:.2f}, CIR {observation.cir_status}"
        )
        if previous_observation is not None:
            data_considered.append(
                f"Previous Satellite ({previous_observation.pass_date}): "
                f"NDVI {previous_observation.ndvi_value:.2f}, NDMI {previous_observation.ndmi_value:.2f}, CIR {previous_observation.cir_status}"
            )
        else:
            data_considered.append("Previous Satellite: Unavailable (no trend comparison)")
    else:
        data_considered.append("Satellite Observations: Unavailable")

    alerts: list[AdvisoryAlert] = []
    reasons: list[str] = []

    # ------------------------------------------------------------------
    # Case A: Satellite data completely unavailable
    # ------------------------------------------------------------------
    if observation is None:
        reasons.append("No Sentinel-2 satellite observation is currently available for this farm.")
        if weather is not None and rain_mm is not None:
            if rain_mm >= 5.0:
                reasons.append(f"Forecast rainfall is {weather.expected_rainfall_mm}.")
                alerts.append(
                    AdvisoryAlert(
                        level="Attention",
                        message=f"Rainfall expected ({weather.expected_rainfall_mm}): Reassess irrigation after the expected rainfall.",
                    )
                )
                title = "Satellite Data Unavailable — Reassess After Expected Rainfall"
                summary = (
                    f"Satellite data is currently unavailable for {field.estate_name}, so analysis is based on "
                    f"available weather ({weather.expected_rainfall_mm}) for your {crop} crop ({stage})."
                )
                recommendation = (
                    "Reassess irrigation after the expected rainfall and inspect field soil moisture directly."
                )
            else:
                reasons.append(f"Available weather shows {weather.expected_rainfall_mm} with {weather.condition}.")
                alerts.append(
                    AdvisoryAlert(
                        level="Attention",
                        message="Satellite data unavailable: Irrigation analysis is limited; use available weather information and inspect the field.",
                    )
                )
                title = "Satellite Data Unavailable — Inspect Field Directly"
                summary = (
                    f"Irrigation analysis is limited because satellite observations are unavailable. "
                    f"Available weather shows {weather.expected_rainfall_mm} for {crop} ({stage})."
                )
                recommendation = (
                    "Check root-zone soil moisture directly in the field and review local weather before deciding whether irrigation is needed."
                )
            status: FeedbackStatus = "Attention"
            analysis_state: Literal["pending", "completed", "unavailable"] = "completed"
        else:
            reasons.append("Both satellite observations and live weather data are currently unavailable.")
            alerts.append(
                AdvisoryAlert(
                    level="Attention",
                    message="Both satellite and weather data are unavailable; inspect field conditions directly.",
                )
            )
            title = "Irrigation Analysis Unavailable"
            summary = (
                "Neither satellite observations nor weather data could be retrieved right now."
            )
            recommendation = (
                "Inspect soil moisture and crop condition directly in your field, and retry Refresh Irrigation Analysis later."
            )
            status = "Attention"
            analysis_state = "unavailable"

        limitations = (
            "Satellite data is unavailable for this farm, so vegetation and canopy-moisture trends cannot be evaluated. "
            "Exact irrigation volumes are never prescribed without ground soil-moisture measurements."
        )
        rain_bucket = "na" if rain_mm is None else ("high" if rain_mm >= 10 else "rain" if rain_mm >= 5 else "dry")
        fingerprint = _compute_fingerprint([field.id, "no-obs", "no-prev", status, rain_bucket, crop, stage])
        return AdvisoryResult(
            title=title,
            summary=summary,
            why_generated=" ".join(reasons),
            recommendation=recommendation,
            is_demo_data=weather_is_fallback,
            data_source="SATELLITE_UNAVAILABLE",
            status=status,
            analysis_state=analysis_state,
            alerts=alerts,
            data_considered=data_considered,
            latest_observation_date=None,
            previous_observation_date=None,
            comparison=comparison,
            limitations=limitations,
            weather_source=weather_source,
            analyzed_at=now_iso,
            condition_fingerprint=fingerprint,
        )

    # ------------------------------------------------------------------
    # Case B: Latest satellite observation IS available
    # ------------------------------------------------------------------
    ndvi = float(observation.ndvi_value)
    ndmi = float(observation.ndmi_value)
    cir_pct = int(observation.cir_percent)

    ndvi_declining = comparison.comparison_available and comparison.ndvi_direction == "decreasing"
    ndmi_declining = comparison.comparison_available and comparison.ndmi_direction == "decreasing"
    cir_declining = comparison.comparison_available and comparison.cir_direction == "decreasing"
    ndvi_low = ndvi < 0.35
    ndmi_low = ndmi < 0.30
    ndmi_moderate_low = ndmi < 0.45
    high_cloud = float(observation.cloud_cover) >= 30.0

    # Collect evidence-backed alerts & reasons
    if not weather_available:
        reasons.append("Weather forecast is currently unavailable, so rainfall could not be factored in.")
        alerts.append(
            AdvisoryAlert(
                level="Attention",
                message="Weather forecast unavailable: Confirm local rainfall expectations before irrigating.",
            )
        )
    elif weather_is_fallback:
        reasons.append("Live Open-Meteo weather could not be reached; fallback weather values are shown.")
        alerts.append(
            AdvisoryAlert(
                level="Attention",
                message="Live weather temporarily unavailable; check local rainfall conditions directly.",
            )
        )

    if rain_mm is not None and rain_mm >= 15.0:
        reasons.append(f"Heavy rainfall is expected in the forecast ({weather.expected_rainfall_mm}).")  # type: ignore[union-attr]
        alerts.append(
            AdvisoryAlert(
                level="Action Suggested",
                message=f"Heavy rainfall expected ({weather.expected_rainfall_mm}): Hold irrigation and verify field drainage.",  # type: ignore[union-attr]
            )
        )
    elif rain_mm is not None and rain_mm >= 5.0:
        reasons.append(f"Forecast rainfall is expected ({weather.expected_rainfall_mm}).")  # type: ignore[union-attr]
        alerts.append(
            AdvisoryAlert(
                level="Attention",
                message=f"Rainfall expected ({weather.expected_rainfall_mm}): Reassess irrigation after the expected rainfall.",  # type: ignore[union-attr]
            )
        )

    if not comparison.comparison_available:
        reasons.append("Previous satellite observation unavailable — trend comparison cannot currently be performed.")
        alerts.append(
            AdvisoryAlert(
                level="Attention",
                message="Previous satellite observation unavailable: Trend comparison cannot currently be performed.",
            )
        )
    else:
        reasons.append(f"Satellite comparison ({previous_observation.pass_date} -> {observation.pass_date}): {comparison.summary}")  # type: ignore[union-attr]
        if ndvi_declining or cir_declining:
            alerts.append(
                AdvisoryAlert(
                    level="Attention",
                    message=(
                        f"Vegetation indicators declining compared with {previous_observation.pass_date} "  # type: ignore[union-attr]
                        f"(NDVI {previous_observation.ndvi_value:.2f} -> {ndvi:.2f}): Inspect the crop and field moisture."  # type: ignore[union-attr]
                    ),
                )
            )
        if ndmi_declining:
            alerts.append(
                AdvisoryAlert(
                    level="Attention",
                    message=(
                        f"Canopy moisture indicator declined (NDMI {previous_observation.ndmi_value:.2f} -> {ndmi:.2f}). "  # type: ignore[union-attr]
                        "Note: NDMI reflects canopy leaf water content, not direct soil moisture."
                    ),
                )
            )

    if ndvi_low:
        reasons.append(f"Latest NDVI ({ndvi:.2f}) indicates sparse or stressed vegetation.")
    if ndmi_low:
        reasons.append(
            f"Latest NDMI ({ndmi:.2f}) indicates low canopy moisture during {stage} "
            "(canopy indicator only, not direct soil moisture)."
        )
    if high_cloud:
        reasons.append(f"Cloud cover on the latest observation is elevated ({observation.cloud_cover}%), reducing confidence.")
        alerts.append(
            AdvisoryAlert(
                level="Attention",
                message=f"Elevated cloud cover ({observation.cloud_cover}%) may reduce satellite observation accuracy.",
            )
        )

    # Count distinct corroborating stress signals (so we NEVER alert red from a single indicator alone)
    dry_forecast = rain_mm is not None and rain_mm < 5.0 and not weather_is_fallback
    stress_signals = 0
    if ndvi_declining or ndvi_low:
        stress_signals += 1
    if ndmi_declining or ndmi_low:
        stress_signals += 1
    if cir_declining or cir_pct < 45:
        stress_signals += 1
    if dry_forecast:
        stress_signals += 1
    if is_sensitive_stage and (ndmi_low or ndmi_declining):
        stress_signals += 1

    # Select final status + dynamic farmer-friendly message strictly from evidence
    if rain_mm is not None and rain_mm >= 15.0:
        status = "Action Suggested"
        title = "Hold Irrigation & Check Drainage — Heavy Rain Expected"
        summary = (
            f"Heavy rainfall ({weather.expected_rainfall_mm}) is expected over {field.estate_name} "  # type: ignore[union-attr]
            f"for your {crop} crop ({stage})."
        )
        recommendation = (
            "Hold scheduled irrigation now, clear field drainage outlets before the rain arrives, "
            "and reassess field moisture after rainfall."
        )
    elif rain_mm is not None and rain_mm >= 5.0:
        status = "Attention"
        title = "Reassess Irrigation After Expected Rainfall"
        summary = (
            f"Rainfall is expected ({weather.expected_rainfall_mm}) for your {crop} field ({stage}), "  # type: ignore[union-attr]
            f"while latest satellite indicators show NDVI {ndvi:.2f} ({observation.ndvi_status}) and "
            f"NDMI {ndmi:.2f} ({observation.ndmi_status})."
        )
        recommendation = (
            "Hold off on irrigating until after the forecasted rainfall, then inspect field soil moisture "
            "before deciding whether additional watering is needed."
        )
    elif (ndvi_declining or ndvi_low) and (ndmi_declining or ndmi_low) and (dry_forecast or not weather_available) and stress_signals >= 3:
        # Genuinely multi-indicator evidence: both vegetation AND canopy moisture show stress + dry forecast
        status = "Action Suggested"
        title = "Promptly Check Field Moisture & Crop Condition"
        summary = (
            f"Multiple indicators for your {crop} field ({stage}) show reduced canopy vigour and moisture "
            f"(NDVI {ndvi:.2f}, NDMI {ndmi:.2f}, CIR {observation.cir_status}), and sufficient rainfall is "
            "not expected in the available forecast."
        )
        recommendation = (
            "Walk your field today and check topsoil and root-zone moisture by hand before deciding whether "
            "irrigation is required. Also inspect leaves for pest or nutrient stress. Exact water volume is "
            "not prescribed without ground soil-moisture measurements."
        )
        alerts.insert(
            0,
            AdvisoryAlert(
                level="Action Suggested",
                message=(
                    "Multiple indicators (vegetation health, canopy moisture, and dry forecast) suggest "
                    "promptly checking field moisture and irrigation requirements."
                ),
            ),
        )
    elif ndmi_low and dry_forecast and is_sensitive_stage:
        status = "Action Suggested"
        title = f"Check Field Moisture During {stage}"
        summary = (
            f"Your {crop} crop is in a water-sensitive stage ({stage}) with low canopy moisture indicator "
            f"(NDMI {ndmi:.2f}) and dry forecast ({weather.expected_rainfall_mm})."  # type: ignore[union-attr]
        )
        recommendation = (
            "Inspect ground soil moisture promptly in 2–3 spots across the field before deciding whether "
            "to irrigate. Remember NDMI reflects plant canopy moisture, not direct soil moisture."
        )
    elif ndvi_declining or ndmi_declining or cir_declining or ndvi_low or ndmi_moderate_low or high_cloud or not weather_available:
        status = "Attention"
        if ndvi_declining or ndmi_declining or cir_declining:
            title = "Check Your Field Moisture & Crop Health"
            summary = (
                f"Recent satellite observations show a decline in vegetation or canopy-moisture indicators "
                f"compared with the previous observation ({previous_observation.pass_date}). "  # type: ignore[union-attr]
                + (
                    f"Forecast rainfall is {weather.expected_rainfall_mm}."
                    if weather is not None
                    else "Weather forecast is currently unavailable."
                )
            )
            recommendation = (
                "Inspect your field and check soil moisture directly before deciding whether irrigation is required. "
                "Do not irrigate based on satellite index changes alone."
            )
        else:
            title = "Inspect Field Conditions"
            summary = (
                f"Latest indicators for {crop} ({stage}) show NDVI {ndvi:.2f} ({observation.ndvi_status}) "
                f"and NDMI {ndmi:.2f} ({observation.ndmi_status}). "
                + (
                    f"Available forecast shows {weather.expected_rainfall_mm}."
                    if weather is not None
                    else "Live weather forecast is currently unavailable."
                )
            )
            recommendation = (
                "Inspect field soil moisture and crop health over the next 24–48 hours before scheduling irrigation."
            )
    else:
        status = "Good"
        title = "No Immediate Irrigation Concern Identified"
        if comparison.comparison_available:
            summary = (
                f"No significant negative vegetation or canopy-moisture change was detected compared with "
                f"{previous_observation.pass_date} (NDVI {ndvi:.2f}, NDMI {ndmi:.2f}, CIR {observation.cir_status}) "  # type: ignore[union-attr]
                f"for your {crop} field ({stage})."
            )
        else:
            summary = (
                f"Latest indicators for your {crop} field ({stage}) look healthy "
                f"(NDVI {ndvi:.2f} {observation.ndvi_status}, NDMI {ndmi:.2f} {observation.ndmi_status}, "
                f"CIR {observation.cir_status}), though previous satellite history is not yet available for trend comparison."
            )
        recommendation = (
            "Continue routine monitoring of field soil moisture and crop condition before deciding on future irrigation."
        )

    limitation_parts: list[str] = []
    if observation.is_demo_data:
        limitation_parts.append(
            "Satellite data shown is DEMONSTRATION DATA because live Copernicus Sentinel-2 credentials are not configured."
        )
    else:
        limitation_parts.append(
            f"Based on LIVE Copernicus Sentinel-2 observation ({observation.pass_date}, cloud cover {observation.cloud_cover}%)."
        )
    if not comparison.comparison_available:
        limitation_parts.append("Previous satellite observation is unavailable, so no multi-pass trend is claimed.")
    limitation_parts.append(
        "NDMI indicates canopy leaf water content and is NOT a direct ground soil moisture probe. "
        "Exact irrigation volumes are not prescribed and valves are never operated automatically."
    )

    rain_bucket = (
        "na"
        if rain_mm is None
        else ("heavy" if rain_mm >= 15.0 else "rain" if rain_mm >= 5.0 else "dry")
    )
    prev_id_str = str(previous_observation.id) if previous_observation is not None else "none"
    fingerprint = _compute_fingerprint(
        [
            field.id,
            str(observation.id or 0),
            prev_id_str,
            status,
            title,
            rain_bucket,
            crop.lower(),
            stage.lower(),
        ]
    )

    return AdvisoryResult(
        title=title,
        summary=summary,
        why_generated=" ".join(reasons),
        recommendation=recommendation,
        is_demo_data=bool(observation.is_demo_data),
        data_source=observation.data_source,
        status=status,
        analysis_state="completed",
        alerts=alerts,
        data_considered=data_considered,
        latest_observation_date=observation.pass_date,
        previous_observation_date=(
            previous_observation.pass_date if previous_observation is not None else None
        ),
        comparison=comparison,
        limitations=" ".join(limitation_parts),
        weather_source=weather_source,
        analyzed_at=now_iso,
        condition_fingerprint=fingerprint,
    )
