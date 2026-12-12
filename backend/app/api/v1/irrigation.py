from datetime import datetime, timezone
from typing import Any, Dict, Optional, Tuple
import uuid

from fastapi import APIRouter, Body, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.v1.fields import get_latest_observation, serialize_weather
from app.api.v1.satellite import _serialize_obs
from app.db.database import DATABASE_MODE, get_db
from app.db.models import (
    FarmerProfileModel,
    FieldParcelModel,
    IrrigationAdvisoryModel,
    NotificationModel,
    SatelliteObservationModel,
)
from app.schemas.feedback import AlertItemSchema
from app.schemas.irrigation import (
    AdvisoryResponseSchema,
    IrrigationRefreshRequestSchema,
    IrrigationRefreshResponseSchema,
    ObservationSnapshotSchema,
    SatelliteComparisonSchema,
    ValveCommandSchema,
    ValveStatusResponseSchema,
)
from app.services.advisory_engine import (
    AdvisoryResult,
    ObservationSnapshot,
    SatelliteComparison,
    generate_irrigation_advisory,
)
from app.services.copernicus_service import fetch_sentinel2_observation
from app.services.i18n_messages import localize_irrigation_advisory
from app.services.sms_service import SmsDeliveryResult, send_irrigation_sms_if_configured
from app.services.valve_service import apply_valve_command, build_telemetry_export
from app.services.weather_service import fetch_open_meteo_weather

router = APIRouter(prefix="/fields/{field_id}/irrigation", tags=["Irrigation"])


def _get_field_or_404(db: Session, field_id: str) -> FieldParcelModel:
    field = db.get(FieldParcelModel, field_id)
    if field is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Field '{field_id}' not found.",
        )
    return field


def _get_latest_and_previous_observations(
    db: Session, field: FieldParcelModel
) -> Tuple[Optional[SatelliteObservationModel], Optional[SatelliteObservationModel]]:
    """
    Fetch the latest and previous stored observations for the same farm.
    Never fabricates a previous observation when fewer than two exist.
    """
    rows = (
        db.query(SatelliteObservationModel)
        .filter(SatelliteObservationModel.field_id == field.id)
        .order_by(SatelliteObservationModel.id.desc())
        .limit(2)
        .all()
    )
    if not rows:
        latest = get_latest_observation(db, field)
        return latest, None
    latest = rows[0]
    previous = rows[1] if len(rows) > 1 else None
    return latest, previous


def _get_registered_farmer(db: Session) -> Optional[FarmerProfileModel]:
    return db.query(FarmerProfileModel).order_by(FarmerProfileModel.id.asc()).first()


def _serialize_snapshot(snap: Optional[ObservationSnapshot]) -> Optional[ObservationSnapshotSchema]:
    if snap is None:
        return None
    return ObservationSnapshotSchema(
        observationId=snap.observation_id,
        farmId=snap.farm_id,
        observationDate=snap.observation_date,
        dataSource=snap.data_source,
        dataLabel=snap.data_label,
        isDemoData=snap.is_demo_data,
        cloudCover=snap.cloud_cover,
        ndviValue=snap.ndvi_value,
        ndviStatus=snap.ndvi_status,
        ndmiValue=snap.ndmi_value,
        ndmiStatus=snap.ndmi_status,
        cirStatus=snap.cir_status,
        cirPercent=snap.cir_percent,
        capturedAt=snap.captured_at,
    )


def _serialize_comparison(comp: Optional[SatelliteComparison]) -> Optional[SatelliteComparisonSchema]:
    if comp is None:
        return None
    return SatelliteComparisonSchema(
        comparisonAvailable=comp.comparison_available,
        latestObservation=_serialize_snapshot(comp.latest),
        previousObservation=_serialize_snapshot(comp.previous),
        ndviDelta=comp.ndvi_delta,
        ndmiDelta=comp.ndmi_delta,
        cirDelta=comp.cir_delta,
        ndviDirection=comp.ndvi_direction,
        ndmiDirection=comp.ndmi_direction,
        cirDirection=comp.cir_direction,
        summary=comp.summary,
    )


def _ensure_irrigation_notification(
    db: Session,
    field: FieldParcelModel,
    advisory: IrrigationAdvisoryModel,
    generated: AdvisoryResult,
    sms_status: str,
) -> bool:
    """Create a matching irrigation notification only if none exists for (field, fingerprint)."""
    existing_notif = (
        db.query(NotificationModel)
        .filter(
            NotificationModel.field_id == field.id,
            NotificationModel.fingerprint == generated.condition_fingerprint,
        )
        .first()
    )
    if existing_notif is not None:
        return False

    notif_id = f"irr-{field.id}-{uuid.uuid4().hex[:8]}"
    notif_time = datetime.now(timezone.utc).strftime("%b %d, %H:%M UTC")
    db.add(
        NotificationModel(
            id=notif_id,
            field_id=field.id,
            advisory_id=advisory.id,
            status_level=generated.status,
            title=f"[{generated.status}] {generated.title}",
            message=f"{generated.summary} Recommended action: {generated.recommendation}",
            category="irrigation",
            timestamp_label=notif_time,
            fingerprint=generated.condition_fingerprint,
            is_demo_data=generated.is_demo_data,
            data_source=generated.data_source,
            sms_status=sms_status,
            read=False,
        )
    )
    return True


def _persist_advisory_and_notification(
    db: Session,
    field: FieldParcelModel,
    latest_obs: Optional[SatelliteObservationModel],
    prev_obs: Optional[SatelliteObservationModel],
    generated: AdvisoryResult,
    sms_consent: bool = False,
) -> Tuple[IrrigationAdvisoryModel, bool, bool, SmsDeliveryResult]:
    """
    Persist a structured irrigation advisory + notification with duplicate prevention.
    - Preserves all previous alerts in storage (never deletes/overwrites prior alerts).
    - Prevents duplicate alerts when conditions are unchanged (matching condition_fingerprint).
    - Ensures a matching notification exists even on duplicate-prevented advisories without
      creating duplicate notifications.
    - Sends SMS only if configured and farmer consented, never fabricating delivery.
    """
    farmer = _get_registered_farmer(db)
    farmer_name = farmer.name if farmer else ""
    farmer_mobile = farmer.mobile_number if farmer else ""

    latest_saved = (
        db.query(IrrigationAdvisoryModel)
        .filter(IrrigationAdvisoryModel.field_id == field.id)
        .order_by(IrrigationAdvisoryModel.id.desc())
        .first()
    )

    if (
        latest_saved is not None
        and latest_saved.condition_fingerprint == generated.condition_fingerprint
    ):
        existing_sms_status = latest_saved.sms_status or "NOT_CONFIGURED"
        backfilled = _ensure_irrigation_notification(
            db=db,
            field=field,
            advisory=latest_saved,
            generated=generated,
            sms_status=existing_sms_status,
        )
        if backfilled:
            db.commit()
        sms_res = SmsDeliveryResult(
            delivered=False,
            status=existing_sms_status,
            detail="Unchanged conditions; existing alert retained without duplicate SMS.",
        )
        return latest_saved, False, True, sms_res

    sms_res = send_irrigation_sms_if_configured(
        mobile_number=farmer_mobile,
        message=f"EARTHWORM 2.0 [{generated.status.upper()}]: {generated.title}. {generated.recommendation}",
        farmer_consented=sms_consent,
    )

    advisory = IrrigationAdvisoryModel(
        field_id=field.id,
        farmer_name=farmer_name,
        observation_id=latest_obs.id if latest_obs is not None else None,
        previous_observation_id=prev_obs.id if prev_obs is not None else None,
        status=generated.status,
        title=generated.title,
        summary=generated.summary,
        why_generated=generated.why_generated,
        recommendation=generated.recommendation,
        data_considered=generated.data_considered,
        limitations=generated.limitations,
        condition_fingerprint=generated.condition_fingerprint,
        sms_status=sms_res.status,
        storage_mode=DATABASE_MODE,
        is_demo_data=generated.is_demo_data,
        data_source=generated.data_source,
        acknowledged=False,
    )
    db.add(advisory)
    db.flush()

    _ensure_irrigation_notification(
        db=db,
        field=field,
        advisory=advisory,
        generated=generated,
        sms_status=sms_res.status,
    )

    db.commit()
    db.refresh(advisory)
    return advisory, True, False, sms_res


def _serialize_advisory(
    advisory: IrrigationAdvisoryModel, generated: AdvisoryResult
) -> AdvisoryResponseSchema:
    storage_note = (
        " Alerts are stored in ephemeral in-memory mode until Supabase DATABASE_URL is configured."
        if DATABASE_MODE != "SUPABASE_POSTGRESQL"
        else ""
    )
    return AdvisoryResponseSchema(
        id=advisory.id,
        fieldId=advisory.field_id,
        farmerName=advisory.farmer_name or "",
        title=generated.title,
        summary=generated.summary,
        whyGenerated=generated.why_generated,
        recommendation=generated.recommendation,
        isDemoData=generated.is_demo_data,
        dataSource=generated.data_source,
        acknowledged=advisory.acknowledged,
        status=generated.status,
        analysisState=generated.analysis_state,
        alerts=[
            AlertItemSchema(level=a.level, message=a.message)
            for a in generated.alerts
        ],
        dataConsidered=generated.data_considered,
        latestObservationDate=generated.latest_observation_date,
        previousObservationDate=generated.previous_observation_date,
        comparison=_serialize_comparison(generated.comparison),
        limitations=(generated.limitations + storage_note).strip(),
        weatherSource=generated.weather_source,
        smsStatus=advisory.sms_status or "NOT_CONFIGURED",
        storageMode=DATABASE_MODE,
        analyzedAt=generated.analyzed_at,
    )


@router.get("/advisory", response_model=AdvisoryResponseSchema)
def get_irrigation_advisory(
    field_id: str,
    lang: str = Query(default="en"),
    db: Session = Depends(get_db),
) -> AdvisoryResponseSchema:
    field = _get_field_or_404(db, field_id)
    latest_obs, prev_obs = _get_latest_and_previous_observations(db, field)
    weather = fetch_open_meteo_weather(field.latitude, field.longitude)
    generated = generate_irrigation_advisory(
        field=field,
        observation=latest_obs,
        weather=weather,
        previous_observation=prev_obs,
    )
    advisory, _, _, _ = _persist_advisory_and_notification(
        db=db,
        field=field,
        latest_obs=latest_obs,
        prev_obs=prev_obs,
        generated=generated,
        sms_consent=False,
    )
    return localize_irrigation_advisory(
        _serialize_advisory(advisory, generated), lang, field.estate_name
    )


@router.post("/refresh", response_model=IrrigationRefreshResponseSchema)
def refresh_irrigation_analysis(
    field_id: str,
    payload: IrrigationRefreshRequestSchema = Body(
        default_factory=IrrigationRefreshRequestSchema
    ),
    db: Session = Depends(get_db),
) -> IrrigationRefreshResponseSchema:
    """
    End-to-end Refresh Irrigation Analysis:
      1. Fetch latest live weather (bypassing cache).
      2. Fetch latest available satellite observation (reusing stored obs if identical
         so we never fabricate fake historical records).
      3. Compare latest vs previous stored observation.
      4. Run rule-based irrigation recommendation engine.
      5. Save new alert & notification (with duplicate prevention, preserving history).
      6. Attempt optional SMS delivery only when configured + consented.
    """
    field = _get_field_or_404(db, field_id)

    # 1. Fresh weather fetch
    weather = fetch_open_meteo_weather(field.latitude, field.longitude, bypass_cache=True)

    # 2. Fetch latest satellite observation without duplicating identical demo records
    existing_latest = (
        db.query(SatelliteObservationModel)
        .filter(SatelliteObservationModel.field_id == field.id)
        .order_by(SatelliteObservationModel.id.desc())
        .first()
    )
    fetched = fetch_sentinel2_observation(field.id, field.latitude, field.longitude)

    is_same_as_latest = (
        existing_latest is not None
        and existing_latest.pass_date == fetched.pass_date
        and existing_latest.is_demo_data == fetched.is_demo_data
        and abs(existing_latest.ndvi_value - fetched.ndvi_value) < 1e-6
        and abs(existing_latest.ndmi_value - fetched.ndmi_value) < 1e-6
        and existing_latest.cir_percent == fetched.cir_percent
    )

    new_sat_created = False
    if is_same_as_latest and existing_latest is not None:
        latest_obs = existing_latest
    else:
        latest_obs = SatelliteObservationModel(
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
        db.add(latest_obs)
        db.commit()
        db.refresh(latest_obs)
        new_sat_created = True

    # 3. Fetch previous observation for comparison (strictly real stored history)
    prev_obs = (
        db.query(SatelliteObservationModel)
        .filter(
            SatelliteObservationModel.field_id == field.id,
            SatelliteObservationModel.id < latest_obs.id,
        )
        .order_by(SatelliteObservationModel.id.desc())
        .first()
    )

    # 4. Run recommendation engine
    generated = generate_irrigation_advisory(
        field=field,
        observation=latest_obs,
        weather=weather,
        previous_observation=prev_obs,
    )

    # 5 & 6. Persist alert + notification with duplicate prevention & optional SMS
    advisory, alert_created, dup_prevented, sms_res = _persist_advisory_and_notification(
        db=db,
        field=field,
        latest_obs=latest_obs,
        prev_obs=prev_obs,
        generated=generated,
        sms_consent=payload.smsConsent,
    )

    return IrrigationRefreshResponseSchema(
        advisory=localize_irrigation_advisory(
            _serialize_advisory(advisory, generated),
            payload.language,
            field.estate_name,
        ),
        weather=serialize_weather(weather),
        satellite=_serialize_obs(latest_obs, fallback_reason=fetched.fallback_reason),
        alertCreated=alert_created,
        duplicatePrevented=dup_prevented,
        newSatelliteObservation=new_sat_created,
        smsStatus=sms_res.status,
        smsDetail=sms_res.detail,
        storageMode=DATABASE_MODE,
        refreshedAt=datetime.now(timezone.utc).isoformat(),
    )


@router.get("/history", response_model=list[AdvisoryResponseSchema])
def list_irrigation_advisory_history(
    field_id: str, db: Session = Depends(get_db)
) -> list[AdvisoryResponseSchema]:
    field = _get_field_or_404(db, field_id)
    rows = (
        db.query(IrrigationAdvisoryModel)
        .filter(IrrigationAdvisoryModel.field_id == field.id)
        .order_by(IrrigationAdvisoryModel.id.desc())
        .limit(20)
        .all()
    )
    return [
        AdvisoryResponseSchema(
            id=r.id,
            fieldId=r.field_id,
            farmerName=r.farmer_name or "",
            title=r.title,
            summary=r.summary,
            whyGenerated=r.why_generated or "",
            recommendation=r.recommendation,
            isDemoData=r.is_demo_data,
            dataSource=r.data_source,
            acknowledged=r.acknowledged,
            status=r.status if r.status in ("Good", "Attention", "Action Suggested") else "Good",  # type: ignore[arg-type]
            analysisState="completed",
            alerts=[],
            dataConsidered=list(r.data_considered or []),
            limitations=r.limitations or "",
            smsStatus=r.sms_status or "NOT_CONFIGURED",
            storageMode=r.storage_mode or DATABASE_MODE,
            analyzedAt=r.created_at.isoformat() if r.created_at else "",
        )
        for r in rows
    ]


@router.post("/advisory/acknowledge", response_model=AdvisoryResponseSchema)
def acknowledge_irrigation_advisory(
    field_id: str, db: Session = Depends(get_db)
) -> AdvisoryResponseSchema:
    field = _get_field_or_404(db, field_id)
    latest_obs, prev_obs = _get_latest_and_previous_observations(db, field)
    weather = fetch_open_meteo_weather(field.latitude, field.longitude)
    generated = generate_irrigation_advisory(
        field=field,
        observation=latest_obs,
        weather=weather,
        previous_observation=prev_obs,
    )
    advisory, _, _, _ = _persist_advisory_and_notification(
        db=db,
        field=field,
        latest_obs=latest_obs,
        prev_obs=prev_obs,
        generated=generated,
        sms_consent=False,
    )
    advisory.acknowledged = True
    advisory.acknowledged_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(advisory)
    return _serialize_advisory(advisory, generated)


@router.get("/telemetry-export")
def export_irrigation_telemetry(
    field_id: str, db: Session = Depends(get_db)
) -> Dict[str, Any]:
    field = _get_field_or_404(db, field_id)
    obs = get_latest_observation(db, field)
    weather = fetch_open_meteo_weather(field.latitude, field.longitude)
    return build_telemetry_export(field, obs, weather)


@router.post("/valves", response_model=ValveStatusResponseSchema)
def control_irrigation_valves(
    field_id: str,
    payload: ValveCommandSchema,
    db: Session = Depends(get_db),
) -> ValveStatusResponseSchema:
    field = _get_field_or_404(db, field_id)
    try:
        event = apply_valve_command(
            db=db,
            field=field,
            command=payload.command,
            notes=payload.notes or "",
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    return ValveStatusResponseSchema(
        fieldId=field.id,
        activeValve=event.valve_state,
        action=event.action,
        notes=event.notes,
        timestamp=event.created_at.isoformat(),
    )
