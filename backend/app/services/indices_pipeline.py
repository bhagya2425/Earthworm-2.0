from dataclasses import dataclass

import numpy as np


@dataclass(frozen=True)
class SpectralIndicesResult:
    ndvi_value: float
    ndvi_status: str
    ndvi_percent: int
    ndmi_value: float
    ndmi_status: str
    ndmi_percent: int
    cir_status: str
    cir_percent: int


def _safe_normalized_difference(band_a: float, band_b: float) -> float:
    """Compute (A - B) / (A + B) safely using NumPy and clamp to [-1.0, 1.0]."""
    a = np.float64(band_a)
    b = np.float64(band_b)
    denom = a + b
    if np.isclose(denom, 0.0):
        return 0.0
    val = float(np.clip((a - b) / denom, -1.0, 1.0))
    return round(val, 2)


def classify_ndvi(ndvi: float) -> str:
    if ndvi >= 0.72:
        return "Vigorous"
    if ndvi >= 0.55:
        return "Healthy"
    if ndvi >= 0.35:
        return "Moderate"
    return "Sparse / Stressed"


def classify_ndmi(ndmi: float) -> str:
    if ndmi >= 0.55:
        return "Adequate"
    if ndmi >= 0.30:
        return "Moderate"
    if ndmi >= 0.10:
        return "Low Canopy Moisture"
    return "Moisture Deficit"


def classify_cir(cir_percent: int) -> str:
    if cir_percent >= 80:
        return "Vigorous"
    if cir_percent >= 65:
        return "Active Biomass"
    if cir_percent >= 45:
        return "Moderate Canopy"
    return "Low Biomass"


def compute_spectral_indices(
    b03_green: float,
    b04_red: float,
    b08_nir: float,
    b11_swir: float,
) -> SpectralIndicesResult:
    """
    Compute Sentinel-2 Level-2A agronomic spectral indices:
      - NDVI = (B08 - B04) / (B08 + B04)
      - NDMI = (B08 - B11) / (B08 + B11)  [Canopy moisture-related; NOT direct soil moisture]
      - CIR composite proxy from B08 (NIR), B04 (Red), B03 (Green)
    """
    ndvi = _safe_normalized_difference(b08_nir, b04_red)
    ndmi = _safe_normalized_difference(b08_nir, b11_swir)

    ndvi_percent = int(np.clip(round(max(ndvi, 0.0) * 100), 0, 100))
    ndmi_percent = int(np.clip(round(max(ndmi, 0.0) * 100), 0, 100))

    # CIR false-colour biomass reflectance index emphasizing NIR dominance over Red & Green
    cir_denom = max(float(b08_nir + b04_red + b03_green), 1e-6)
    cir_ratio = float(np.clip((b08_nir / cir_denom) * 1.12, 0.0, 1.0))
    cir_percent = int(round(cir_ratio * 100))

    return SpectralIndicesResult(
        ndvi_value=ndvi,
        ndvi_status=classify_ndvi(ndvi),
        ndvi_percent=ndvi_percent,
        ndmi_value=ndmi,
        ndmi_status=classify_ndmi(ndmi),
        ndmi_percent=ndmi_percent,
        cir_status=classify_cir(cir_percent),
        cir_percent=cir_percent,
    )
