from app.services.indices_pipeline import compute_spectral_indices


def test_ndvi_and_ndmi_exact_formulas():
    # NDVI = (0.534 - 0.066) / (0.534 + 0.066) = 0.468 / 0.600 = 0.78
    # NDMI = (0.534 - 0.125) / (0.534 + 0.125) = 0.409 / 0.659 = 0.62
    result = compute_spectral_indices(
        b03_green=0.088,
        b04_red=0.066,
        b08_nir=0.534,
        b11_swir=0.125,
    )
    assert result.ndvi_value == 0.78
    assert result.ndvi_status == "Vigorous"
    assert result.ndvi_percent == 78
    assert result.ndmi_value == 0.62
    assert result.ndmi_status == "Adequate"
    assert result.ndmi_percent == 62
    assert 0 <= result.cir_percent <= 100


def test_zero_reflectance_does_not_divide_by_zero():
    result = compute_spectral_indices(
        b03_green=0.0, b04_red=0.0, b08_nir=0.0, b11_swir=0.0
    )
    assert result.ndvi_value == 0.0
    assert result.ndmi_value == 0.0
    assert result.ndvi_percent == 0
    assert result.ndmi_percent == 0


def test_low_moisture_classification():
    # Low NIR vs SWIR -> negative NDMI
    result = compute_spectral_indices(
        b03_green=0.12, b04_red=0.18, b08_nir=0.22, b11_swir=0.35
    )
    assert result.ndmi_value < 0
    assert result.ndmi_status == "Moisture Deficit"
