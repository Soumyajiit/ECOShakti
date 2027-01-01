import React from 'react';
import { Sun, Zap, BatteryCharging, ArrowLeftRight } from 'lucide-react';

export default function KpiGrid({ frame, todaySummary }) {
  const f = frame || {};
  const t = todaySummary || {};

  const isIslanded = f.faultCode === 'grid_outage';
  const gridNumeric =
    isIslanded
      ? 'Islanded'
      : f.gridPowerW > 25
      ? `+${f.gridPowerW}`
      : f.gridPowerW < -25
      ? `${f.gridPowerW}`
      : '0';

  const gridTone = isIslanded ? 'danger' : f.gridPowerW > 25 ? 'ok' : f.gridPowerW < -25 ? 'warn' : 'neutral';
  const batteryTone = f.batterySoc >= 60 ? 'ok' : f.batterySoc >= 25 ? 'warn' : 'danger';

  return (
    <div className="stat-cards-grid">
      <div className="stat-card">
        <div className="kpi-top-row">
          <span className="kpi-label">Solar Generation</span>
          <Sun size={15} className="kpi-icon-muted" />
        </div>
        <div className="kpi-value-row">
          <h4 className="stat-card-value">{f.generationW ?? 0}</h4>
          <span className="kpi-unit">W</span>
        </div>
        <div className="kpi-meta-row">
          <span>Today <strong>{t.generationKwh ?? 0} kWh</strong></span>
          <span className="kpi-mono-tag">{f.irradianceWm2 ?? 0} W/m² · {f.pvVoltageV ?? 0} V</span>
        </div>
      </div>

      <div className="stat-card">
        <div className="kpi-top-row">
          <span className="kpi-label">Home Consumption</span>
          <Zap size={15} className="kpi-icon-muted" />
        </div>
        <div className="kpi-value-row">
          <h4 className="stat-card-value">{f.consumptionW ?? 0}</h4>
          <span className="kpi-unit">W</span>
        </div>
        <div className="kpi-meta-row">
          <span>Today <strong>{t.consumptionKwh ?? 0} kWh</strong></span>
          <span className="kpi-mono-tag">Base {f.baseLoadW ?? 0} W · App {f.applianceLoadW ?? 0} W</span>
        </div>
      </div>

      <div className="stat-card">
        <div className="kpi-top-row">
          <span className="kpi-label">Battery (BESS)</span>
          <BatteryCharging size={15} className="kpi-icon-muted" />
        </div>
        <div className="kpi-value-row">
          <h4 className="stat-card-value">{f.batterySoc ?? 0}</h4>
          <span className="kpi-unit">%</span>
          <span className={`kpi-inline-status ${batteryTone}`}>{f.batteryStatus || 'Idle'}</span>
        </div>
        <div className="battery-bar-track" aria-hidden="true">
          <div
            className={`battery-bar-fill ${batteryTone === 'ok' ? 'green' : batteryTone === 'warn' ? 'amber' : 'red'}`}
            style={{ width: `${Math.max(2, Math.min(100, Number(f.batterySoc ?? 0)))}%` }}
          />
        </div>
        <div className="kpi-meta-row">
          <span>{f.batteryVoltageV ?? 48} V · {f.batteryTempC ?? 28} °C</span>
          <span className="kpi-mono-tag">{Math.abs(f.batteryPowerW ?? 0)} W</span>
        </div>
      </div>

      <div className="stat-card">
        <div className="kpi-top-row">
          <span className="kpi-label">Grid Exchange</span>
          <ArrowLeftRight size={15} className="kpi-icon-muted" />
        </div>
        <div className="kpi-value-row">
          <h4 className="stat-card-value">{gridNumeric}</h4>
          {!isIslanded && <span className="kpi-unit">W</span>}
          <span className={`kpi-inline-status ${gridTone}`}>{f.gridStatus || 'Balanced'}</span>
        </div>
        <div className="kpi-meta-row">
          <span>Saved <strong>₹{t.savingsInr ?? 0}</strong></span>
          <span className="kpi-mono-tag">{t.co2AvoidedKg ?? 0} kg CO₂</span>
        </div>
      </div>
    </div>
  );
}
