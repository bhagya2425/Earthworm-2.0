from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.v1.fields import get_latest_observation
from app.db.database import get_db
from app.db.models import FieldParcelModel, SatelliteObservationModel
from app.schemas.satellite import (
    CirSchema,
    NdmiSchema,
    NdviSchema,
    SatelliteObservationResponseSchema,
)
from app.services.copernicus_service import fetch_sentinel2_observation

router = APIRouter(prefix="/fields/{field_id}/satellite", tags=["Satellite"])


def _serialize_obs(
    obs: SatelliteObservationModel, fallback_reason: str | None = None
) -> SatelliteObservationResponseSchema:
    return SatelliteObservationResponseSchema(
        fieldId=obs.field_id,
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
        isDemoData=obs.is_demo_data,
        dataSource=obs.data_source,
        dataLabel=obs.data_label,
        fallbackReason=fallback_reason,
    )


@router.get("", response_model=SatelliteObservationResponseSchema)
def get_field_satellite(
    field_id: str, db: Session = Depends(get_db)
) -> SatelliteObservationResponseSchema:
    field = db.get(FieldParcelModel, field_id)
    if field is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Field '{field_id}' not found.",
        )
    obs = get_latest_observation(db, field)
    return _serialize_obs(obs)


@router.post("/refresh", response_model=SatelliteObservationResponseSchema)
def refresh_field_satellite(
    field_id: str, db: Session = Depends(get_db)
) -> SatelliteObservationResponseSchema:
    field = db.get(FieldParcelModel, field_id)
    if field is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Field '{field_id}' not found.",
        )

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
    return _serialize_obs(obs, fallback_reason=fetched.fallback_reason)
