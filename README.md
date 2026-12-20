# ECOShakti — Smart Microgrid & Solar Energy Management System

ECOShakti is a full-stack solar microgrid monitoring, battery management, and hardware-twin telemetry platform. Because physical IoT sensors are not yet attached, the backend includes a continuous **physics-based Hardware Twin Simulator** that models diurnal solar irradiance, dual PV strings, thermal derating, LiFePO₄ battery charge/discharge dynamics, smart appliance load coupling, and selectable fault scenarios.

---

## Key Capabilities

* **Live Telemetry Streaming (SSE):** Real-time updates pushed over Server-Sent Events using single-use, short-lived stream tickets.
* **Physics-Based Hardware Twin:**
  * 4.0 kWp dual-string Solar PV array + 5 kVA Hybrid Inverter + 10 kWh LiFePO₄ Battery (BESS) + 230V/50Hz Grid.
  * Weather presets (`Clear Sky`, `Partly Cloudy`, `Monsoon Overcast`, `Heatwave Derating`), simulation speed (`1x`–`1200x`), and time-of-day jumps.
  * Live fault injection for demos (`PV String Degradation`, `Inverter Over-Temperature`, `Phantom Load Spike`, `Battery BMS Current Limit`, `Utility Grid Outage / Islanding`).
* **Smart Appliance Control:** Persistent CRUD appliance list coupled directly to live load & battery C-rate, with `Essential` vs. `Sheddable` outage protection.
* **7-Day History & Financial/Carbon Analytics:** Physics-generated daily summaries, net-metered tariff savings (INR ₹), and CO₂ avoided (kg).
* **Security & Zero-Config Persistence:**
  * JWT authentication (`HS256`, issuer/audience checks), `bcryptjs` (cost 12) password hashing, HTTP security headers, strict CORS, and rate limiting.
  * Embedded parameterized SQLite (`node:sqlite`) works offline out of the box, with automatic MongoDB support when `MONGO_URI` is set in `server/.env`.

---

## Running Locally

### 1. Backend Setup (`server/`)
```powershell
cd server
npm install
# Copy .env.example to .env and set a random JWT_SECRET (32+ chars)
npm start
```
The API runs on `http://localhost:5000`. A demo operator account is seeded automatically in development (`demo@ecoshakti.local` / `EcoDemo2026!`) and can be accessed via the **Demo Operator Login** button on the login page.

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
# Backend unit & API integration tests
cd server
npm test

# Frontend component tests
cd client
$env:CI="true"; npm test -- --watchAll=false
```
