from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.db.models import PlatformSettingsModel
from app.schemas.irrigation import PlatformSettingsSchema

router = APIRouter(prefix="/settings", tags=["Settings"])


def _get_or_create_settings(db: Session) -> PlatformSettingsModel:
    record = db.get(PlatformSettingsModel, 1)
    if record is None:
        record = PlatformSettingsModel(id=1)
        db.add(record)
        db.commit()
        db.refresh(record)
    return record


@router.get("", response_model=PlatformSettingsSchema)
def get_platform_settings(db: Session = Depends(get_db)) -> PlatformSettingsSchema:
    record = _get_or_create_settings(db)
    return PlatformSettingsSchema(
        accountName=record.account_name,
        agronomistContact=record.agronomist_contact,
        refreshFrequency=record.refresh_frequency,
        preferredLanguage=record.preferred_language,
    )


@router.put("", response_model=PlatformSettingsSchema)
def update_platform_settings(
    payload: PlatformSettingsSchema, db: Session = Depends(get_db)
) -> PlatformSettingsSchema:
    record = _get_or_create_settings(db)
    record.account_name = payload.accountName.strip()
    record.agronomist_contact = payload.agronomistContact.strip()
    record.refresh_frequency = payload.refreshFrequency.strip()
    if payload.preferredLanguage:
        record.preferred_language = payload.preferredLanguage.strip()
    db.commit()
    db.refresh(record)
    return PlatformSettingsSchema(
        accountName=record.account_name,
        agronomistContact=record.agronomist_contact,
        refreshFrequency=record.refresh_frequency,
        preferredLanguage=record.preferred_language,
    )
