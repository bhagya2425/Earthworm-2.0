from fastapi import APIRouter

from app.schemas.crop_protection import (
    CropProtectionAnalyzeRequestSchema,
    CropProtectionAnalyzeResponseSchema,
)
from app.services.crop_protection_advisor import analyze_crop_visual_metrics
from app.services.i18n_messages import localize_crop_protection

router = APIRouter(prefix="/crop-protection", tags=["Crop Protection"])


@router.post("/analyze", response_model=CropProtectionAnalyzeResponseSchema)
def analyze_crop_image_metrics(
    payload: CropProtectionAnalyzeRequestSchema,
) -> CropProtectionAnalyzeResponseSchema:
    result = analyze_crop_visual_metrics(
        crop_type=payload.cropType,
        green_percent=payload.greenPercent,
        yellow_percent=payload.yellowPercent,
        brown_dark_percent=payload.brownDarkPercent,
        pale_percent=payload.palePercent,
        brightness=payload.brightness,
        sharpness_score=payload.sharpnessScore,
        width=payload.width,
        height=payload.height,
    )
    response = CropProtectionAnalyzeResponseSchema(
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
        imageClarity=result.image_clarity,
        confidenceNote=result.confidence_note,
        possibleIssues=result.possible_issues,
        ipmSteps=result.ipm_steps,
    )
    return localize_crop_protection(response, payload.language, payload.cropType)
