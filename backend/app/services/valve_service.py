from datetime import datetime, timezone
from typing import Any, Dict

from sqlalchemy.orm import Session

from app.db.models import FieldParcelModel, SatelliteObservationModel, ValveEventModel
from app.services.weather_service import WeatherSnapshot

VALID_VALVE_STATES = {"STANDBY", "VALVE_1", "VALVE_2"}


def apply_valve_command(
    db: Session,
    field: FieldParcelModel,
    command: str,
    notes: str = "",
) -> ValveEventModel:
    normalized = command.strip().upper()
    if normalized == "EMERGENCY_STOP":
        next_state = "STANDBY"
        action_label = "EMERGENCY_STOP"
        event_notes = notes or "Emergency stop triggered — all irrigation valves closed."
    elif normalized in VALID_VALVE_STATES:
        next_state = normalized
        action_label = f"SET_{normalized}"
        event_notes = notes or f"Manual override set field valve state to {next_state}."
    else:
        raise ValueError(
            f"Unsupported valve command '{command}'. Expected VALVE_1, VALVE_2, STANDBY, or EMERGENCY_STOP."
        )

    field.active_valve = next_state
    event = ValveEventModel(
        field_id=field.id,
        valve_state=next_state,
        action=action_label,
        notes=event_notes,
    )
    db.add(event)
    db.commit()
    db.refresh(field)
    db.refresh(event)
    return event


def build_telemetry_export(
    field: FieldParcelModel,
    observation: SatelliteObservationModel,
    weather: WeatherSnapshot,
) -> Dict[str, Any]:
    return {
        "platform": "EARTHWORM 2.0",
        "exportedAt": datetime.now(timezone.utc).isoformat(),
        "provenance": {
            "satelliteDataSource": observation.data_source,
            "satelliteIsDemoData": observation.is_demo_data,
            "satelliteDataLabel": observation.data_label,
            "weatherDataSource": weather.weather_source,
            "weatherIsDemoData": weather.is_demo_data,
        },
        "field": {
            "id": field.id,
            "estateName": field.estate_name,
            "sector": field.sector_name,
            "areaHectares": field.area_hectares,
            "crop": field.crop_variety,
            "coordinates": field.coordinates_label,
            "latitude": field.latitude,
            "longitude": field.longitude,
            "growthStage": field.growth_stage,
            "activeValve": field.active_valve,
        },
        "sentinel2": {
            "passDate": observation.pass_date,
            "cloudCoverPercent": observation.cloud_cover,
            "bands": {
                "B03_Green": observation.b03_green,
                "B04_Red": observation.b04_red,
                "B08_NIR": observation.b08_nir,
                "B11_SWIR": observation.b11_swir,
            },
            "ndvi": {
                "value": observation.ndvi_value,
                "status": observation.ndvi_status,
                "formula": "(B08 - B04) / (B08 + B04)",
            },
            "ndmi": {
                "value": observation.ndmi_value,
                "status": observation.ndmi_status,
                "formula": "(B08 - B11) / (B08 + B11)",
                "note": "Canopy moisture-related indicator; explicitly NOT direct soil moisture.",
            },
            "cir": {
                "status": observation.cir_status,
                "composite": "B08 (NIR), B04 (Red), B03 (Green)",
            },
        },
        "weather": {
            "temperatureC": weather.temperature_c,
            "condition": weather.condition,
            "humidity": weather.humidity,
            "expectedRainfallMm": weather.expected_rainfall_mm,
            "windSpeed": weather.wind_speed,
        },
    }
