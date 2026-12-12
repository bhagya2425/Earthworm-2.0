from fastapi import APIRouter

from app.api.v1 import (
    crop_protection,
    farmer,
    fields,
    geocode,
    irrigation,
    notifications,
    residue,
    satellite,
    settings,
    soil_reports,
    weather,
)

api_v1_router = APIRouter(prefix="/api/v1")
api_v1_router.include_router(farmer.router)
api_v1_router.include_router(geocode.router)
api_v1_router.include_router(fields.router)
api_v1_router.include_router(satellite.router)
api_v1_router.include_router(weather.router)
api_v1_router.include_router(irrigation.router)
api_v1_router.include_router(soil_reports.router)
api_v1_router.include_router(crop_protection.router)
api_v1_router.include_router(residue.router)
api_v1_router.include_router(notifications.router)
api_v1_router.include_router(settings.router)
