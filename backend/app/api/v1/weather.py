from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.v1.fields import serialize_weather
from app.db.database import get_db
from app.db.models import FieldParcelModel
from app.schemas.weather import WeatherResponseSchema
from app.services.weather_service import fetch_open_meteo_weather

router = APIRouter(prefix="/fields/{field_id}/weather", tags=["Weather"])


@router.get("", response_model=WeatherResponseSchema)
def get_field_weather(
    field_id: str,
    refresh: bool = Query(default=False, description="Bypass short weather cache"),
    db: Session = Depends(get_db),
) -> WeatherResponseSchema:
    field = db.get(FieldParcelModel, field_id)
    if field is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Field '{field_id}' not found.",
        )

    snapshot = fetch_open_meteo_weather(
        field.latitude, field.longitude, bypass_cache=refresh
    )
    return serialize_weather(snapshot)
