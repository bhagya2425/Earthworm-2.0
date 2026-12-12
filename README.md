# EARTHWORM 2.0

A farmer-first sustainable agriculture platform built with **React + TypeScript + Vite + Tailwind CSS + Leaflet** and a **Python FastAPI + Supabase PostgreSQL** backend.

---

## Core Agricultural Modules

EARTHWORM 2.0 is focused strictly on four practical farming workflows with full support for **English (`en`)**, **Kannada (`kn`)**, **Hindi (`hi`)**, **Telugu (`te`)**, and **Tamil (`ta`)**:

1. **Sustainable Irrigation Management**
   - First-time farmer onboarding, multi-farm registration, and farm editing.
   - Interactive **Leaflet + OpenStreetMap** map with GPS location, location search, and polygon boundary drawing with geodesic hectare/acre calculation.
   - **Live Open-Meteo Weather** queried per farm's exact coordinates (temperature, humidity, wind, rolling 24-hour rainfall, 4-day Low/High forecast, observation timestamp, timezone, and an expandable live API verification panel).
   - **Sentinel-2 NDVI, NDMI & CIR** visualizations with clear colour scales, acquisition dates, Previous vs Latest comparison, and rule-based irrigation alert generation with Supabase alert history.
2. **Sustainable Fertilizer Management**
   - Three soil data input methods: **Soil Health Card OCR** (`tesseract.js`), **Manual Entry** (N, P, K, pH), and **Use Previous Data** (latest saved Supabase report).
   - Crop-specific nutrient status and responsible fertilizer guidance without inventing missing values.
3. **Sustainable Crop Protection**
   - Single **Upload / Take Photo** leaf check with on-device clarity & colour screening and preventive Integrated Pest Management (IPM) guidance.
4. **Sustainable Crop Residue Management**
   - Zero-burn alternatives (mulching, composting, baling/fodder estimates) and nearby farmer residue sharing with real `PENDING / ACCEPTED / DECLINED` connection requests.

---

## Data Provenance & Transparency

- **Weather:** Live via [Open-Meteo](https://open-meteo.com/) (no API key required). If Open-Meteo is unreachable, the UI displays an explicit error banner instead of presenting placeholder values as live weather.
- **Satellite (Sentinel-2):** Requires `COPERNICUS_CLIENT_ID` and `COPERNICUS_CLIENT_SECRET` in `backend/.env` for live Copernicus Data Space Ecosystem (CDSE) queries. Whenever credentials are not configured, all satellite indices and visualizations are explicitly labelled **`DEMONSTRATION DATA`**.
- **Crop Protection:** Uses on-device visual colour/clarity screening and general IPM guidance; it is not an AI disease diagnosis or pesticide prescription tool.
- **SMS Alerts:** Optional and disabled unless `SMS_PROVIDER_URL` and `SMS_API_KEY` are configured server-side and the farmer consents.

---

## Project Structure

```text
.
├── src/                        # React 18 + TypeScript + Tailwind frontend
│   ├── components/             # Layout, LeafletFarmMap, SpectralVisualizations, AnalysisFeedbackCard
│   ├── i18n/                   # 5-language translation catalogs (en, kn, hi, te, ta)
│   ├── services/api.ts         # Typed FastAPI client
│   ├── utils/                  # Geodesic area/centroid math & irrigation status helpers
│   └── views/                  # Onboarding, Dashboard, and the 4 agricultural feature views
├── tests/                      # Frontend unit tests (node --test) & tests/tsconfig.json
├── backend/                    # Python FastAPI backend
│   ├── app/
│   │   ├── api/v1/             # Modular REST routers (farmer, fields, weather, irrigation, soil, protection, residue, geocode, notifications)
│   │   ├── core/config.py      # Environment settings (backend/.env)
│   │   ├── db/                 # SQLAlchemy models, database engine, schema.sql, supabase_migration.sql
│   │   ├── schemas/            # Pydantic v2 request/response schemas
│   │   └── services/           # Weather, Copernicus Sentinel-2, advisory engine, i18n messages, OCR parser, SMS
│   ├── tests/                  # Automated pytest suite (isolated in-memory DB)
│   ├── .env.example            # Safe backend environment template (placeholders only)
│   └── requirements.txt        # Python dependencies
├── .env.example                # Frontend API base URL template
└── .gitignore
```

---

## Local Setup

### Prerequisites
- **Node.js 20+** and `npm`
- **Python 3.11+**
- A **Supabase PostgreSQL** project (optional for local testing; backend falls back to ephemeral in-memory mode if `DATABASE_URL` is blank)

### 1. Database Migration (Supabase PostgreSQL)
Run [backend/app/db/supabase_migration.sql](backend/app/db/supabase_migration.sql) once in the Supabase SQL Editor to create all 10 tables, foreign keys, indexes, `updated_at` triggers, and `service_role` RLS policies.

### 2. Backend Setup
```bash
cd backend
python -m venv .venv

# Windows PowerShell:
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
copy .env.example .env

# macOS / Linux:
# source .venv/bin/activate && pip install -r requirements.txt && cp .env.example .env
```

Edit `backend/.env` with your private values (never commit `backend/.env`):
- `DATABASE_URL` — Supabase PostgreSQL connection URI
- `SEED_DEMO_DATA=false` — keep `false` for real farmer deployments
- `COPERNICUS_CLIENT_ID` & `COPERNICUS_CLIENT_SECRET` — optional, for live Sentinel-2 data
- `CORS_ORIGINS` — comma-separated frontend origins (e.g., `http://localhost:5173,https://your-app.vercel.app`)

Start the FastAPI backend:
```bash
# Windows PowerShell (from backend/):
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```
- Health check: `http://localhost:8000/health`
- API docs: `http://localhost:8000/docs`

### 3. Frontend Setup
```bash
# From project root:
npm install
# Optional: copy .env.example to .env if pointing to a remote backend URL
npm run dev
```
- Local frontend: `http://localhost:5173`

---

## Verification & Testing

```bash
# Frontend TypeScript checks
npx tsc --noEmit
npx tsc -p tests/tsconfig.json --noEmit

# Frontend unit tests
node --test tests/irrigationStatus.test.ts tests/i18n.test.ts

# Frontend production build
npm run build

# Backend test suite (isolated from live Supabase)
cd backend
.\.venv\Scripts\python.exe -m pytest tests -v
```

---

## Deployment Checklist

1. **Database (Supabase):** Apply `backend/app/db/supabase_migration.sql` and keep `SEED_DEMO_DATA=false`.
2. **Backend (Render / Railway / Fly.io):**
   - Root directory: `backend`
   - Build command: `pip install -r requirements.txt`
   - Start command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - Set environment variables: `DATABASE_URL`, `SEED_DEMO_DATA=false`, `CORS_ORIGINS=https://<your-frontend-domain>`, and optionally `COPERNICUS_CLIENT_ID`, `COPERNICUS_CLIENT_SECRET`, `SMS_PROVIDER_URL`, `SMS_API_KEY`.
3. **Frontend (Vercel / Cloudflare Pages / Netlify):**
   - Build command: `npm run build`
   - Output directory: `dist`
   - Set environment variable: `VITE_API_BASE_URL=https://<your-backend-domain>/api/v1` (never put secret keys in `VITE_*` variables).
