def test_root_endpoint(client):
    resp = client.get("/")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "running"
    assert body["health"] == "/health"
    assert body["docs"] == "/docs"
    assert body["apiBase"] == "/api/v1"


def test_health_endpoint(client):
    resp = client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["databaseConnected"] is True
    assert body["weatherProvider"] == "OPEN_METEO_LIVE"


def test_fields_crud_and_satellite_refresh(client):
    list_resp = client.get("/api/v1/fields")
    assert list_resp.status_code == 200
    fields = list_resp.json()
    assert len(fields) >= 2
    assert fields[0]["id"] == "mandya-a4"
    assert fields[0]["satelliteIsDemoData"] is True
    assert fields[0]["satelliteDataLabel"] == "DEMONSTRATION DATA"
    assert fields[0]["weather"]["weatherSource"] == "OPEN_METEO_LIVE"

    create_resp = client.post(
        "/api/v1/fields",
        json={
            "id": "test-plot-c1",
            "estateName": "Mysuru Test Estate",
            "sectorName": "Sector C-1",
            "areaHectares": 9.6,
            "cropType": "Paddy (Samba)",
            "coordinates": "12.3100° N, 76.6500° E",
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert created["id"] == "test-plot-c1"
    assert created["areaHectares"] == 9.6

    update_resp = client.put(
        "/api/v1/fields/test-plot-c1",
        json={"areaHectares": 10.4, "growthStage": "Flowering"},
    )
    assert update_resp.status_code == 200
    assert update_resp.json()["areaHectares"] == 10.4
    assert update_resp.json()["growthStage"] == "Flowering"

    refresh_resp = client.post("/api/v1/fields/mandya-a4/satellite/refresh")
    assert refresh_resp.status_code == 200
    sat = refresh_resp.json()
    assert sat["isDemoData"] is True
    assert sat["dataSource"] == "DEMONSTRATION_FALLBACK"
    assert sat["dataLabel"] == "DEMONSTRATION DATA"
    assert sat["ndvi"]["value"] == 0.78
    assert sat["ndmi"]["value"] == 0.62


def test_irrigation_advisory_valves_and_export(client):
    adv_resp = client.get("/api/v1/fields/mandya-a4/irrigation/advisory")
    assert adv_resp.status_code == 200
    assert adv_resp.json()["acknowledged"] is False

    ack_resp = client.post("/api/v1/fields/mandya-a4/irrigation/advisory/acknowledge")
    assert ack_resp.status_code == 200
    assert ack_resp.json()["acknowledged"] is True

    valve_resp = client.post(
        "/api/v1/fields/mandya-a4/irrigation/valves",
        json={"command": "VALVE_1"},
    )
    assert valve_resp.status_code == 200
    assert valve_resp.json()["activeValve"] == "VALVE_1"

    stop_resp = client.post(
        "/api/v1/fields/mandya-a4/irrigation/valves",
        json={"command": "EMERGENCY_STOP"},
    )
    assert stop_resp.status_code == 200
    assert stop_resp.json()["activeValve"] == "STANDBY"

    export_resp = client.get("/api/v1/fields/mandya-a4/irrigation/telemetry-export")
    assert export_resp.status_code == 200
    export_data = export_resp.json()
    assert export_data["provenance"]["satelliteIsDemoData"] is True
    assert export_data["sentinel2"]["ndvi"]["formula"] == "(B08 - B04) / (B08 + B04)"
    assert "NOT direct soil moisture" in export_data["sentinel2"]["ndmi"]["note"]


def test_notifications_and_settings(client):
    notifs = client.get("/api/v1/notifications").json()
    assert len(notifs) >= 1

    read_all = client.post("/api/v1/notifications/read-all")
    assert read_all.status_code == 200
    assert all(item["read"] is True for item in read_all.json())

    put_settings = client.put(
        "/api/v1/settings",
        json={
            "accountName": "Mandya Precision Agri Corp",
            "agronomistContact": "Dr. Anand Kumar (+91 98765 43210)",
            "refreshFrequency": "Daily Telemetry Sync",
            "preferredLanguage": "kn",
        },
    )
    assert put_settings.status_code == 200
    assert put_settings.json()["accountName"] == "Mandya Precision Agri Corp"
