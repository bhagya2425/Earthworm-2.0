import re
import time
from typing import List, Tuple

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.db.models import FieldParcelModel, SatelliteObservationModel
from app.db.seed import SENTINEL_MAP_URL
from app.schemas.field import (
    FieldCreateSchema,
    FieldParcelResponseSchema,
    FieldUpdateSchema,
    PolygonPointSchema,
)
from app.schemas.satellite import CirSchema, NdmiSchema, NdviSchema
from app.schemas.weather import WeatherForecastDaySchema, WeatherResponseSchema
from app.services.copernicus_service import fetch_sentinel2_observation
from app.services.weather_service import WeatherSnapshot, fetch_open_meteo_weather

router = APIRouter(prefix="/fields", tags=["Fields"])


def parse_coordinates(
    coords_text: str, lat: float | None = None, lon: float | None = None
) -> Tuple[float, float]:
    """Extract decimal latitude/longitude from strings like '12.5244° N, 76.8950° E'."""
    if lat is not None and lon is not None:
        return lat, lon
    matches = re.findall(r"(-?\d+(?:\.\d+)?)\s*°?\s*([NSEW])?", coords_text.upper())
    if len(matches) >= 2:
        lat_val = float(matches[0][0])
        if matches[0][1] == "S":
            lat_val = -abs(lat_val)
        lon_val = float(matches[1][0])
        if matches[1][1] == "W":
            lon_val = -abs(lon_val)
        return lat_val, lon_val
    return 12.5244, 76.8950


def get_latest_observation(
    db: Session, field: FieldParcelModel
) -> SatelliteObservationModel:
    obs = (
        db.query(SatelliteObservationModel)
        .filter(SatelliteObservationModel.field_id == field.id)
        .order_by(SatelliteObservationModel.id.desc())
        .first()
    )
    if obs is not None:
        return obs

    fetched = fetch_sentinel2_observation(field.id, field.latitude, field.longitude)
    obs = SatelliteObservationModel(
        field_id=field.id,
        pass_date=fetched.pass_date,
        cloud_cover=fetched.cloud_cover,
        b03_green=fetched.b03_green,
        b04_red=fetched.b04_red,
        b08_nir=fetched.b08_nir,
        b11_swir=fetched.b11_swir,
        ndvi_value=fetched.ndvi_value,
        ndvi_status=fetched.ndvi_status,
        ndvi_percent=fetched.ndvi_percent,
        ndvi_trend=fetched.ndvi_trend,
        ndmi_value=fetched.ndmi_value,
        ndmi_status=fetched.ndmi_status,
        ndmi_percent=fetched.ndmi_percent,
        ndmi_trend=fetched.ndmi_trend,
        cir_status=fetched.cir_status,
        cir_percent=fetched.cir_percent,
        is_demo_data=fetched.is_demo_data,
        data_source=fetched.data_source,
        data_label=fetched.data_label,
    )
    db.add(obs)
    db.commit()
    db.refresh(obs)
    return obs


def serialize_weather(snapshot: WeatherSnapshot) -> WeatherResponseSchema:
    return WeatherResponseSchema(
        temperatureC=snapshot.temperature_c,
        condition=snapshot.condition,
        humidity=snapshot.humidity,
        mobileHumidity=snapshot.mobile_humidity,
        expectedRainfallMm=snapshot.expected_rainfall_mm,
        windSpeed=snapshot.wind_speed,
        forecast=[
            WeatherForecastDaySchema(
                day=d.day,
                temp=d.temp,
                icon=d.icon,
                tempMax=d.temp_max,
                tempMin=d.temp_min,
            )
            for d in snapshot.forecast
        ],
        isDemoData=snapshot.is_demo_data,
        weatherSource=snapshot.weather_source,
        observedAt=snapshot.observed_at,
        timezone=snapshot.timezone_name,
        timezoneAbbreviation=snapshot.timezone_abbreviation,
        fetchedAt=snapshot.fetched_at,
        latitude=snapshot.latitude,
        longitude=snapshot.longitude,
        gridLatitude=snapshot.grid_latitude,
        gridLongitude=snapshot.grid_longitude,
        weatherCode=snapshot.weather_code,
        sourceUrl=snapshot.source_url,
        fromCache=snapshot.from_cache,
        errorMessage=snapshot.error_message,
    )


def _serialize_polygon_point(raw: dict) -> PolygonPointSchema:
    if "lat" in raw and "lng" in raw and raw["lat"] is not None and raw["lng"] is not None:
        return PolygonPointSchema(lat=float(raw["lat"]), lng=float(raw["lng"]))
    return PolygonPointSchema(
        x=float(raw.get("x", 0.0)),
        y=float(raw.get("y", 0.0)),
    )


def _dump_polygon_points(points: List[PolygonPointSchema]) -> List[dict]:
    dumped: List[dict] = []
    for pt in points:
        if pt.lat is not None and pt.lng is not None:
            dumped.append({"lat": round(pt.lat, 6), "lng": round(pt.lng, 6)})
        elif pt.x is not None and pt.y is not None:
            dumped.append({"x": pt.x, "y": pt.y})
    return dumped


def _centroid_from_geo_points(points: List[dict]) -> Tuple[float, float] | None:
    geo = [p for p in points if "lat" in p and "lng" in p]
    if not geo:
        return None
    avg_lat = sum(float(p["lat"]) for p in geo) / len(geo)
    avg_lng = sum(float(p["lng"]) for p in geo) / len(geo)
    return round(avg_lat, 6), round(avg_lng, 6)


def _format_coordinates(lat: float, lon: float) -> str:
    ns = "N" if lat >= 0 else "S"
    ew = "E" if lon >= 0 else "W"
    return f"{abs(lat):.4f}° {ns}, {abs(lon):.4f}° {ew}"


def serialize_field(
    field: FieldParcelModel,
    obs: SatelliteObservationModel,
    weather: WeatherSnapshot,
) -> FieldParcelResponseSchema:
    return FieldParcelResponseSchema(
        id=field.id,
        estateName=field.estate_name,
        sectorName=field.sector_name,
        displayName=f"{field.estate_name}, {field.sector_name} ({field.area_hectares:.1f} Ha)",
        areaHectares=field.area_hectares,
        cropType=field.crop_type,
        cropVariety=field.crop_variety,
        coordinates=field.coordinates_label,
        latitude=field.latitude,
        longitude=field.longitude,
        sowingDate=field.sowing_date,
        growthStage=field.growth_stage,
        basicDetails=field.basic_details or "",
        sentinelPassDate=obs.pass_date,
        cloudCover=obs.cloud_cover,
        ndvi=NdviSchema(
            value=obs.ndvi_value,
            status=obs.ndvi_status,
            percent=obs.ndvi_percent,
            trend=list(obs.ndvi_trend or []),
        ),
        ndmi=NdmiSchema(
            value=obs.ndmi_value,
            status=obs.ndmi_status,
            percent=obs.ndmi_percent,
            trend=list(obs.ndmi_trend or []),
        ),
        cir=CirSchema(status=obs.cir_status, percent=obs.cir_percent),
        soilMoistureRootZone=field.soil_moisture_root_zone,
        soilMoistureDelta=field.soil_moisture_delta,
        dailyWaterAllocationLiters=field.daily_water_allocation_liters,
        waterQuotaRemainingPercent=field.water_quota_remaining_percent,
        activeValve=field.active_valve,
        weather=serialize_weather(weather),
        polygonPoints=[
            _serialize_polygon_point(p)
            for p in (field.polygon_points or [])
        ],
        nodesCount=field.nodes_count,
        mapImageUrl=field.map_image_url or SENTINEL_MAP_URL,
        satelliteIsDemoData=obs.is_demo_data,
        satelliteDataSource=obs.data_source,
        satelliteDataLabel=obs.data_label,
    )


@router.get("", response_model=List[FieldParcelResponseSchema])
def list_fields(db: Session = Depends(get_db)) -> List[FieldParcelResponseSchema]:
    fields = db.query(FieldParcelModel).order_by(FieldParcelModel.created_at.asc()).all()
    results: List[FieldParcelResponseSchema] = []
    for field in fields:
        obs = get_latest_observation(db, field)
        weather = fetch_open_meteo_weather(field.latitude, field.longitude)
        results.append(serialize_field(field, obs, weather))
    return results


@router.post(
    "",
    response_model=FieldParcelResponseSchema,
    status_code=status.HTTP_201_CREATED,
)
def create_field(
    payload: FieldCreateSchema, db: Session = Depends(get_db)
) -> FieldParcelResponseSchema:
    field_id = payload.id or f"field-{int(time.time() * 1000)}"
    if db.get(FieldParcelModel, field_id) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Field '{field_id}' already exists.",
        )

    points = _dump_polygon_points(payload.polygonPoints)
    centroid = _centroid_from_geo_points(points)
    if centroid is not None and payload.latitude is None and payload.longitude is None:
        lat, lon = centroid
    else:
        lat, lon = parse_coordinates(
            payload.coordinates, payload.latitude, payload.longitude
        )

    coords_label = payload.coordinates.strip() or _format_coordinates(lat, lon)
    if not points:
        delta = 0.0012
        points = [
            {"lat": round(lat + delta, 6), "lng": round(lon - delta, 6)},
            {"lat": round(lat + delta, 6), "lng": round(lon + delta, 6)},
            {"lat": round(lat - delta, 6), "lng": round(lon + delta, 6)},
            {"lat": round(lat - delta, 6), "lng": round(lon - delta, 6)},
        ]

    field = FieldParcelModel(
        id=field_id,
        estate_name=payload.estateName.strip(),
        sector_name=payload.sectorName.strip(),
        area_hectares=round(payload.areaHectares, 2),
        crop_type=payload.cropType.strip(),
        crop_variety=(payload.cropVariety or f"{payload.cropType.strip()}").strip(),
        latitude=lat,
        longitude=lon,
        coordinates_label=coords_label,
        sowing_date=payload.sowingDate.strip(),
        growth_stage=payload.growthStage.strip(),
        basic_details=(payload.basicDetails or "").strip(),
        polygon_points=points,
        nodes_count=len(points),
        map_image_url=SENTINEL_MAP_URL,
        soil_moisture_root_zone=29.2,
        soil_moisture_delta="+1.3% from yesterday",
        daily_water_allocation_liters=int(round(payload.areaHectares * 310)),
        water_quota_remaining_percent=72,
        active_valve="STANDBY",
    )
    db.add(field)
    db.commit()
    db.refresh(field)

    obs = get_latest_observation(db, field)
    weather = fetch_open_meteo_weather(
        field.latitude, field.longitude, bypass_cache=True
    )
    return serialize_field(field, obs, weather)


@router.put("/{field_id}", response_model=FieldParcelResponseSchema)
def update_field(
    field_id: str, payload: FieldUpdateSchema, db: Session = Depends(get_db)
) -> FieldParcelResponseSchema:
    field = db.get(FieldParcelModel, field_id)
    if field is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Field '{field_id}' not found.",
        )

    if payload.estateName is not None:
        field.estate_name = payload.estateName.strip()
    if payload.sectorName is not None:
        field.sector_name = payload.sectorName.strip()
    if payload.areaHectares is not None:
        field.area_hectares = round(payload.areaHectares, 2)
    if payload.cropType is not None:
        field.crop_type = payload.cropType.strip()
    if payload.cropVariety is not None:
        field.crop_variety = payload.cropVariety.strip()
    if payload.coordinates is not None:
        field.coordinates_label = payload.coordinates.strip()
        lat, lon = parse_coordinates(
            payload.coordinates, payload.latitude, payload.longitude
        )
        field.latitude = lat
        field.longitude = lon
    elif payload.latitude is not None and payload.longitude is not None:
        field.latitude = payload.latitude
        field.longitude = payload.longitude
    if payload.sowingDate is not None:
        field.sowing_date = payload.sowingDate.strip()
    if payload.growthStage is not None:
        field.growth_stage = payload.growthStage.strip()
    if payload.basicDetails is not None:
        field.basic_details = payload.basicDetails.strip()
    if payload.polygonPoints is not None:
        dumped_pts = _dump_polygon_points(payload.polygonPoints)
        field.polygon_points = dumped_pts
        field.nodes_count = len(dumped_pts)
        centroid = _centroid_from_geo_points(dumped_pts)
        if centroid is not None and payload.latitude is None and payload.longitude is None:
            field.latitude, field.longitude = centroid
            if payload.coordinates is None:
                field.coordinates_label = _format_coordinates(*centroid)

    db.commit()
    db.refresh(field)

    obs = get_latest_observation(db, field)
    weather = fetch_open_meteo_weather(
        field.latitude, field.longitude, bypass_cache=True
    )
    return serialize_field(field, obs, weather)
