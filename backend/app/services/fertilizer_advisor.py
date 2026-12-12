from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Dict, List, Literal, Optional, Tuple

from app.schemas.feedback import AlertItemSchema, FeedbackStatus


@dataclass(frozen=True)
class CropSoilReference:
    crop_label: str
    n_range: Tuple[float, float]
    p_range: Tuple[float, float]
    k_range: Tuple[float, float]
    ph_range: Tuple[float, float]
    crop_note: str


# Crop-specific agronomic reference ranges (kg/ha available N, P, K & ideal soil pH)
CROP_SOIL_REFERENCES: Dict[str, CropSoilReference] = {
    "paddy": CropSoilReference(
        crop_label="Paddy",
        n_range=(280.0, 560.0),
        p_range=(11.0, 25.0),
        k_range=(120.0, 280.0),
        ph_range=(5.5, 7.2),
        crop_note="Paddy performs best in slightly acidic to neutral soil with split nitrogen doses across tillering and panicle initiation.",
    ),
    "sugarcane": CropSoilReference(
        crop_label="Sugarcane",
        n_range=(300.0, 600.0),
        p_range=(14.0, 30.0),
        k_range=(150.0, 320.0),
        ph_range=(6.2, 7.8),
        crop_note="Sugarcane has higher potassium and organic-matter demand during grand growth.",
    ),
    "maize": CropSoilReference(
        crop_label="Maize",
        n_range=(280.0, 560.0),
        p_range=(12.0, 26.0),
        k_range=(130.0, 280.0),
        ph_range=(5.8, 7.5),
        crop_note="Maize responds well to basal phosphorus and split nitrogen at knee-high and tasseling stages.",
    ),
    "wheat": CropSoilReference(
        crop_label="Wheat",
        n_range=(280.0, 560.0),
        p_range=(12.0, 25.0),
        k_range=(118.0, 280.0),
        ph_range=(6.0, 7.8),
        crop_note="Wheat benefits from balanced basal P/K and split nitrogen timed with crown-root irrigation.",
    ),
    "cotton": CropSoilReference(
        crop_label="Cotton",
        n_range=(260.0, 520.0),
        p_range=(11.0, 24.0),
        k_range=(140.0, 300.0),
        ph_range=(6.0, 8.0),
        crop_note="Avoid excess nitrogen in cotton, which encourages excessive leafy growth and bollworm pressure.",
    ),
    "ragi": CropSoilReference(
        crop_label="Ragi (Finger Millet)",
        n_range=(240.0, 480.0),
        p_range=(10.0, 22.0),
        k_range=(110.0, 250.0),
        ph_range=(5.5, 7.5),
        crop_note="Ragi thrives with farmyard manure/compost and modest balanced mineral support.",
    ),
    "groundnut": CropSoilReference(
        crop_label="Groundnut",
        n_range=(220.0, 450.0),
        p_range=(12.0, 25.0),
        k_range=(120.0, 260.0),
        ph_range=(6.0, 7.2),
        crop_note="As a legume, groundnut fixes atmospheric nitrogen; focus on phosphorus, calcium/gypsum at pegging, and neutral pH.",
    ),
    "turmeric": CropSoilReference(
        crop_label="Turmeric",
        n_range=(280.0, 560.0),
        p_range=(14.0, 28.0),
        k_range=(150.0, 320.0),
        ph_range=(5.5, 7.2),
        crop_note="Turmeric benefits strongly from organic mulch, compost, and adequate potassium for rhizome development.",
    ),
    "banana": CropSoilReference(
        crop_label="Banana",
        n_range=(300.0, 600.0),
        p_range=(14.0, 28.0),
        k_range=(180.0, 360.0),
        ph_range=(6.0, 7.5),
        crop_note="Banana requires steady potassium and organic matter for healthy bunch filling.",
    ),
    "vegetables": CropSoilReference(
        crop_label="Vegetables",
        n_range=(280.0, 560.0),
        p_range=(14.0, 28.0),
        k_range=(140.0, 300.0),
        ph_range=(6.0, 7.2),
        crop_note="Most vegetable crops thrive in well-composted neutral soil with regular small nutrient splits.",
    ),
}

DEFAULT_SOIL_REFERENCE = CropSoilReference(
    crop_label="General Field Crop",
    n_range=(280.0, 560.0),
    p_range=(11.0, 25.0),
    k_range=(118.0, 280.0),
    ph_range=(6.0, 7.5),
    crop_note="Standard Indian Soil Health Card medium reference ranges applied.",
)


def resolve_crop_reference(crop_name: str) -> CropSoilReference:
    lower = (crop_name or "").strip().lower()
    for key, ref in CROP_SOIL_REFERENCES.items():
        if key in lower:
            return ref
    return DEFAULT_SOIL_REFERENCE


def _classify_range(val: float, low: float, high: float) -> Literal["Low", "Optimal", "High"]:
    if val < low:
        return "Low"
    if val > high:
        return "High"
    return "Optimal"


@dataclass(frozen=True)
class NutrientFeedback:
    symbol: str
    label: str
    value: Optional[float]
    unit: str
    level: Literal["Low", "Optimal", "High", "Missing"]
    reference_range: str
    guidance: str


@dataclass(frozen=True)
class FertilizerAnalysisResult:
    analysis_state: Literal["pending", "completed", "unavailable"]
    status: FeedbackStatus
    title: str
    explanation: str
    recommendation: str
    alerts: List[AlertItemSchema]
    limitations: str
    data_source: str
    analyzed_at: str
    crop_reference_used: str
    missing_fields: List[str]
    nutrients: List[NutrientFeedback]
    ph_status: Optional[str]


def analyze_soil_nutrients(
    crop_type: str,
    nitrogen_kg_ha: Optional[float],
    phosphorus_kg_ha: Optional[float],
    potassium_kg_ha: Optional[float],
    soil_ph: Optional[float],
    source_method: str = "manual",
) -> FertilizerAnalysisResult:
    """
    Rule-based crop-specific fertilizer guidance engine.
    - Never invents missing soil values.
    - Never outputs unsupported bag/kg fertilizer prescriptions.
    """
    now_iso = datetime.now(timezone.utc).isoformat()
    ref = resolve_crop_reference(crop_type)
    display_crop = crop_type.strip() or ref.crop_label

    source_map = {
        "ocr": "SOIL_HEALTH_CARD_OCR",
        "manual": "MANUAL_SOIL_ENTRY",
        "previous": "SUPABASE_PREVIOUS_REPORT",
    }
    data_source = source_map.get(source_method, "MANUAL_SOIL_ENTRY")

    missing_fields: list[str] = []
    if nitrogen_kg_ha is None:
        missing_fields.append("Nitrogen (N)")
    if phosphorus_kg_ha is None:
        missing_fields.append("Phosphorus (P)")
    if potassium_kg_ha is None:
        missing_fields.append("Potassium (K)")
    if soil_ph is None:
        missing_fields.append("Soil pH")

    if len(missing_fields) == 4:
        return FertilizerAnalysisResult(
            analysis_state="unavailable",
            status="Attention",
            title="Soil Data Needed Before Fertilizer Guidance",
            explanation="No N, P, K, or pH measurements were provided or detected.",
            recommendation=(
                "Upload a clear Soil Health Card photo, enter available values manually, or load "
                "a previously saved soil report before applying fertilizer."
            ),
            alerts=[
                AlertItemSchema(
                    level="Attention",
                    message="All four soil parameters (N, P, K, pH) are currently missing.",
                )
            ],
            limitations="Missing soil values are never invented. Exact fertilizer dosages require a local soil test and KVK recommendation.",
            data_source=data_source,
            analyzed_at=now_iso,
            crop_reference_used=ref.crop_label,
            missing_fields=missing_fields,
            nutrients=[],
            ph_status=None,
        )

    alerts: list[AlertItemSchema] = []
    nutrients: list[NutrientFeedback] = []
    action_count = 0
    attention_count = 0

    # Nitrogen
    if nitrogen_kg_ha is not None:
        lvl = _classify_range(nitrogen_kg_ha, ref.n_range[0], ref.n_range[1])
        if lvl == "Low":
            action_count += 1
            alerts.append(
                AlertItemSchema(
                    level="Action Suggested",
                    message=f"Nitrogen ({nitrogen_kg_ha} kg/ha) is below the {ref.crop_label} target range ({ref.n_range[0]:.0f}–{ref.n_range[1]:.0f} kg/ha).",
                )
            )
            guidance = (
                f"Support {display_crop} with organic compost/green manure and split nitrogen applications "
                "matched to growth stages rather than a single heavy urea dose."
            )
        elif lvl == "High":
            attention_count += 1
            alerts.append(
                AlertItemSchema(
                    level="Attention",
                    message=f"Nitrogen ({nitrogen_kg_ha} kg/ha) is above the {ref.crop_label} range — avoid excess urea.",
                )
            )
            guidance = "Reduce or skip extra nitrogen top-dressing this cycle to avoid lodging, pest attraction, and groundwater leaching."
        else:
            guidance = f"Nitrogen is within the healthy {ref.crop_label} range. Maintain balanced split applications."
        nutrients.append(
            NutrientFeedback(
                symbol="N",
                label="Nitrogen (N)",
                value=nitrogen_kg_ha,
                unit="kg/ha",
                level=lvl,
                reference_range=f"{ref.n_range[0]:.0f}–{ref.n_range[1]:.0f} kg/ha",
                guidance=guidance,
            )
        )
    else:
        nutrients.append(
            NutrientFeedback(
                symbol="N",
                label="Nitrogen (N)",
                value=None,
                unit="kg/ha",
                level="Missing",
                reference_range=f"{ref.n_range[0]:.0f}–{ref.n_range[1]:.0f} kg/ha",
                guidance="Not provided — no nitrogen adjustment assumed.",
            )
        )

    # Phosphorus
    if phosphorus_kg_ha is not None:
        lvl = _classify_range(phosphorus_kg_ha, ref.p_range[0], ref.p_range[1])
        if lvl == "Low":
            action_count += 1
            alerts.append(
                AlertItemSchema(
                    level="Action Suggested",
                    message=f"Phosphorus ({phosphorus_kg_ha} kg/ha) is below the {ref.crop_label} target range ({ref.p_range[0]:.0f}–{ref.p_range[1]:.0f} kg/ha).",
                )
            )
            guidance = "Apply phosphorus near the root zone during sowing/basal preparation, ideally alongside Phosphate Solubilising Bacteria (PSB) and compost."
        elif lvl == "High":
            attention_count += 1
            alerts.append(
                AlertItemSchema(
                    level="Attention",
                    message=f"Phosphorus ({phosphorus_kg_ha} kg/ha) is already high — avoid extra DAP/SSP.",
                )
            )
            guidance = "Avoid heavy phosphatic fertilizers this season; rely on organic matter and soil microbes."
        else:
            guidance = f"Phosphorus is optimal for {display_crop}; only minimal maintenance support is needed if advised locally."
        nutrients.append(
            NutrientFeedback(
                symbol="P",
                label="Phosphorus (P)",
                value=phosphorus_kg_ha,
                unit="kg/ha",
                level=lvl,
                reference_range=f"{ref.p_range[0]:.0f}–{ref.p_range[1]:.0f} kg/ha",
                guidance=guidance,
            )
        )
    else:
        nutrients.append(
            NutrientFeedback(
                symbol="P",
                label="Phosphorus (P)",
                value=None,
                unit="kg/ha",
                level="Missing",
                reference_range=f"{ref.p_range[0]:.0f}–{ref.p_range[1]:.0f} kg/ha",
                guidance="Not provided — no phosphorus adjustment assumed.",
            )
        )

    # Potassium
    if potassium_kg_ha is not None:
        lvl = _classify_range(potassium_kg_ha, ref.k_range[0], ref.k_range[1])
        if lvl == "Low":
            action_count += 1
            alerts.append(
                AlertItemSchema(
                    level="Action Suggested",
                    message=f"Potassium ({potassium_kg_ha} kg/ha) is below the {ref.crop_label} target range ({ref.k_range[0]:.0f}–{ref.k_range[1]:.0f} kg/ha).",
                )
            )
            guidance = f"Include potassium support and return crop residue/mulch to strengthen {display_crop} grain filling and drought resilience."
        elif lvl == "High":
            attention_count += 1
            alerts.append(
                AlertItemSchema(
                    level="Attention",
                    message=f"Potassium ({potassium_kg_ha} kg/ha) is above range — extra potash is generally unnecessary.",
                )
            )
            guidance = "Skip extra potash (MOP) this season and retain natural crop residues."
        else:
            guidance = f"Potassium is adequate for {display_crop}; keep cycling crop residues and compost."
        nutrients.append(
            NutrientFeedback(
                symbol="K",
                label="Potassium (K)",
                value=potassium_kg_ha,
                unit="kg/ha",
                level=lvl,
                reference_range=f"{ref.k_range[0]:.0f}–{ref.k_range[1]:.0f} kg/ha",
                guidance=guidance,
            )
        )
    else:
        nutrients.append(
            NutrientFeedback(
                symbol="K",
                label="Potassium (K)",
                value=None,
                unit="kg/ha",
                level="Missing",
                reference_range=f"{ref.k_range[0]:.0f}–{ref.k_range[1]:.0f} kg/ha",
                guidance="Not provided — no potassium adjustment assumed.",
            )
        )

    # Soil pH
    ph_status: Optional[str] = None
    if soil_ph is not None:
        if soil_ph < ref.ph_range[0]:
            action_count += 1
            ph_status = f"Acidic for {ref.crop_label} (pH {soil_ph:.1f}; ideal {ref.ph_range[0]:.1f}–{ref.ph_range[1]:.1f})"
            alerts.append(
                AlertItemSchema(
                    level="Action Suggested",
                    message=f"Soil pH ({soil_ph:.1f}) is acidic for {ref.crop_label}. Acidic soil reduces nutrient uptake.",
                )
            )
        elif soil_ph > ref.ph_range[1]:
            action_count += 1
            ph_status = f"Alkaline for {ref.crop_label} (pH {soil_ph:.1f}; ideal {ref.ph_range[0]:.1f}–{ref.ph_range[1]:.1f})"
            alerts.append(
                AlertItemSchema(
                    level="Action Suggested",
                    message=f"Soil pH ({soil_ph:.1f}) is alkaline for {ref.crop_label}. Check with a local soil lab for organic matter/gypsum correction.",
                )
            )
        else:
            ph_status = f"Ideal for {ref.crop_label} (pH {soil_ph:.1f}; target {ref.ph_range[0]:.1f}–{ref.ph_range[1]:.1f})"

    if missing_fields:
        attention_count += 1
        alerts.append(
            AlertItemSchema(
                level="Attention",
                message=f"Missing soil values ({', '.join(missing_fields)}) were not invented and are excluded from recommendations.",
            )
        )

    overall_status: FeedbackStatus
    if action_count > 0:
        overall_status = "Action Suggested"
        title = f"Nutrient / pH Attention Needed for {display_crop}"
    elif attention_count > 0:
        overall_status = "Attention"
        title = f"Review Soil Balance & Missing Data for {display_crop}"
    else:
        overall_status = "Good"
        title = f"Available Soil Values Look Balanced for {display_crop}"

    provided_count = 4 - len(missing_fields)
    explanation = (
        f"Evaluated {provided_count} of 4 soil parameters against {ref.crop_label} reference ranges. "
        f"{ref.crop_note}"
    )
    recommendation = (
        "Combine well-decomposed compost or farmyard manure with targeted nutrient management, "
        "avoid applying fertilizer before heavy rainfall, and confirm exact per-acre bag quantities "
        "with your local Krishi Vigyan Kendra (KVK) or Agriculture Officer."
    )
    limitations = (
        "Rule-based interpretation using crop-specific Soil Health Card reference ranges. "
        "Exact fertilizer bag quantities (kg/acre) are intentionally not calculated without "
        "complete soil texture, micronutrient assay, and local KVK dosage tables."
    )

    return FertilizerAnalysisResult(
        analysis_state="completed",
        status=overall_status,
        title=title,
        explanation=explanation,
        recommendation=recommendation,
        alerts=alerts,
        limitations=limitations,
        data_source=data_source,
        analyzed_at=now_iso,
        crop_reference_used=ref.crop_label,
        missing_fields=missing_fields,
        nutrients=nutrients,
        ph_status=ph_status,
    )
