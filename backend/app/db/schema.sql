-- =============================================================================
-- EARTHWORM 2.0 — Supabase PostgreSQL Schema
-- Optional manual DDL for Supabase SQL Editor (tables are also auto-created on
-- FastAPI startup via SQLAlchemy Base.metadata.create_all).
-- =============================================================================

CREATE TABLE IF NOT EXISTS field_parcels (
    id VARCHAR(64) PRIMARY KEY,
    estate_name VARCHAR(160) NOT NULL,
    sector_name VARCHAR(120) NOT NULL,
    area_hectares DOUBLE PRECISION NOT NULL,
    crop_type VARCHAR(120) NOT NULL,
    crop_variety VARCHAR(160) NOT NULL,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    coordinates_label VARCHAR(120) NOT NULL,
    sowing_date VARCHAR(64) NOT NULL,
    growth_stage VARCHAR(120) NOT NULL,
    basic_details TEXT NOT NULL DEFAULT '',
    polygon_points JSONB NOT NULL DEFAULT '[]'::jsonb,
    nodes_count INTEGER NOT NULL DEFAULT 4,
    map_image_url TEXT NOT NULL DEFAULT '',
    soil_moisture_root_zone DOUBLE PRECISION NOT NULL DEFAULT 28.4,
    soil_moisture_delta VARCHAR(80) NOT NULL DEFAULT '+2.1% from yesterday',
    daily_water_allocation_liters INTEGER NOT NULL DEFAULT 4200,
    water_quota_remaining_percent INTEGER NOT NULL DEFAULT 65,
    active_valve VARCHAR(32) NOT NULL DEFAULT 'STANDBY',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS satellite_observations (
    id SERIAL PRIMARY KEY,
    field_id VARCHAR(64) NOT NULL REFERENCES field_parcels(id) ON DELETE CASCADE,
    pass_date VARCHAR(64) NOT NULL,
    cloud_cover DOUBLE PRECISION NOT NULL,
    b03_green DOUBLE PRECISION NOT NULL,
    b04_red DOUBLE PRECISION NOT NULL,
    b08_nir DOUBLE PRECISION NOT NULL,
    b11_swir DOUBLE PRECISION NOT NULL,
    ndvi_value DOUBLE PRECISION NOT NULL,
    ndvi_status VARCHAR(64) NOT NULL,
    ndvi_percent INTEGER NOT NULL,
    ndvi_trend JSONB NOT NULL DEFAULT '[]'::jsonb,
    ndmi_value DOUBLE PRECISION NOT NULL,
    ndmi_status VARCHAR(64) NOT NULL,
    ndmi_percent INTEGER NOT NULL,
    ndmi_trend JSONB NOT NULL DEFAULT '[]'::jsonb,
    cir_status VARCHAR(64) NOT NULL,
    cir_percent INTEGER NOT NULL,
    is_demo_data BOOLEAN NOT NULL DEFAULT TRUE,
    data_source VARCHAR(64) NOT NULL DEFAULT 'DEMONSTRATION_FALLBACK',
    data_label VARCHAR(120) NOT NULL DEFAULT 'DEMONSTRATION DATA',
    captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_satellite_observations_field_id
    ON satellite_observations(field_id);

CREATE TABLE IF NOT EXISTS irrigation_advisories (
    id SERIAL PRIMARY KEY,
    field_id VARCHAR(64) NOT NULL REFERENCES field_parcels(id) ON DELETE CASCADE,
    farmer_name VARCHAR(160) NOT NULL DEFAULT '',
    observation_id INTEGER REFERENCES satellite_observations(id) ON DELETE SET NULL,
    previous_observation_id INTEGER REFERENCES satellite_observations(id) ON DELETE SET NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'Good',
    title VARCHAR(160) NOT NULL,
    summary TEXT NOT NULL,
    why_generated TEXT NOT NULL DEFAULT '',
    recommendation TEXT NOT NULL,
    data_considered JSONB NOT NULL DEFAULT '[]'::jsonb,
    limitations TEXT NOT NULL DEFAULT '',
    condition_fingerprint VARCHAR(128) NOT NULL DEFAULT '',
    sms_status VARCHAR(64) NOT NULL DEFAULT 'NOT_CONFIGURED',
    storage_mode VARCHAR(64) NOT NULL DEFAULT '',
    is_demo_data BOOLEAN NOT NULL DEFAULT TRUE,
    data_source VARCHAR(64) NOT NULL DEFAULT 'DEMONSTRATION_FALLBACK',
    acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
    acknowledged_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_irrigation_advisories_field_id
    ON irrigation_advisories(field_id);

CREATE TABLE IF NOT EXISTS valve_events (
    id SERIAL PRIMARY KEY,
    field_id VARCHAR(64) NOT NULL REFERENCES field_parcels(id) ON DELETE CASCADE,
    valve_state VARCHAR(32) NOT NULL,
    action VARCHAR(64) NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_valve_events_field_id
    ON valve_events(field_id);

CREATE TABLE IF NOT EXISTS notifications (
    id VARCHAR(64) PRIMARY KEY,
    field_id VARCHAR(64),
    advisory_id INTEGER,
    status_level VARCHAR(32) NOT NULL DEFAULT 'Attention',
    title VARCHAR(180) NOT NULL,
    message TEXT NOT NULL,
    category VARCHAR(32) NOT NULL DEFAULT 'satellite',
    timestamp_label VARCHAR(64) NOT NULL DEFAULT 'Just now',
    fingerprint VARCHAR(128) NOT NULL DEFAULT '',
    is_demo_data BOOLEAN NOT NULL DEFAULT FALSE,
    data_source VARCHAR(64) NOT NULL DEFAULT '',
    sms_status VARCHAR(64) NOT NULL DEFAULT 'NOT_CONFIGURED',
    read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS platform_settings (
    id INTEGER PRIMARY KEY DEFAULT 1,
    account_name VARCHAR(180) NOT NULL DEFAULT 'Mandya Agritech Operations Corp',
    agronomist_contact VARCHAR(180) NOT NULL DEFAULT 'Dr. Anand Kumar (+91 98765 43210)',
    refresh_frequency VARCHAR(120) NOT NULL DEFAULT 'Every Sentinel-2 Pass (5 days)',
    preferred_language VARCHAR(16) NOT NULL DEFAULT 'en',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS farmer_profiles (
    id INTEGER PRIMARY KEY DEFAULT 1,
    name VARCHAR(160) NOT NULL,
    mobile_number VARCHAR(32) NOT NULL,
    preferred_language VARCHAR(16) NOT NULL DEFAULT 'en',
    village VARCHAR(120) NOT NULL,
    district VARCHAR(120) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS soil_reports (
    id SERIAL PRIMARY KEY,
    field_id VARCHAR(64),
    farmer_name VARCHAR(160) NOT NULL DEFAULT '',
    crop_type VARCHAR(120) NOT NULL,
    source_method VARCHAR(32) NOT NULL DEFAULT 'manual',
    nitrogen_kg_ha DOUBLE PRECISION,
    phosphorus_kg_ha DOUBLE PRECISION,
    potassium_kg_ha DOUBLE PRECISION,
    soil_ph DOUBLE PRECISION,
    report_filename VARCHAR(240),
    raw_ocr_text TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_soil_reports_field_id
    ON soil_reports(field_id);

CREATE TABLE IF NOT EXISTS residue_listings (
    id SERIAL PRIMARY KEY,
    farmer_name VARCHAR(160) NOT NULL,
    mobile_number VARCHAR(32) NOT NULL,
    village VARCHAR(120) NOT NULL,
    district VARCHAR(120) NOT NULL,
    crop_type VARCHAR(120) NOT NULL,
    quantity_tonnes DOUBLE PRECISION NOT NULL,
    preferred_reuse VARCHAR(120) NOT NULL DEFAULT 'Mulching / Composting / Reuse',
    notes TEXT NOT NULL DEFAULT '',
    status VARCHAR(32) NOT NULL DEFAULT 'AVAILABLE',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_residue_listings_district
    ON residue_listings(district);

CREATE TABLE IF NOT EXISTS residue_connections (
    id SERIAL PRIMARY KEY,
    listing_id INTEGER NOT NULL REFERENCES residue_listings(id) ON DELETE CASCADE,
    requester_name VARCHAR(160) NOT NULL,
    requester_mobile VARCHAR(32) NOT NULL,
    requester_village VARCHAR(120) NOT NULL DEFAULT '',
    intended_use VARCHAR(120) NOT NULL,
    message TEXT NOT NULL DEFAULT '',
    status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_residue_connections_listing_id
    ON residue_connections(listing_id);
