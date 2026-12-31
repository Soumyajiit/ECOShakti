# ECOShakti — Smart Microgrid & Solar Energy Management System

ECOShakti is a personalized, full-stack solar microgrid monitoring, battery management, and **weather-aware Digital Twin** platform. Each user gets an isolated account, custom microgrid specifications, real-time telemetry streaming, and actionable energy advisors grounded in **real Indian solar & weather telemetry** (`Grid-India MERIT` + `Open-Meteo` for Bhadla Solar Park, Rajasthan).

## Live Deployments
- **Frontend (Netlify):** https://eco-shakti.netlify.app
- **Backend API (Render + MongoDB Atlas):** https://ecoshakti-8rh9.onrender.com/api/health

---

## Key Capabilities

### 1. Personalized Multi-User Microgrids & Google Sign-In
- **Isolated User Profiles:** Every user has their own site name, location, PV array rating (`kWp`), battery capacity (`kWh`), minimum reserve SoC (`%`), inverter rating (`kVA`), electricity import/export tariffs (`₹/kWh`), appliances, alerts, history, and live simulator instance.
- **Google Account Sign-In (GIS):** Optional one-click **Continue with Google / Sign up with Google** with cryptographic server-side ID token verification (`google-auth-library`), automatic isolated account provisioning, and profile avatar display.
- **Account Management:** Full **Profile & System** settings page with password change verification (`bcryptjs`).

### 2. Smart Energy Advisors (Expandable "Rolling-Rug" Deck)
- **Weather-Aware Predictive Energy Reserve:** Pulls a 48-hour forecast (`wind_gusts_10m`, `precipitation`, `weather_code`, `temperature_2m`, `shortwave_radiation`) to calculate tomorrow's **grid outage risk (%)**, expected solar generation (`kWh`), and recommends a dynamic battery reserve SoC (`10%`–`85%`) with **1-click Apply** directly to the live twin.
- **Outage Survival Runtime Predictor:** Calculates real-time backup duration at current load vs. essential-only load, sunrise survival status, and extra hours gained by shutting off non-essential appliances with **1-click Load Shedding**.
- **Soiling & Rain-Aware Cleaning Advisor:** Detects PV string imbalance / dust losses, estimates daily `₹` revenue impact, and checks upcoming rainfall to recommend **Clean Now**, **Wait for Rain**, **Monitor**, or **Clean**.

### 3. Real Telemetry & Physics-Based Hardware Twin
- **Live Indian Solar Baseline:** Integrates `Grid-India MERIT` national renewable generation and `Open-Meteo` hourly/current satellite irradiance & weather (with `MET Norway` fallback).
- **Isolated Digital Twin Simulator:** Per-user `MicrogridSimulator` modeling dual PV strings, thermal derating, LiFePO₄ battery charge/discharge dynamics, smart appliance load coupling, and selectable fault scenarios (`PV String Degradation`, `Inverter Over-Temperature`, `Phantom Load Spike`, `Battery BMS Current Limit`, `Utility Grid Outage / Islanding`).
- **Live Streaming (SSE):** Real-time updates pushed over Server-Sent Events using single-use, 30-second stream tickets.
- **Smart Appliance Control:** Persistent CRUD appliance list with `Essential` vs. `Sheddable` outage protection and automatic shedding on `grid_outage`.
- **Analytics & History:** 7-day daily summaries, 6-month financial/carbon analytics (`₹` savings, export credits, `kg CO₂` avoided), and formula-safe CSV export.

### 4. Modern UI & Motion
- **Automatic System Light/Dark Theme:** Syncs seamlessly with OS `prefers-color-scheme`, plus a manual header override saved in `localStorage`.
- **Typography & Visual Polish:** `Plus Jakarta Sans` UI font + `JetBrains Mono` (`tabular-nums`) for jitter-free power telemetry, animated Power Flow beams with glowing energy orbs, shimmering battery SoC bar, dark-mode synced Recharts graphs, collapsible demo controls, solar aurora login screen, and `prefers-reduced-motion` accessibility support.

### 5. Security & Dual-Mode Persistence
- **Auth & Hardening:** `HS256` JWT (issuer/audience checks), `bcryptjs` (cost 12), constant-time dummy login comparison (prevents email timing enumeration), rate limiters, strict CORS, CSP, `64kb` body cap, plain-object body guards, prototype-key protection (`Object.hasOwn`), idle simulator eviction (30 min), and Netlify Edge security headers (`client/public/_headers`).
- **Zero-Config Local + Cloud DB:** Uses embedded parameterized SQLite (`node:sqlite` WAL) offline out of the box, and switches seamlessly to **MongoDB / Atlas** (`mongoose`) when `MONGO_URI` is configured.
- **Production Dependency Audit:** **0 vulnerabilities** in `server/`.

---

## Core API Endpoints

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service status, DB mode (`sqlite` / `mongodb`), active microgrids |
| `POST` | `/api/auth/register` / `/api/auth/login` | Account registration & login |
| `GET` / `POST` | `/api/auth/google/config` / `/api/auth/google` | Google Sign-In config & server-side ID token verification |
| `GET` / `PATCH` | `/api/auth/profile` | Read / update user profile, plant specs & tariffs |
| `PATCH` | `/api/auth/password` | Change account password |
| `GET` | `/api/telemetry/snapshot` | Live frame, series, alerts, specs & weather baseline |
| `POST` / `GET` | `/api/telemetry/stream-ticket` / `/api/telemetry/stream` | Single-use ticket & live SSE stream |
| `PATCH` / `POST` | `/api/telemetry/simulator` / `/api/telemetry/simulator/reset` | Update weather, speed, time, faults, or reset twin |
| `GET` / `POST` / `PATCH` / `DELETE` | `/api/appliances` | Per-user smart appliance CRUD |
| `POST` | `/api/appliances/shed-non-essential` | 1-click shed of active non-essential loads |
| `GET` | `/api/analytics/history` / `/api/analytics/economy` | 7-day history & 6-month tariff/CO₂ analytics |
| `GET` | `/api/analytics/reserve-advisory` | Weather-aware outage risk & dynamic battery reserve target |
| `GET` | `/api/analytics/survival-runtime` | Backup duration left & load-shedding gain |
| `GET` | `/api/analytics/cleaning-advisor` | Soiling loss %, ₹/day impact & rain-aware cleaning verdict |

---

## Running Locally

### 1. Backend Setup (`server/`)
```powershell
cd server
npm install
# Copy .env.example to .env and set a random JWT_SECRET (32+ chars)
# Optionally add MONGO_URI and GOOGLE_CLIENT_ID
npm start
```
The API runs on `http://localhost:5000`. A demo operator account is seeded automatically when `SEED_DEMO_USER=true` (`demo@ecoshakti.local` / `EcoDemo2026!`) and can be accessed via **Demo Operator Login**.

### 2. Frontend Setup (`client/`)
In a separate terminal:
```powershell
cd client
npm install
npm start
```
Open `http://localhost:3000` in your browser.

### Single-Server Production Mode
Build the frontend once (`cd client; npm run build`) and run `server/` with `NODE_ENV=production` to serve both the API and React SPA from `http://localhost:5000`.

---

## Automated Tests

```powershell
# Backend unit & API integration tests (29 tests)
cd server
npm test

# Frontend component tests (3 tests)
cd client
$env:CI="true"; npm test -- --watchAll=false
```

---

## Hardware-Ready Roadmap (Next Phases)
- **ESP32 Device Pairing (`/api/device/register` & `/api/device/ingest`):** Plug-and-play provisioning where inverter/BMS registers auto-update user specs and switch the dashboard from Digital Twin mode to **Live Hardware** mode.
- **PWA Installability:** Install ECOShakti to Android, iOS, and Windows home screens directly from Netlify.
- **Per-User Site Coordinates:** Pull local weather forecasts for each user's own city instead of the shared Bhadla reference.
- **ML Outage Risk Model (Phase 2):** Train Logistic Regression / Random Forest / XGBoost on logged weather + real outage events.
