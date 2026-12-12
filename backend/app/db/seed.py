from sqlalchemy.orm import Session

from app.db.models import (
    FieldParcelModel,
    NotificationModel,
    PlatformSettingsModel,
    SatelliteObservationModel,
)
from app.services.indices_pipeline import compute_spectral_indices

SENTINEL_MAP_URL = (
    "https://lh3.googleusercontent.com/aida-public/"
    "AB6AXuBJ0N5gWHRnksNR58hlXCnjB7KeoXDTI8Z8pFGy1V6EDo_ceLuB5sxpiympeal7lPeE5QYhvchlcpS9B41ONW7ZRF6jSPUF7aa8TLx_MCl-8jxBBb2wXlKJKe2KUjsBKI00W8mQfAwkjDnuw4ScfvpxfSmGfH8gdT6ahfcDl-RwOSf4tjYO9WvK24ZC8F8nl6wT6VtVJ8zlBPXrFhX_k2E4S0y_ECuAtTgBeBKsk242"
)
DASHBOARD_MAP_URL = (
    "https://lh3.googleusercontent.com/aida-public/"
    "AB6AXuDXJqQrNUlyzEX9TAgZDTxJFJ4Nm5B3DouIheiHQnEJbnk6Cog91kwQhTS5zbmW220uIuzROqSscb_G2iQKiFODvkn6FgA7dIdRZBZPXFO1SSPDYYDWLlrjAsvdOq2rmC1SM7C-MmAtZ3pZG9M7JmsrSztLDf7F2vZn3hXVWbdM5CYES4Rdi7v4hz9dJ7vzY6RRMZd73EhODGaodwr6klz9Wxy2KMhPeOSSEcFHuhiv"
)


def seed_initial_data(db: Session) -> None:
    """Idempotently seed baseline demonstration parcels, observations, alerts, and settings."""
    if db.query(PlatformSettingsModel).count() == 0:
        db.add(
            PlatformSettingsModel(
                id=1,
                account_name="Mandya Agritech Operations Corp",
                agronomist_contact="Dr. Anand Kumar (+91 98765 43210)",
                refresh_frequency="Every Sentinel-2 Pass (5 days)",
                preferred_language="en",
            )
        )

    if db.query(FieldParcelModel).count() == 0:
        mandya = FieldParcelModel(
            id="mandya-a4",
            estate_name="Mandya Agro-Estate",
            sector_name="Sector A-4",
            area_hectares=14.2,
            crop_type="Paddy (Samba)",
            crop_variety="Paddy (Samba - Co 86032)",
            latitude=12.5244,
            longitude=76.8950,
            coordinates_label="12.5244° N, 76.8950° E",
            sowing_date="Aug 12, 2023",
            growth_stage="Panicle Initiation",
            basic_details="Canal-fed alluvial loam paddy plot (demonstration parcel).",
            polygon_points=[
                {"lat": 12.5256, "lng": 76.8935},
                {"lat": 12.5258, "lng": 76.8968},
                {"lat": 12.5232, "lng": 76.8966},
                {"lat": 12.5230, "lng": 76.8933},
            ],
            nodes_count=4,
            map_image_url=SENTINEL_MAP_URL,
            soil_moisture_root_zone=28.4,
            soil_moisture_delta="+2.1% from yesterday",
            daily_water_allocation_liters=4200,
            water_quota_remaining_percent=65,
            active_valve="STANDBY",
        )
        cauvery = FieldParcelModel(
            id="cauvery-b",
            estate_name="Cauvery Valley Farms",
            sector_name="Plot B",
            area_hectares=8.5,
            crop_type="Sugarcane",
            crop_variety="Sugarcane (Co 86032)",
            latitude=12.4812,
            longitude=76.9124,
            coordinates_label="12.4812° N, 76.9124° E",
            sowing_date="Jul 04, 2023",
            growth_stage="Grand Growth",
            basic_details="Red loam sugarcane block near Cauvery canal (demonstration parcel).",
            polygon_points=[
                {"lat": 12.4823, "lng": 76.9110},
                {"lat": 12.4824, "lng": 76.9138},
                {"lat": 12.4801, "lng": 76.9136},
                {"lat": 12.4800, "lng": 76.9108},
            ],
            nodes_count=4,
            map_image_url=DASHBOARD_MAP_URL,
            soil_moisture_root_zone=24.8,
            soil_moisture_delta="-1.4% from yesterday",
            daily_water_allocation_liters=2950,
            water_quota_remaining_percent=48,
            active_valve="STANDBY",
        )
        db.add_all([mandya, cauvery])
        db.flush()

        # Run real spectral math on baseline demonstration reflectance samples
        # Mandya: B08=0.534, B04=0.066 -> NDVI=0.78; B11=0.125 -> NDMI=0.62
        mandya_idx = compute_spectral_indices(
            b03_green=0.088, b04_red=0.066, b08_nir=0.534, b11_swir=0.125
        )
        db.add(
            SatelliteObservationModel(
                field_id="mandya-a4",
                pass_date="Oct 24, 2023",
                cloud_cover=1.2,
                b03_green=0.088,
                b04_red=0.066,
                b08_nir=0.534,
                b11_swir=0.125,
                ndvi_value=mandya_idx.ndvi_value,
                ndvi_status=mandya_idx.ndvi_status,
                ndvi_percent=mandya_idx.ndvi_percent,
                ndvi_trend=[50, 66, 75, 100, 83, 100],
                ndmi_value=mandya_idx.ndmi_value,
                ndmi_status=mandya_idx.ndmi_status,
                ndmi_percent=mandya_idx.ndmi_percent,
                ndmi_trend=[66, 60, 75, 80, 100, 80],
                cir_status=mandya_idx.cir_status,
                cir_percent=mandya_idx.cir_percent,
                is_demo_data=True,
                data_source="DEMONSTRATION_FALLBACK",
                data_label="DEMONSTRATION DATA",
            )
        )

        # Cauvery: B08=0.470, B04=0.080 -> NDVI=0.71; B11=0.140 -> NDMI=0.54
        cauvery_idx = compute_spectral_indices(
            b03_green=0.095, b04_red=0.080, b08_nir=0.470, b11_swir=0.140
        )
        db.add(
            SatelliteObservationModel(
                field_id="cauvery-b",
                pass_date="Oct 24, 2023",
                cloud_cover=2.1,
                b03_green=0.095,
                b04_red=0.080,
                b08_nir=0.470,
                b11_swir=0.140,
                ndvi_value=cauvery_idx.ndvi_value,
                ndvi_status=cauvery_idx.ndvi_status,
                ndvi_percent=cauvery_idx.ndvi_percent,
                ndvi_trend=[48, 56, 65, 72, 70, 76],
                ndmi_value=cauvery_idx.ndmi_value,
                ndmi_status=cauvery_idx.ndmi_status,
                ndmi_percent=cauvery_idx.ndmi_percent,
                ndmi_trend=[70, 64, 58, 55, 52, 54],
                cir_status=cauvery_idx.cir_status,
                cir_percent=cauvery_idx.cir_percent,
                is_demo_data=True,
                data_source="DEMONSTRATION_FALLBACK",
                data_label="DEMONSTRATION DATA",
            )
        )

    if db.query(NotificationModel).count() == 0:
        db.add_all(
            [
                NotificationModel(
                    id="notif-1",
                    title="Vegetation Index Update: Sector A-4",
                    message=(
                        "NDVI stable at 0.78 following baseline observation "
                        "(DEMONSTRATION DATA until Copernicus credentials are configured)."
                    ),
                    category="satellite",
                    timestamp_label="25 mins ago",
                    read=False,
                ),
                NotificationModel(
                    id="notif-2",
                    title="Soil Moisture Threshold Reached",
                    message=(
                        "Sector A-4 root-zone moisture at 28.4%. Review satellite "
                        "indicators and Open-Meteo rainfall forecast before scheduling irrigation."
                    ),
                    category="irrigation",
                    timestamp_label="42 mins ago",
                    read=False,
                ),
                NotificationModel(
                    id="notif-3",
                    title="Open-Meteo Weather Service Ready",
                    message=(
                        "Live weather forecasts enabled per field centroid via Open-Meteo API."
                    ),
                    category="system",
                    timestamp_label="3 hours ago",
                    read=True,
                ),
            ]
        )

    db.commit()
