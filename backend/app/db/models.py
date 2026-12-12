from datetime import datetime, timezone
from typing import Any, List

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base

# Uses native JSONB on Supabase PostgreSQL and standard JSON in ephemeral test runs
JSONType = JSON().with_variant(JSONB(), "postgresql")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class FieldParcelModel(Base):
    __tablename__ = "field_parcels"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    estate_name: Mapped[str] = mapped_column(String(160), nullable=False)
    sector_name: Mapped[str] = mapped_column(String(120), nullable=False)
    area_hectares: Mapped[float] = mapped_column(Float, nullable=False)
    crop_type: Mapped[str] = mapped_column(String(120), nullable=False)
    crop_variety: Mapped[str] = mapped_column(String(160), nullable=False)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    coordinates_label: Mapped[str] = mapped_column(String(120), nullable=False)
    sowing_date: Mapped[str] = mapped_column(String(64), nullable=False)
    growth_stage: Mapped[str] = mapped_column(String(120), nullable=False)
    basic_details: Mapped[str] = mapped_column(Text, nullable=False, default="")
    polygon_points: Mapped[List[dict[str, Any]]] = mapped_column(
        JSONType, nullable=False, default=list
    )
    nodes_count: Mapped[int] = mapped_column(Integer, nullable=False, default=4)
    map_image_url: Mapped[str] = mapped_column(Text, nullable=False, default="")

    soil_moisture_root_zone: Mapped[float] = mapped_column(Float, nullable=False, default=28.4)
    soil_moisture_delta: Mapped[str] = mapped_column(
        String(80), nullable=False, default="+2.1% from yesterday"
    )
    daily_water_allocation_liters: Mapped[int] = mapped_column(
        Integer, nullable=False, default=4200
    )
    water_quota_remaining_percent: Mapped[int] = mapped_column(
        Integer, nullable=False, default=65
    )
    active_valve: Mapped[str] = mapped_column(String(32), nullable=False, default="STANDBY")

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    observations: Mapped[List["SatelliteObservationModel"]] = relationship(
        back_populates="field", cascade="all, delete-orphan"
    )
    advisories: Mapped[List["IrrigationAdvisoryModel"]] = relationship(
        back_populates="field", cascade="all, delete-orphan"
    )
    valve_events: Mapped[List["ValveEventModel"]] = relationship(
        back_populates="field", cascade="all, delete-orphan"
    )


class SatelliteObservationModel(Base):
    __tablename__ = "satellite_observations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    field_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("field_parcels.id", ondelete="CASCADE"), index=True
    )
    pass_date: Mapped[str] = mapped_column(String(64), nullable=False)
    cloud_cover: Mapped[float] = mapped_column(Float, nullable=False)

    # Sentinel-2 Level-2A reflectance values used in spectral formulas
    b03_green: Mapped[float] = mapped_column(Float, nullable=False)
    b04_red: Mapped[float] = mapped_column(Float, nullable=False)
    b08_nir: Mapped[float] = mapped_column(Float, nullable=False)
    b11_swir: Mapped[float] = mapped_column(Float, nullable=False)

    ndvi_value: Mapped[float] = mapped_column(Float, nullable=False)
    ndvi_status: Mapped[str] = mapped_column(String(64), nullable=False)
    ndvi_percent: Mapped[int] = mapped_column(Integer, nullable=False)
    ndvi_trend: Mapped[List[int]] = mapped_column(JSONType, nullable=False, default=list)

    ndmi_value: Mapped[float] = mapped_column(Float, nullable=False)
    ndmi_status: Mapped[str] = mapped_column(String(64), nullable=False)
    ndmi_percent: Mapped[int] = mapped_column(Integer, nullable=False)
    ndmi_trend: Mapped[List[int]] = mapped_column(JSONType, nullable=False, default=list)

    cir_status: Mapped[str] = mapped_column(String(64), nullable=False)
    cir_percent: Mapped[int] = mapped_column(Integer, nullable=False)

    # Strict provenance metadata (never present demo data as live Sentinel-2)
    is_demo_data: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    data_source: Mapped[str] = mapped_column(
        String(64), nullable=False, default="DEMONSTRATION_FALLBACK"
    )
    data_label: Mapped[str] = mapped_column(
        String(120), nullable=False, default="DEMONSTRATION DATA"
    )
    captured_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )

    field: Mapped["FieldParcelModel"] = relationship(back_populates="observations")


class IrrigationAdvisoryModel(Base):
    __tablename__ = "irrigation_advisories"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    field_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("field_parcels.id", ondelete="CASCADE"), index=True
    )
    farmer_name: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    observation_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("satellite_observations.id", ondelete="SET NULL"), nullable=True
    )
    previous_observation_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("satellite_observations.id", ondelete="SET NULL"), nullable=True
    )
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="Good")
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    why_generated: Mapped[str] = mapped_column(Text, nullable=False, default="")
    recommendation: Mapped[str] = mapped_column(Text, nullable=False)
    data_considered: Mapped[List[str]] = mapped_column(JSONType, nullable=False, default=list)
    limitations: Mapped[str] = mapped_column(Text, nullable=False, default="")
    condition_fingerprint: Mapped[str] = mapped_column(
        String(128), nullable=False, default="", index=True
    )
    sms_status: Mapped[str] = mapped_column(
        String(64), nullable=False, default="NOT_CONFIGURED"
    )
    storage_mode: Mapped[str] = mapped_column(
        String(64), nullable=False, default=""
    )
    is_demo_data: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    data_source: Mapped[str] = mapped_column(
        String(64), nullable=False, default="DEMONSTRATION_FALLBACK"
    )
    acknowledged: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    acknowledged_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )

    field: Mapped["FieldParcelModel"] = relationship(back_populates="advisories")


class ValveEventModel(Base):
    __tablename__ = "valve_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    field_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("field_parcels.id", ondelete="CASCADE"), index=True
    )
    valve_state: Mapped[str] = mapped_column(String(32), nullable=False)
    action: Mapped[str] = mapped_column(String(64), nullable=False)
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )

    field: Mapped["FieldParcelModel"] = relationship(back_populates="valve_events")


class NotificationModel(Base):
    __tablename__ = "notifications"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    field_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    advisory_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    status_level: Mapped[str] = mapped_column(String(32), nullable=False, default="Attention")
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(32), nullable=False, default="satellite")
    timestamp_label: Mapped[str] = mapped_column(String(64), nullable=False, default="Just now")
    fingerprint: Mapped[str] = mapped_column(String(128), nullable=False, default="", index=True)
    is_demo_data: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    data_source: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    sms_status: Mapped[str] = mapped_column(String(64), nullable=False, default="NOT_CONFIGURED")
    read: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )


class PlatformSettingsModel(Base):
    __tablename__ = "platform_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    account_name: Mapped[str] = mapped_column(
        String(180), nullable=False, default="Mandya Agritech Operations Corp"
    )
    agronomist_contact: Mapped[str] = mapped_column(
        String(180), nullable=False, default="Dr. Anand Kumar (+91 98765 43210)"
    )
    refresh_frequency: Mapped[str] = mapped_column(
        String(120), nullable=False, default="Every Sentinel-2 Pass (5 days)"
    )
    preferred_language: Mapped[str] = mapped_column(String(16), nullable=False, default="en")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )


class FarmerProfileModel(Base):
    __tablename__ = "farmer_profiles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    mobile_number: Mapped[str] = mapped_column(String(32), nullable=False)
    preferred_language: Mapped[str] = mapped_column(String(16), nullable=False, default="en")
    village: Mapped[str] = mapped_column(String(120), nullable=False)
    district: Mapped[str] = mapped_column(String(120), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )


class SoilReportModel(Base):
    __tablename__ = "soil_reports"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    field_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    farmer_name: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    crop_type: Mapped[str] = mapped_column(String(120), nullable=False)
    source_method: Mapped[str] = mapped_column(String(32), nullable=False, default="manual")
    nitrogen_kg_ha: Mapped[float | None] = mapped_column(Float, nullable=True)
    phosphorus_kg_ha: Mapped[float | None] = mapped_column(Float, nullable=True)
    potassium_kg_ha: Mapped[float | None] = mapped_column(Float, nullable=True)
    soil_ph: Mapped[float | None] = mapped_column(Float, nullable=True)
    report_filename: Mapped[str | None] = mapped_column(String(240), nullable=True)
    raw_ocr_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )


class ResidueListingModel(Base):
    __tablename__ = "residue_listings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    farmer_name: Mapped[str] = mapped_column(String(160), nullable=False)
    mobile_number: Mapped[str] = mapped_column(String(32), nullable=False)
    village: Mapped[str] = mapped_column(String(120), nullable=False)
    district: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    crop_type: Mapped[str] = mapped_column(String(120), nullable=False)
    quantity_tonnes: Mapped[float] = mapped_column(Float, nullable=False)
    preferred_reuse: Mapped[str] = mapped_column(String(120), nullable=False, default="Mulching / Composting / Reuse")
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="AVAILABLE")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )

    connections: Mapped[List["ResidueConnectionModel"]] = relationship(
        back_populates="listing", cascade="all, delete-orphan"
    )


class ResidueConnectionModel(Base):
    __tablename__ = "residue_connections"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    listing_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("residue_listings.id", ondelete="CASCADE"), index=True
    )
    requester_name: Mapped[str] = mapped_column(String(160), nullable=False)
    requester_mobile: Mapped[str] = mapped_column(String(32), nullable=False)
    requester_village: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    intended_use: Mapped[str] = mapped_column(String(120), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False, default="")
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="PENDING")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )

    listing: Mapped["ResidueListingModel"] = relationship(back_populates="connections")
