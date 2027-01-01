import React from 'react';
import { Sun, BatteryCharging, Home, UtilityPole, Cpu } from 'lucide-react';

export default function PowerFlowDiagram({ frame, specs }) {
  const f = frame || {};
  const genW = f.generationW || 0;
  const loadW = f.consumptionW || 0;
  const battW = f.batteryPowerW || 0;
  const gridW = f.gridPowerW || 0;
  const isIslanded = f.faultCode === 'grid_outage';
  const isOvertemp = f.faultCode === 'inverter_overtemp';
  const inverterKva = ((Number(specs?.inverterRatedVA) || 5000) / 1000).toFixed(1);

  return (
    <section className="panel-surface power-flow-clean" aria-label="Live Microgrid Power Flow">
      <div className="panel-head-row">
        <div>
          <h3 className="panel-title">Power Flow</h3>
          <p className="panel-sub">
            {inverterKva} kVA hybrid inverter · {f.inverterEfficiencyPct || 0}% efficiency · {f.gridVoltageV || 0} V / {f.gridFreqHz || 0} Hz
          </p>
        </div>
        <span className={`mono-chip ${isIslanded ? 'danger' : 'ok'}`}>
          <span className={`health-dot ${isIslanded ? 'fault' : 'ok'}`} aria-hidden="true" />
          {isIslanded ? 'Islanded' : 'Grid-Tied'}
        </span>
      </div>

      <div className="pf-grid">
        <div className="pf-node">
          <div className="pf-node-head">
            <Sun size={14} className="kpi-icon-muted" />
            <span>Solar PV</span>
          </div>
          <div className="pf-node-value">{genW} <span className="kpi-unit">W</span></div>
          <div className="pf-node-meta">A {f.stringA_W ?? 0} W · B {f.stringB_W ?? 0} W</div>
        </div>

        <div className={`pf-connector ${genW > 20 ? 'is-active-solar' : ''}`}>
          <span className="pf-line" aria-hidden="true" />
          <span className="pf-connector-label">{genW > 20 ? `${genW} W →` : 'Idle'}</span>
        </div>

        <div className={`pf-node pf-hub ${isOvertemp ? 'is-fault' : ''}`}>
          <div className="pf-node-head">
            <Cpu size={14} className="kpi-icon-muted" />
            <span>Inverter</span>
          </div>
          <div className="pf-node-value">{f.inverterTempC ?? 28} <span className="kpi-unit">°C</span></div>
          <div className="pf-node-meta">MPPT {f.pvVoltageV ?? 0} V · {f.pvCurrentA ?? 0} A</div>
        </div>

        <div className={`pf-connector ${loadW > 0 ? 'is-active-load' : ''}`}>
          <span className="pf-line" aria-hidden="true" />
          <span className="pf-connector-label">{`${loadW} W →`}</span>
        </div>

        <div className="pf-node">
          <div className="pf-node-head">
            <Home size={14} className="kpi-icon-muted" />
            <span>Home Loads</span>
          </div>
          <div className="pf-node-value">{loadW} <span className="kpi-unit">W</span></div>
          <div className="pf-node-meta">Appliances {f.applianceLoadW ?? 0} W</div>
        </div>
      </div>

      <div className="pf-secondary-row">
        <div className="pf-sub-cell">
          <div className="pf-sub-left">
            <BatteryCharging size={15} className="kpi-icon-muted" />
            <span>LiFePO₄ Storage ({f.batterySoc ?? 0}%)</span>
          </div>
          <strong className={`pf-sub-val ${battW > 20 ? 'ok' : battW < -20 ? 'warn' : ''}`}>
            {battW > 20
              ? `Charging +${battW} W`
              : battW < -20
              ? `Discharging ${Math.abs(battW)} W`
              : f.batteryStatus || 'Standby'}
          </strong>
        </div>

        <div className="pf-sub-cell">
          <div className="pf-sub-left">
            <UtilityPole size={15} className="kpi-icon-muted" />
            <span>Utility Grid</span>
          </div>
          <strong className={`pf-sub-val ${isIslanded ? 'danger' : gridW > 25 ? 'ok' : gridW < -25 ? 'warn' : ''}`}>
            {isIslanded
              ? 'Disconnected (0 V)'
              : gridW > 25
              ? `Exporting +${gridW} W`
              : gridW < -25
              ? `Importing ${Math.abs(gridW)} W`
              : 'Balanced (0 W)'}
          </strong>
        </div>
      </div>
    </section>
  );
}
