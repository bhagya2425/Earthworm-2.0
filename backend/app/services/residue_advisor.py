from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Dict, List, Literal

from app.schemas.feedback import AlertItemSchema, FeedbackStatus


@dataclass(frozen=True)
class ResidueReuseSuggestion:
    method: str
    title: str
    detail: str
    estimated_output: str


@dataclass(frozen=True)
class ResidueAdvisoryResult:
    analysis_state: Literal["pending", "completed", "unavailable"]
    status: FeedbackStatus
    title: str
    explanation: str
    recommendation: str
    alerts: List[AlertItemSchema]
    limitations: str
    data_source: str
    analyzed_at: str
    suggestions: List[ResidueReuseSuggestion]


CROP_TIPS: Dict[str, tuple[str, str, str]] = {
    "paddy": (
        "Spread chopped paddy straw as surface mulch or incorporate with a Happy Seeder / rotavator and microbial decomposer.",
        "Layer paddy straw with cow dung slurry and moisture in a shaded pit for 60–90 days to make rich organic compost.",
        "Bale clean dry paddy straw for cattle fodder, mushroom beds, or share with nearby dairy/composting farmers.",
    ),
    "sugarcane": (
        "Leave sugarcane trash between ratoon rows as in-situ trash mulch to cut evaporation and suppress weeds.",
        "Shred cane trash and mix with farmyard manure and decomposer culture to produce organic compost.",
        "Share surplus dry trash with nearby livestock keepers, jaggery units, or biomass briquette makers.",
    ),
    "maize": (
        "Chop maize stalks and spread as protective surface mulch to prevent topsoil erosion.",
        "Mix chopped maize stalks with green weeds and animal manure for faster decomposition.",
        "Use or share clean maize stover as nutritious livestock fodder or silage.",
    ),
    "wheat": (
        "Retain standing stubble as mulch to cool topsoil and conserve moisture for the next crop.",
        "Combine wheat straw with cow dung slurry in a compost pit to return organic carbon.",
        "Convert clean straw into dry fodder (bhusa) or share bales with nearby farmers.",
    ),
    "cotton": (
        "Shred cotton stalks finely before incorporating so pests cannot shelter in uncut stems.",
        "Compost shredded cotton stalks with manure and adequate moisture for ~90 days.",
        "Supply chipped woody cotton stalks to local biomass or briquette units instead of burning.",
    ),
}

DEFAULT_TIPS = (
    "Spread chopped crop residue across the soil surface to hold moisture and nourish earthworms.",
    "Mix dry crop residue with green waste and farmyard manure in a compost or vermicompost pit.",
    "Share clean residue with nearby farmers for mulching, livestock fodder, or composting instead of open burning.",
)


def _tips_for_crop(crop_type: str) -> tuple[str, str, str]:
    lower = (crop_type or "").strip().lower()
    for key, tips in CROP_TIPS.items():
        if key in lower:
            return tips
    return DEFAULT_TIPS


def generate_residue_advisory(
    crop_type: str,
    quantity_tonnes: float,
    district: str = "",
    nearby_listing_count: int = 0,
    pending_incoming_requests: int = 0,
    accepted_connections: int = 0,
) -> ResidueAdvisoryResult:
    """
    Rule-based zero-burn crop residue advisor with real community connection alerts.
    """
    now_iso = datetime.now(timezone.utc).isoformat()
    crop = (crop_type or "Crop").strip() or "Crop"
    qty = max(0.0, float(quantity_tonnes))
    mulch_tip, compost_tip, reuse_tip = _tips_for_crop(crop)

    alerts: list[AlertItemSchema] = []
    status: FeedbackStatus = "Good"

    if pending_incoming_requests > 0:
        status = "Action Suggested"
        alerts.append(
            AlertItemSchema(
                level="Action Suggested",
                message=(
                    f"You have {pending_incoming_requests} pending connection request(s) from "
                    "nearby farmers interested in your shared crop residue. Review and accept below."
                ),
            )
        )

    if accepted_connections > 0:
        alerts.append(
            AlertItemSchema(
                level="Good",
                message=(
                    f"{accepted_connections} residue-sharing connection(s) have been accepted. "
                    "Coordinate pickup using the shared mobile number."
                ),
            )
        )

    if qty >= 5.0:
        if status == "Good":
            status = "Attention"
        alerts.append(
            AlertItemSchema(
                level="Attention",
                message=(
                    f"High post-harvest residue volume ({qty:.1f} tonnes of {crop}). "
                    "Plan mulching, baling, or nearby farmer sharing early to avoid open-field burning."
                ),
            )
        )

    mulch_ha = round(qty / 4.5, 1)
    compost_t = round(qty * 0.42, 1)
    bales = int(round(qty * 40))

    suggestions = [
        ResidueReuseSuggestion(
            method="mulching",
            title="In-Situ Mulching",
            detail=mulch_tip,
            estimated_output=f"Covers ~{mulch_ha} Ha of soil surface" if qty > 0 else "Protects soil moisture",
        ),
        ResidueReuseSuggestion(
            method="composting",
            title="Composting / Vermicompost",
            detail=compost_tip,
            estimated_output=f"Yields ~{compost_t} tonnes organic manure" if qty > 0 else "Returns organic nutrients",
        ),
        ResidueReuseSuggestion(
            method="reuse",
            title="Nearby Sharing, Fodder & Baling",
            detail=reuse_tip,
            estimated_output=f"~{bales} dry bales (~25 kg each)" if qty > 0 else "Zero-burn community reuse",
        ),
    ]

    area_note = f" in {district}" if district.strip() else ""
    explanation = (
        f"Prepared zero-burn reuse options for {qty:.1f} tonnes of {crop} residue. "
        f"Currently {nearby_listing_count} real registered residue listing(s) are active{area_note}."
    )
    recommendation = (
        "Avoid open-field burning (which destroys earthworms, soil carbon, and air quality). "
        "Retain part of the residue as surface mulch or compost and share surplus quantities "
        "with nearby registered farmers below."
    )

    return ResidueAdvisoryResult(
        analysis_state="completed" if qty > 0 else "unavailable",
        status=status,
        title=f"Zero-Burn Residue Plan Ready ({crop})",
        explanation=explanation,
        recommendation=recommendation,
        alerts=alerts,
        limitations=(
            "Compost, mulch-area, and bale counts are rule-based agronomic estimates. "
            "Only real farmer listings stored in the database are displayed."
        ),
        data_source="RESIDUE_COMMUNITY_DB_AND_RULES",
        analyzed_at=now_iso,
        suggestions=suggestions,
    )
