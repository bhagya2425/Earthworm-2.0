from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from app.api.v1.router import api_v1_router
from app.core.config import get_settings
from app.db.database import (
    Base,
    DATABASE_MODE,
    SessionLocal,
    check_database_health,
    engine,
    get_db,
)
from app.db.seed import seed_initial_data
from app.schemas.irrigation import HealthResponseSchema

settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    if get_settings().seed_demo_data:
        db = SessionLocal()
        try:
            seed_initial_data(db)
        finally:
            db.close()
    yield


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description=(
        "Modular FastAPI backend for EARTHWORM 2.0 Irrigation Module with "
        "Supabase PostgreSQL, live Open-Meteo weather, and Copernicus Sentinel-2 "
        "NDVI/NDMI/CIR spectral processing."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_v1_router)


@app.get("/", tags=["System"])
def root_status() -> dict[str, str]:
    return {
        "service": settings.app_name,
        "version": settings.app_version,
        "status": "running",
        "health": "/health",
        "docs": "/docs",
        "apiBase": "/api/v1",
        "fields": "/api/v1/fields",
        "satelliteMode": (
            "COPERNICUS_SENTINEL_2_LIVE"
            if settings.has_copernicus_credentials
            else "DEMONSTRATION_FALLBACK"
        ),
    }


@app.get("/health", response_model=HealthResponseSchema, tags=["System"])
def health_check(db: Session = Depends(get_db)) -> HealthResponseSchema:
    db_ok = check_database_health(db)
    return HealthResponseSchema(
        status="ok" if db_ok else "degraded",
        service=settings.app_name,
        version=settings.app_version,
        databaseConnected=db_ok,
        databaseMode=DATABASE_MODE,
        copernicusConfigured=settings.has_copernicus_credentials,
        satelliteMode=(
            "COPERNICUS_SENTINEL_2_LIVE"
            if settings.has_copernicus_credentials
            else "DEMONSTRATION_FALLBACK"
        ),
        weatherProvider="OPEN_METEO_LIVE",
    )
