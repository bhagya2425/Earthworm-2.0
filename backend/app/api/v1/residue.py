from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.db.models import ResidueConnectionModel, ResidueListingModel
from app.schemas.residue import (
    ResidueAdvisoryRequestSchema,
    ResidueAdvisoryResponseSchema,
    ResidueConnectionCreateSchema,
    ResidueConnectionResponseSchema,
    ResidueConnectionStatusUpdateSchema,
    ResidueListingCreateSchema,
    ResidueListingResponseSchema,
    ResidueSuggestionSchema,
)
from app.services.i18n_messages import localize_residue_advisory
from app.services.residue_advisor import generate_residue_advisory

router = APIRouter(prefix="/residue", tags=["Crop Residue Sharing"])


def _serialize_connection(
    model: ResidueConnectionModel,
) -> ResidueConnectionResponseSchema:
    return ResidueConnectionResponseSchema(
        id=model.id,
        listingId=model.listing_id,
        requesterName=model.requester_name,
        requesterMobile=model.requester_mobile,
        requesterVillage=model.requester_village,
        intendedUse=model.intended_use,
        message=model.message,
        status=model.status,
        createdAt=model.created_at.isoformat(),
    )


def _serialize_listing(
    model: ResidueListingModel,
) -> ResidueListingResponseSchema:
    return ResidueListingResponseSchema(
        id=model.id,
        farmerName=model.farmer_name,
        mobileNumber=model.mobile_number,
        village=model.village,
        district=model.district,
        cropType=model.crop_type,
        quantityTonnes=model.quantity_tonnes,
        preferredReuse=model.preferred_reuse,
        notes=model.notes,
        status=model.status,
        createdAt=model.created_at.isoformat(),
        connections=[
            _serialize_connection(c)
            for c in sorted(model.connections, key=lambda x: x.id, reverse=True)
        ],
    )


@router.get("/listings", response_model=list[ResidueListingResponseSchema])
def list_residue_listings(
    district: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[ResidueListingResponseSchema]:
    query = db.query(ResidueListingModel).order_by(ResidueListingModel.id.desc())
    rows = query.all()
    if district and district.strip():
        target = district.strip().lower()
        # Sort matching district listings first without hiding other registered listings
        rows.sort(
            key=lambda r: (0 if r.district.strip().lower() == target else 1, -r.id)
        )
    return [_serialize_listing(row) for row in rows]


@router.post(
    "/listings",
    response_model=ResidueListingResponseSchema,
    status_code=status.HTTP_201_CREATED,
)
def create_residue_listing(
    payload: ResidueListingCreateSchema, db: Session = Depends(get_db)
) -> ResidueListingResponseSchema:
    listing = ResidueListingModel(
        farmer_name=payload.farmerName.strip(),
        mobile_number=payload.mobileNumber.strip(),
        village=payload.village.strip(),
        district=payload.district.strip(),
        crop_type=payload.cropType.strip(),
        quantity_tonnes=round(payload.quantityTonnes, 2),
        preferred_reuse=payload.preferredReuse.strip(),
        notes=payload.notes.strip(),
        status="AVAILABLE",
    )
    db.add(listing)
    db.commit()
    db.refresh(listing)
    return _serialize_listing(listing)


@router.post(
    "/listings/{listing_id}/connect",
    response_model=ResidueConnectionResponseSchema,
    status_code=status.HTTP_201_CREATED,
)
def connect_to_residue_listing(
    listing_id: int,
    payload: ResidueConnectionCreateSchema,
    db: Session = Depends(get_db),
) -> ResidueConnectionResponseSchema:
    listing = db.get(ResidueListingModel, listing_id)
    if not listing:
        raise HTTPException(status_code=404, detail="Residue listing not found.")

    connection = ResidueConnectionModel(
        listing_id=listing.id,
        requester_name=payload.requesterName.strip(),
        requester_mobile=payload.requesterMobile.strip(),
        requester_village=payload.requesterVillage.strip(),
        intended_use=payload.intendedUse.strip(),
        message=payload.message.strip(),
        status="PENDING",
    )
    db.add(connection)
    db.commit()
    db.refresh(connection)
    return _serialize_connection(connection)


@router.patch(
    "/connections/{connection_id}",
    response_model=ResidueConnectionResponseSchema,
)
def update_residue_connection_status(
    connection_id: int,
    payload: ResidueConnectionStatusUpdateSchema,
    db: Session = Depends(get_db),
) -> ResidueConnectionResponseSchema:
    connection = db.get(ResidueConnectionModel, connection_id)
    if not connection:
        raise HTTPException(status_code=404, detail="Connection request not found.")
    connection.status = payload.status
    db.commit()
    db.refresh(connection)
    return _serialize_connection(connection)


@router.post("/advisory", response_model=ResidueAdvisoryResponseSchema)
def get_residue_advisory(
    payload: ResidueAdvisoryRequestSchema,
    db: Session = Depends(get_db),
) -> ResidueAdvisoryResponseSchema:
    all_listings = db.query(ResidueListingModel).all()
    district_clean = payload.district.strip().lower()
    nearby_count = (
        sum(1 for l in all_listings if l.district.strip().lower() == district_clean)
        if district_clean
        else len(all_listings)
    )

    pending_incoming = 0
    accepted_count = 0
    mobile_clean = payload.farmerMobile.strip()
    if mobile_clean:
        for listing in all_listings:
            is_owner = listing.mobile_number.strip() == mobile_clean
            for conn in listing.connections:
                is_requester = conn.requester_mobile.strip() == mobile_clean
                if is_owner and conn.status == "PENDING":
                    pending_incoming += 1
                if (is_owner or is_requester) and conn.status == "ACCEPTED":
                    accepted_count += 1

    result = generate_residue_advisory(
        crop_type=payload.cropType,
        quantity_tonnes=payload.quantityTonnes,
        district=payload.district,
        nearby_listing_count=nearby_count,
        pending_incoming_requests=pending_incoming,
        accepted_connections=accepted_count,
    )
    response = ResidueAdvisoryResponseSchema(
        analysisState=result.analysis_state,
        status=result.status,
        title=result.title,
        explanation=result.explanation,
        recommendation=result.recommendation,
        alerts=result.alerts,
        limitations=result.limitations,
        dataSource=result.data_source,
        isDemoData=False,
        analyzedAt=result.analyzed_at,
        suggestions=[
            ResidueSuggestionSchema(
                method=s.method,
                title=s.title,
                detail=s.detail,
                estimatedOutput=s.estimated_output,
            )
            for s in result.suggestions
        ],
    )
    return localize_residue_advisory(
        response, payload.language, payload.cropType, payload.quantityTonnes
    )
