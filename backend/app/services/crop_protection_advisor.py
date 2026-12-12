from dataclasses import dataclass
from datetime import datetime, timezone
from typing import List, Literal

from app.schemas.feedback import AlertItemSchema, FeedbackStatus


@dataclass(frozen=True)
class CropProtectionAnalysisResult:
    analysis_state: Literal["pending", "completed", "unavailable"]
    status: FeedbackStatus
    title: str
    explanation: str
    recommendation: str
    alerts: List[AlertItemSchema]
    limitations: str
    data_source: str
    analyzed_at: str
    image_clarity: Literal["clear", "unclear"]
    confidence_note: str
    possible_issues: List[str]
    ipm_steps: List[str]


def analyze_crop_visual_metrics(
    crop_type: str,
    green_percent: float,
    yellow_percent: float,
    brown_dark_percent: float,
    pale_percent: float,
    brightness: float,
    sharpness_score: float,
    width: int,
    height: int,
) -> CropProtectionAnalysisResult:
    """
    Rule-based visual symptom screening from client-computed leaf image quality and colour ratios.
    - Detects unclear photos (too dark, overexposed, low resolution, blurry, or no plant foliage).
    - Never claims confirmed disease identification or prescribes chemical pesticides.
    """
    now_iso = datetime.now(timezone.utc).isoformat()
    crop = (crop_type or "crop").strip() or "crop"
    data_source = "ON_DEVICE_VISUAL_SCREENING"

    clarity_problems: list[str] = []
    if width < 120 or height < 120:
        clarity_problems.append("Image resolution is too small to inspect leaf details.")
    if brightness < 42:
        clarity_problems.append("Photo is too dark or taken in heavy shadow.")
    elif brightness > 228:
        clarity_problems.append("Photo is overexposed with bright glare.")
    if sharpness_score < 6.0:
        clarity_problems.append("Photo appears blurry or out of focus.")
    if (green_percent + yellow_percent + brown_dark_percent) < 12:
        clarity_problems.append("No clear crop leaf or plant foliage was detected in the frame.")

    if clarity_problems:
        return CropProtectionAnalysisResult(
            analysis_state="unavailable",
            status="Attention",
            title="Image Unclear — Please Take a Clearer Crop Photo",
            explanation=" ".join(clarity_problems),
            recommendation=(
                f"Hold your camera 15–25 cm from a single affected {crop} leaf in natural daylight, "
                "tap to focus clearly, and upload a sharper photo."
            ),
            alerts=[
                AlertItemSchema(
                    level="Attention",
                    message="Visual symptom check could not complete because the uploaded photo is unclear.",
                )
            ],
            limitations=(
                "Basic visual screening requires a focused, well-lit close-up of the affected leaf. "
                "No AI pathology model is active."
            ),
            data_source=data_source,
            analyzed_at=now_iso,
            image_clarity="unclear",
            confidence_note="Unavailable (image clarity check failed).",
            possible_issues=[],
            ipm_steps=[
                "Retake the photo in bright, indirect daylight without camera shake.",
                "Place one affected leaf against a plain background so spots or yellowing are clearly visible.",
            ],
        )

    alerts: list[AlertItemSchema] = []
    possible_issues: list[str] = []
    highlights: list[str] = []
    status: FeedbackStatus = "Good"

    if brown_dark_percent >= 22:
        highlights.append("prominent brown/dark spots")
        status = "Action Suggested"
        alerts.append(
            AlertItemSchema(
                level="Action Suggested",
                message=f"Significant brown/dark patches ({brown_dark_percent:.0f}%) visible on the {crop} photo.",
            )
        )
        possible_issues.append(
            "Visible brown or dark patches may be linked to fungal/bacterial leaf spot, blight, sun-scorch, or caterpillar feeding."
        )
    elif brown_dark_percent >= 14:
        highlights.append("scattered brown/dark spots")
        if status == "Good":
            status = "Attention"
        alerts.append(
            AlertItemSchema(
                level="Attention",
                message=f"Moderate brown/dark spotting ({brown_dark_percent:.0f}%) observed — monitor whether spots spread.",
            )
        )
        possible_issues.append(
            "Early brown spots can arise from leaf-spot fungi, minor insect damage, or weather scorching."
        )

    if yellow_percent >= 22:
        highlights.append("noticeable leaf yellowing")
        status = "Action Suggested"
        alerts.append(
            AlertItemSchema(
                level="Action Suggested",
                message=f"Marked yellowing ({yellow_percent:.0f}%) visible — check nutrients, drainage, and leaf undersides.",
            )
        )
        possible_issues.append(
            "Widespread leaf yellowing (chlorosis) is often linked to nitrogen/iron deficiency, waterlogging, or sucking pests (aphids, jassids, whiteflies)."
        )
    elif yellow_percent >= 14:
        highlights.append("mild yellowing")
        if status == "Good":
            status = "Attention"
        alerts.append(
            AlertItemSchema(
                level="Attention",
                message=f"Mild yellowing ({yellow_percent:.0f}%) visible on foliage.",
            )
        )
        possible_issues.append(
            "Mild leaf yellowing can indicate early nutrient imbalance, mild moisture stress, or early sap-sucking insects."
        )

    if pale_percent >= 20:
        highlights.append("pale/whitish patches")
        if status == "Good":
            status = "Attention"
        alerts.append(
            AlertItemSchema(
                level="Attention",
                message=f"Pale/whitish surface patches ({pale_percent:.0f}%) detected — check for powdery coating or mites.",
            )
        )
        possible_issues.append(
            "Pale or whitish leaf patches may indicate powdery mildew, mite feeding, or surface dust/glare."
        )

    if not possible_issues:
        possible_issues.append(
            f"Foliage colour in this {crop} photo looks mostly green ({green_percent:.0f}%), though early pests often hide on leaf undersides or stems."
        )

    if status == "Action Suggested":
        title = f"Visible Leaf Stress Detected ({crop})"
        explanation = f"Visual screening detected {', '.join(highlights)} on the uploaded {crop} image."
        recommendation = (
            "Inspect 5–10 neighbouring plants today, remove isolated heavily damaged leaves, and share this "
            "photo with your local Krishi Vigyan Kendra (KVK) or Agriculture Officer for confirmed diagnosis "
            "before applying any treatment."
        )
    elif status == "Attention":
        title = f"Mild Visible Symptoms to Monitor ({crop})"
        explanation = f"Visual screening noticed {', '.join(highlights)} on the uploaded {crop} image."
        recommendation = (
            "Check leaf undersides early tomorrow morning for insects or spreading spots, and apply safe "
            "preventive IPM steps below."
        )
    else:
        title = f"Foliage Looks Mostly Green ({crop})"
        explanation = f"No strong discolouration or dark spotting stands out in this {crop} photo (green canopy {green_percent:.0f}%)."
        recommendation = (
            "Continue weekly field scouting (especially leaf undersides) and keep field bunds clean of host weeds."
        )

    ipm_steps = [
        "Inspect the underside of affected and nearby leaves early in the morning for insects, webs, or egg clusters.",
        "Carefully remove and dispose of isolated heavily spotted or curled leaves away from the field.",
        "Avoid evening overhead watering when leaf spots or whitish patches are present so leaves dry quickly.",
        "Use safe Integrated Pest Management (IPM) practices first: yellow sticky traps, neem-based botanical spray if mild sucking pests are seen, and protecting beneficial insects (ladybugs, spiders).",
        "Always confirm the exact pest or disease with a local KVK / Agriculture Officer before purchasing any plant protection product.",
    ]

    return CropProtectionAnalysisResult(
        analysis_state="completed",
        status=status,
        title=title,
        explanation=explanation,
        recommendation=recommendation,
        alerts=alerts,
        limitations=(
            "Screening only — measures visible leaf colour ratios on-device. An AI plant-disease "
            "identification model is not connected, so this is NOT a confirmed disease diagnosis and "
            "never prescribes chemical pesticides."
        ),
        data_source=data_source,
        analyzed_at=now_iso,
        image_clarity="clear",
        confidence_note="Low-confidence visual colour screening (non-AI; confirm with KVK / agronomist).",
        possible_issues=possible_issues,
        ipm_steps=ipm_steps,
    )
