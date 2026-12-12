import re
from dataclasses import dataclass


@dataclass(frozen=True)
class ParsedSoilValues:
    nitrogen_kg_ha: float | None
    phosphorus_kg_ha: float | None
    potassium_kg_ha: float | None
    soil_ph: float | None
    detected_fields: list[str]
    missing_fields: list[str]


def _extract_first_float(
    text: str, patterns: list[str], min_val: float, max_val: float
) -> float | None:
    for pattern in patterns:
        match = re.search(pattern, text, flags=re.IGNORECASE)
        if match:
            try:
                val = float(match.group(1))
                if min_val <= val <= max_val:
                    return round(val, 2)
            except (ValueError, IndexError):
                continue
    return None


def parse_soil_health_card_text(raw_text: str) -> ParsedSoilValues:
    """
    Extract available N, P, K (kg/ha) and pH values from Soil Health Card OCR text.
    Never invents or defaults missing values; any value not clearly detected remains None.
    """
    cleaned = re.sub(r"[ \t]+", " ", raw_text or "")

    n_val = _extract_first_float(
        cleaned,
        [
            r"(?:available\s+)?nitrogen\s*(?:\(\s*n\s*\))?\s*[:=\-]?\s*(\d+(?:\.\d+)?)",
            r"\bn\s*[:=\-]\s*(\d+(?:\.\d+)?)\s*(?:kg\s*/?\s*ha|kg)?",
        ],
        min_val=0.0,
        max_val=5000.0,
    )
    p_val = _extract_first_float(
        cleaned,
        [
            r"(?:available\s+)?phosphor(?:us|ous)\s*(?:\(\s*p\s*\))?\s*[:=\-]?\s*(\d+(?:\.\d+)?)",
            r"\bp\s*[:=\-]\s*(\d+(?:\.\d+)?)\s*(?:kg\s*/?\s*ha|kg)?",
        ],
        min_val=0.0,
        max_val=1000.0,
    )
    k_val = _extract_first_float(
        cleaned,
        [
            r"(?:available\s+)?potassium\s*(?:\(\s*k\s*\))?\s*[:=\-]?\s*(\d+(?:\.\d+)?)",
            r"\bk\s*[:=\-]\s*(\d+(?:\.\d+)?)\s*(?:kg\s*/?\s*ha|kg)?",
        ],
        min_val=0.0,
        max_val=5000.0,
    )
    ph_val = _extract_first_float(
        cleaned,
        [
            r"(?:soil\s+)?p\s*h\s*(?:value)?\s*[:=\-]?\s*(\d+(?:\.\d+)?)",
        ],
        min_val=2.0,
        max_val=12.0,
    )

    detected: list[str] = []
    missing: list[str] = []
    for label, value in [
        ("Nitrogen (N)", n_val),
        ("Phosphorus (P)", p_val),
        ("Potassium (K)", k_val),
        ("Soil pH", ph_val),
    ]:
        if value is not None:
            detected.append(label)
        else:
            missing.append(label)

    return ParsedSoilValues(
        nitrogen_kg_ha=n_val,
        phosphorus_kg_ha=p_val,
        potassium_kg_ha=k_val,
        soil_ph=ph_val,
        detected_fields=detected,
        missing_fields=missing,
    )
