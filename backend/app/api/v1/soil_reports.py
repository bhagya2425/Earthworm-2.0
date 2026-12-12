from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.db.models import SoilReportModel
from app.schemas.fertilizer import (
    NutrientFeedbackSchema,
    SoilAnalyzeRequestSchema,
    SoilAnalyzeResponseSchema,
    SoilOcrParseRequestSchema,
    SoilOcrParseResponseSchema,
    SoilReportCreateSchema,
    SoilReportResponseSchema,
)
from app.services.fertilizer_advisor import analyze_soil_nutrients
from app.services.i18n_messages import localize_soil_analysis
from app.services.soil_ocr_parser import parse_soil_health_card_text

router = APIRouter(prefix="/soil-reports", tags=["Fertilizer & Soil Reports"])


def _serialize_report(model: SoilReportModel) -> SoilReportResponseSchema:
    return SoilReportResponseSchema(
        id=model.id,
        fieldId=model.field_id,
        farmerName=model.farmer_name,
        cropType=model.crop_type,
        sourceMethod=model.source_method,
        nitrogenKgHa=model.nitrogen_kg_ha,
        phosphorusKgHa=model.phosphorus_kg_ha,
        potassiumKgHa=model.potassium_kg_ha,
        soilPh=model.soil_ph,
        reportFilename=model.report_filename,
        createdAt=model.created_at.isoformat(),
    )


@router.post("/parse-text", response_model=SoilOcrParseResponseSchema)
def parse_ocr_text(payload: SoilOcrParseRequestSchema) -> SoilOcrParseResponseSchema:
    parsed = parse_soil_health_card_text(payload.text)
    return SoilOcrParseResponseSchema(
        nitrogenKgHa=parsed.nitrogen_kg_ha,
        phosphorusKgHa=parsed.phosphorus_kg_ha,
        potassiumKgHa=parsed.potassium_kg_ha,
        soilPh=parsed.soil_ph,
        detectedFields=parsed.detected_fields,
        missingFields=parsed.missing_fields,
    )


@router.post("/analyze", response_model=SoilAnalyzeResponseSchema)
def analyze_soil_report(
    payload: SoilAnalyzeRequestSchema,
) -> SoilAnalyzeResponseSchema:
    result = analyze_soil_nutrients(
        crop_type=payload.cropType,
        nitrogen_kg_ha=payload.nitrogenKgHa,
        phosphorus_kg_ha=payload.phosphorusKgHa,
        potassium_kg_ha=payload.potassiumKgHa,
        soil_ph=payload.soilPh,
        source_method=payload.sourceMethod,
    )
    response = SoilAnalyzeResponseSchema(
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
        cropReferenceUsed=result.crop_reference_used,
        missingFields=result.missing_fields,
        nutrients=[
            NutrientFeedbackSchema(
                symbol=n.symbol,
                label=n.label,
                value=n.value,
                unit=n.unit,
                level=n.level,
                referenceRange=n.reference_range,
                guidance=n.guidance,
            )
            for n in result.nutrients
        ],
        phStatus=result.ph_status,
    )
    return localize_soil_analysis(response, payload.language, payload.cropType)


@router.get("/latest", response_model=SoilReportResponseSchema | None)
def get_latest_soil_report(
    field_id: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> SoilReportResponseSchema | None:
    query = db.query(SoilReportModel)
    if field_id:
        report = (
            query.filter(SoilReportModel.field_id == field_id)
            .order_by(SoilReportModel.id.desc())
            .first()
        )
        if report:
            return _serialize_report(report)

    latest = query.order_by(SoilReportModel.id.desc()).first()
    if not latest:
        return None
    return _serialize_report(latest)


@router.post(
    "",
    response_model=SoilReportResponseSchema,
    status_code=status.HTTP_201_CREATED,
)
def create_soil_report(
    payload: SoilReportCreateSchema, db: Session = Depends(get_db)
) -> SoilReportResponseSchema:
    if (
        payload.nitrogenKgHa is None
        and payload.phosphorusKgHa is None
        and payload.potassiumKgHa is None
        and payload.soilPh is None
    ):
        raise HTTPException(
            status_code=400,
            detail="Provide at least one soil measurement (N, P, K, or pH) before saving.",
        )

    record = SoilReportModel(
        field_id=payload.fieldId,
        farmer_name=payload.farmerName.strip(),
        crop_type=payload.cropType.strip(),
        source_method=payload.sourceMethod,
        nitrogen_kg_ha=payload.nitrogenKgHa,
        phosphorus_kg_ha=payload.phosphorusKgHa,
        potassium_kg_ha=payload.potassiumKgHa,
        soil_ph=payload.soilPh,
        report_filename=payload.reportFilename,
        raw_ocr_text=payload.rawOcrText,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return _serialize_report(record)
