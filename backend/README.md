# EARTHWORM 2.0 — FastAPI Irrigation Backend

Modular Python FastAPI backend powering the EARTHWORM 2.0 Irrigation Module.

## Features
- **Supabase PostgreSQL Persistence:** SQLAlchemy 2.0 + `psycopg[binary]` (`sslmode=require`, PgBouncer Transaction Pooler safe). See `app/db/schema.sql` for explicit PostgreSQL DDL.
- **Live Open-Meteo Weather API:** Fetches real-time temperature, humidity, wind, 24h precipitation, and 4-day forecast for each farm parcel's coordinates.
- **Copernicus Sentinel-2 Spectral Pipeline:** Computes `NDVI = (B08 - B04) / (B08 + B04)`, `NDMI = (B08 - B11) / (B08 + B11)`, and `CIR (B08, B04, B03)` using NumPy.
- **Strict Provenance Labelling:** When Copernicus credentials are not set in `backend/.env`, serves clearly labelled `DEMONSTRATION DATA` (`isDemoData: true`, `dataSource: "DEMONSTRATION_FALLBACK"`) and never presents demo data as live satellite observations.

## Setup

```powershell
cd c:\Users\Delwyn\Desktop\Hackathon\backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
copy .env.example .env
```

Edit `backend/.env` with your Supabase PostgreSQL `DATABASE_URL` (and optional Copernicus CDSE `COPERNICUS_CLIENT_ID` / `COPERNICUS_CLIENT_SECRET`). Never commit `backend/.env`.

## Run Server

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

- Health check: `http://localhost:8000/health`
- Interactive Swagger docs: `http://localhost:8000/docs`

## Run Tests

```powershell
.\.venv\Scripts\python.exe -m pytest -v
```
