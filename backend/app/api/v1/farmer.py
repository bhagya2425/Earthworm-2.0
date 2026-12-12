from typing import Optional

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.db.models import FarmerProfileModel
from app.schemas.farmer import FarmerProfileResponseSchema, FarmerProfileUpsertSchema

router = APIRouter(prefix="/farmer", tags=["Farmer"])


def _serialize(record: FarmerProfileModel) -> FarmerProfileResponseSchema:
    return FarmerProfileResponseSchema(
        id=record.id,
        name=record.name,
        mobileNumber=record.mobile_number,
        preferredLanguage=record.preferred_language,
        village=record.village,
        district=record.district,
        registered=True,
    )


@router.get("", response_model=Optional[FarmerProfileResponseSchema])
def get_farmer_profile(
    db: Session = Depends(get_db),
) -> Optional[FarmerProfileResponseSchema]:
    record = db.get(FarmerProfileModel, 1)
    if record is None:
        return None
    return _serialize(record)


@router.put("", response_model=FarmerProfileResponseSchema)
@router.post("", response_model=FarmerProfileResponseSchema)
def upsert_farmer_profile(
    payload: FarmerProfileUpsertSchema,
    db: Session = Depends(get_db),
) -> FarmerProfileResponseSchema:
    record = db.get(FarmerProfileModel, 1)
    if record is None:
        record = FarmerProfileModel(
            id=1,
            name=payload.name.strip(),
            mobile_number=payload.mobileNumber.strip(),
            preferred_language=payload.preferredLanguage.strip() or "en",
            village=payload.village.strip(),
            district=payload.district.strip(),
        )
        db.add(record)
    else:
        record.name = payload.name.strip()
        record.mobile_number = payload.mobileNumber.strip()
        record.preferred_language = payload.preferredLanguage.strip() or "en"
        record.village = payload.village.strip()
        record.district = payload.district.strip()

    db.commit()
    db.refresh(record)
    return _serialize(record)
