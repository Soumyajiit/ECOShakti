import React from 'react';
import { ShieldCheck, Cpu, BatteryCharging, Radio, Database } from 'lucide-react';

export default function ArchitectureView({ specs }) {
  return (
    <div className="arch-container">
      <h2 className="page-title">System Architecture & Hardware Twin</h2>
      <p className="arch-intro">
        ECOShakti is a full-stack Smart Microgrid Monitoring & Energy Management Platform designed for residential and small-commercial solar + BESS installations. Before physical IoT sensor deployment (ESP32/Modbus-TCP), a physics-driven Digital Twin models real-time PV generation, battery dynamics, smart loads, and hardware faults.
      </p>

      <div className="arch-grid">
        <div className="card arch-card">
          <div className="arch-card-head">
            <Cpu size={20} className="text-orange" />
            <h3>Simulated Plant Specifications</h3>
          </div>
          <ul className="arch-list">
            <li><strong>PV Array:</strong> {specs?.pvRatedWatts || 4000} Wp dual-string rooftop array (2 × 2.0 kWp MPPT strings)</li>
            <li><strong>Hybrid Inverter:</strong> {specs?.inverterRatedVA || 5000} VA bidirectional grid-tied + islanded backup</li>
            <li><strong>Battery Storage:</strong> {(specs?.batteryCapacityWh || 10000) / 1000} kWh 48V LiFePO₄ BESS (10% DoD reserve)</li>
            <li><strong>Grid Interface:</strong> {specs?.gridNominalV || 230} V AC · {specs?.gridNominalHz || 50} Hz net-metered</li>
          </ul>
        </div>

        <div className="card arch-card">
          <div className="arch-card-head">
            <Radio size={20} className="text-blue" />
            <h3>Telemetry & Fault Pipeline</h3>
          </div>
          <ul className="arch-list">
            <li><strong>Streaming:</strong> Server-Sent Events (SSE) with single-use 30s stream tickets</li>
            <li><strong>Physics Tick:</strong> Diurnal solar elevation, cloud transients, thermal PV derating (-0.4%/°C)</li>
            <li><strong>Fault Injection:</strong> PV string soiling, inverter over-temp throttling, BMS limits, load spikes, and grid islanding</li>
            <li><strong>Load Coupling:</strong> Smart appliance toggles dynamically alter load, C-rate, and grid import/export</li>
          </ul>
        </div>

        <div className="card arch-card">
          <div className="arch-card-head">
            <ShieldCheck size={20} className="text-green" />
            <h3>Security Hardening</h3>
          </div>
          <ul className="arch-list">
            <li><strong>Authentication:</strong> HS256 JWT with issuer/audience validation + bcrypt (cost 12) password hashing</li>
            <li><strong>API Defense:</strong> Sliding-window rate limiters, 64 KB JSON body cap, strict CORS allowlist</li>
            <li><strong>HTTP Headers:</strong> CSP, `X-Frame-Options: DENY`, `nosniff`, and sanitized error responses</li>
            <li><strong>Input Safety:</strong> Server-side validation on all auth, appliance, and calibration endpoints</li>
          </ul>
        </div>

        <div className="card arch-card">
          <div className="arch-card-head">
            <Database size={20} className="text-amber" />
            <h3>Persistence & Hardware Readiness</h3>
          </div>
          <ul className="arch-list">
            <li><strong>Zero-Config Storage:</strong> Embedded parameterized SQLite (`node:sqlite`) for offline evaluation reliability</li>
            <li><strong>Cloud Option:</strong> Automatic MongoDB/Mongoose backend switch when `MONGO_URI` is configured</li>
            <li><strong>Hardware Swap Path:</strong> Physical ESP32/MQTT nodes can post directly to telemetry ingestion without changing UI components</li>
          </ul>
        </div>
      </div>

      <div className="card arch-note">
        <BatteryCharging size={18} />
        <span>
          <strong>Live Viva Tip:</strong> Use the <em>IoT Hardware Twin Controls</em> on the Live Monitor tab to accelerate time (`300x`), switch weather to `Monsoon Overcast`, or inject `Utility Grid Outage` to watch automatic sheddable-load protection in action.
        </span>
      </div>
    </div>
  );
}
