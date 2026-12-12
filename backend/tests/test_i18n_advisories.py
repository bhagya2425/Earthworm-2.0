import re

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)

SCRIPT_PATTERNS = {
    "kn": re.compile(r"[\u0C80-\u0CFF]"),
    "hi": re.compile(r"[\u0900-\u097F]"),
    "te": re.compile(r"[\u0C00-\u0C7F]"),
    "ta": re.compile(r"[\u0B80-\u0BFF]"),
}


def test_irrigation_advisory_translates_for_all_supported_languages():
    en_resp = client.get("/api/v1/fields/mandya-a4/irrigation/advisory?lang=en")
    assert en_resp.status_code == 200
    en_data = en_resp.json()

    for lang, pattern in SCRIPT_PATTERNS.items():
        resp = client.get(f"/api/v1/fields/mandya-a4/irrigation/advisory?lang={lang}")
        assert resp.status_code == 200
        data = resp.json()

        # Underlying agricultural calculations & status stay identical
        assert data["status"] == en_data["status"]
        assert (
            data["comparison"]["latestObservation"]["ndviValue"]
            == en_data["comparison"]["latestObservation"]["ndviValue"]
        )
        assert (
            data["comparison"]["latestObservation"]["ndmiValue"]
            == en_data["comparison"]["latestObservation"]["ndmiValue"]
        )
        assert data["isDemoData"] == en_data["isDemoData"]

        # Farmer-facing strings are localized in the target script
        assert pattern.search(data["title"]), f"{lang} title not translated: {data['title']}"
        assert pattern.search(data["summary"]), f"{lang} summary not translated"
        assert pattern.search(data["whyGenerated"]), f"{lang} whyGenerated not translated"
        assert pattern.search(data["recommendation"]), f"{lang} recommendation not translated"
        assert pattern.search(data["limitations"]), f"{lang} limitations not translated"


def test_irrigation_refresh_respects_language_in_request_body():
    resp = client.post(
        "/api/v1/fields/mandya-a4/irrigation/refresh",
        json={"smsConsent": False, "language": "hi"},
    )
    assert resp.status_code == 200
    advisory = resp.json()["advisory"]
    assert SCRIPT_PATTERNS["hi"].search(advisory["title"])
    assert SCRIPT_PATTERNS["hi"].search(advisory["recommendation"])


def test_fertilizer_analysis_translates_without_altering_nutrient_levels():
    base_payload = {
        "cropType": "Paddy",
        "sourceMethod": "manual",
        "nitrogenKgHa": 180.0,
        "phosphorusKgHa": 18.0,
        "potassiumKgHa": None,
        "soilPh": 5.0,
    }
    en_data = client.post(
        "/api/v1/soil-reports/analyze", json={**base_payload, "language": "en"}
    ).json()

    for lang, pattern in SCRIPT_PATTERNS.items():
        resp = client.post(
            "/api/v1/soil-reports/analyze", json={**base_payload, "language": lang}
        )
        assert resp.status_code == 200
        data = resp.json()

        # Underlying rule evaluation must not change
        assert data["status"] == en_data["status"]
        assert [n["level"] for n in data["nutrients"]] == [
            n["level"] for n in en_data["nutrients"]
        ]
        assert data["missingFields"] == en_data["missingFields"]

        # Dynamic messages must be localized
        assert pattern.search(data["title"])
        assert pattern.search(data["explanation"])
        assert pattern.search(data["recommendation"])
        assert all(pattern.search(n["guidance"]) for n in data["nutrients"])


def test_crop_protection_analysis_translates_clear_and_unclear_responses():
    clear_payload = {
        "cropType": "Paddy",
        "greenPercent": 52,
        "yellowPercent": 26,
        "brownDarkPercent": 18,
        "palePercent": 4,
        "brightness": 132.0,
        "sharpnessScore": 15.0,
        "width": 800,
        "height": 600,
        "language": "te",
    }
    clear_resp = client.post("/api/v1/crop-protection/analyze", json=clear_payload)
    assert clear_resp.status_code == 200
    clear_data = clear_resp.json()
    assert clear_data["imageClarity"] == "clear"
    assert clear_data["status"] == "Action Suggested"
    assert SCRIPT_PATTERNS["te"].search(clear_data["title"])
    assert SCRIPT_PATTERNS["te"].search(clear_data["recommendation"])
    assert len(clear_data["ipmSteps"]) > 0
    assert all(SCRIPT_PATTERNS["te"].search(step) for step in clear_data["ipmSteps"])

    unclear_payload = {
        **clear_payload,
        "brightness": 18.0,
        "sharpnessScore": 2.0,
        "language": "ta",
    }
    unclear_resp = client.post("/api/v1/crop-protection/analyze", json=unclear_payload)
    assert unclear_resp.status_code == 200
    unclear_data = unclear_resp.json()
    assert unclear_data["imageClarity"] == "unclear"
    assert SCRIPT_PATTERNS["ta"].search(unclear_data["title"])
    assert SCRIPT_PATTERNS["ta"].search(unclear_data["explanation"])


def test_residue_advisory_translates_and_preserves_numeric_estimates():
    payload = {
        "cropType": "Paddy",
        "quantityTonnes": 6.0,
        "district": "Mandya",
        "farmerMobile": "",
        "language": "kn",
    }
    resp = client.post("/api/v1/residue/advisory", json=payload)
    assert resp.status_code == 200
    data = resp.json()

    assert data["status"] == "Attention"
    assert SCRIPT_PATTERNS["kn"].search(data["title"])
    assert SCRIPT_PATTERNS["kn"].search(data["recommendation"])
    assert len(data["suggestions"]) == 3
    for sug in data["suggestions"]:
        assert SCRIPT_PATTERNS["kn"].search(sug["title"])
        assert SCRIPT_PATTERNS["kn"].search(sug["detail"])
        assert SCRIPT_PATTERNS["kn"].search(sug["estimatedOutput"])

    # Numeric estimate for 6.0 tonnes -> 240 bales (6 * 40) preserved
    reuse_sug = next(s for s in data["suggestions"] if s["method"] == "reuse")
    assert "240" in reuse_sug["estimatedOutput"]
