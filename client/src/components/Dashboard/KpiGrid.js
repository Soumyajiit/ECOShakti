import React from 'react';
import { Sun, Zap, BatteryCharging, ArrowLeftRight, Leaf } from 'lucide-react';

export default function KpiGrid({ frame, todaySummary }) {
  const f = frame || {};
  const t = todaySummary || {};

  const gridValue =
    f.faultCode === 'grid_outage'
      ? 'Islanded'
      : f.gridPowerW > 25
      ? `+${f.gridPowerW} W`
      : f.gridPowerW < -25
      ? `${f.gridPowerW} W`
      : '0 W';

  const gridColor =
    f.faultCode === 'grid_outage' ? 'red' : f.gridPowerW > 25 ? 'green' : f.gridPowerW < -25 ? 'amber' : 'blue';

  const batteryColor =
    f.batterySoc >= 60 ? 'green' : f.batterySoc >= 25 ? 'amber' : 'red';

  return (
    <div className="stat-cards-grid">
      <div className="stat-card">
        <div className="stat-card-icon orange">
          <Sun size={22} />
        </div>
        <div className="stat-card-info">
          <p className="stat-card-title">Solar Generation</p>
          <h4 className="stat-card-value">{f.generationW ?? 0} W</h4>
          <p className="stat-card-sub">
            Today: <strong>{t.generationKwh ?? 0} kWh</strong> · {f.irradianceWm2 ?? 0} W/m²
          </p>
        </div>
        <span className="stat-badge orange">{f.pvVoltageV ?? 0} V</span>
      </div>

      <div className="stat-card">
        <div className="stat-card-icon blue">
          <Zap size={22} />
        </div>
        <div className="stat-card-info">
          <p className="stat-card-title">Home Consumption</p>
          <h4 className="stat-card-value">{f.consumptionW ?? 0} W</h4>
          <p className="stat-card-sub">
            Today: <strong>{t.consumptionKwh ?? 0} kWh</strong> · App: {f.applianceLoadW ?? 0} W
          </p>
        </div>
        <span className="stat-badge blue">Base {f.baseLoadW ?? 0} W</span>
      </div>

      <div className="stat-card">
        <div className={`stat-card-icon ${batteryColor}`}>
          <BatteryCharging size={22} />
        </div>
        <div className="stat-card-info">
          <p className="stat-card-title">Battery (BESS)</p>
          <h4 className="stat-card-value">{f.batterySoc ?? 0}%</h4>
          <div className="battery-bar-track" aria-hidden="true">
            <div
              className={`battery-bar-fill ${batteryColor} ${f.batteryStatus === 'Charging' ? 'is-charging' : ''}`}
              style={{ width: `${Math.max(4, Math.min(100, Number(f.batterySoc ?? 0)))}%` }}
            />
          </div>
          <p className="stat-card-sub">
            {f.batteryVoltageV ?? 48} V · {f.batteryTempC ?? 28} °C · {Math.abs(f.batteryPowerW ?? 0)} W
          </p>
        </div>
        <span className={`stat-badge ${batteryColor}`}>{f.batteryStatus || 'Idle'}</span>
      </div>

      <div className="stat-card">
        <div className={`stat-card-icon ${gridColor}`}>
          <ArrowLeftRight size={22} />
        </div>
        <div className="stat-card-info">
          <p className="stat-card-title">Grid & Savings</p>
          <h4 className="stat-card-value">{gridValue}</h4>
          <p className="stat-card-sub">
            Saved: <strong>₹{t.savingsInr ?? 0}</strong> · <Leaf size={12} className="inline-icon" /> {t.co2AvoidedKg ?? 0} kg CO₂
          </p>
        </div>
        <span className={`stat-badge ${gridColor}`}>{f.gridStatus || 'Balanced'}</span>
      </div>
    </div>
  );
}
