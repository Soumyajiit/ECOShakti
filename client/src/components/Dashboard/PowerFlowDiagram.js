import React from 'react';
import { Sun, BatteryCharging, Home, UtilityPole, Cpu } from 'lucide-react';

export default function PowerFlowDiagram({ frame, specs }) {
  const f = frame || {};
  const genW = f.generationW || 0;
  const loadW = f.consumptionW || 0;
  const battW = f.batteryPowerW || 0; // + charging, - discharging
  const gridW = f.gridPowerW || 0; // + exporting, - importing
  const isIslanded = f.faultCode === 'grid_outage';
  const inverterKva = ((Number(specs?.inverterRatedVA) || 5000) / 1000).toFixed(1);

  return (
    <section className="card power-flow-card">
      <div className="card-header-row">
        <div>
          <h3 className="chart-title">Live Microgrid Power Flow</h3>
          <p className="card-subtitle">
            {inverterKva} kVA Hybrid Inverter · {f.inverterEfficiencyPct || 0}% eff · {f.inverterTempC || 28} °C · {f.gridVoltageV || 0} V / {f.gridFreqHz || 0} Hz
          </p>
        </div>
        <span className={`flow-mode-badge ${isIslanded ? 'fault' : 'nominal'}`}>
          {isIslanded ? 'ISLANDED BACKUP' : 'GRID-TIED HYBRID'}
        </span>
      </div>

      <div className="power-flow-grid">
        {/* Solar Node */}
        <div className={`flow-node ${genW > 20 ? 'active-solar' : ''}`}>
          <div className="flow-node-icon orange"><Sun size={22} /></div>
          <div className="flow-node-body">
            <span className="flow-node-label">Solar PV Array</span>
            <strong className="flow-node-value">{genW} W</strong>
            <span className="flow-node-meta">A: {f.stringA_W ?? 0}W · B: {f.stringB_W ?? 0}W</span>
          </div>
        </div>

        {/* Connector Solar -> Inverter */}
        <div className={`flow-connector ${genW > 20 ? 'flowing-orange flow-beam-active' : ''}`}>
          <span className="flow-beam-line" aria-hidden="true" />
          <span className="flow-beam-label">{genW > 20 ? `${genW} W →` : 'Idle'}</span>
        </div>

        {/* Center Inverter Hub */}
        <div className={`flow-node hub ${f.faultCode === 'inverter_overtemp' ? 'fault-node' : ''}`}>
          <div className="flow-node-icon slate"><Cpu size={22} /></div>
          <div className="flow-node-body">
            <span className="flow-node-label">Hybrid Inverter</span>
            <strong className="flow-node-value">{f.inverterTempC ?? 28} °C</strong>
            <span className="flow-node-meta">MPPT {f.pvVoltageV ?? 0} V · {f.pvCurrentA ?? 0} A</span>
          </div>
        </div>

        {/* Connector Inverter -> Load */}
        <div className={`flow-connector ${loadW > 0 ? 'flowing-blue flow-beam-active' : ''}`}>
          <span className="flow-beam-line" aria-hidden="true" />
          <span className="flow-beam-label">{`${loadW} W →`}</span>
        </div>

        {/* Load Node */}
        <div className="flow-node active-load">
          <div className="flow-node-icon blue"><Home size={22} /></div>
          <div className="flow-node-body">
            <span className="flow-node-label">Home Loads</span>
            <strong className="flow-node-value">{loadW} W</strong>
            <span className="flow-node-meta">Appliances: {f.applianceLoadW ?? 0} W</span>
          </div>
        </div>
      </div>

      <div className="power-flow-secondary">
        <div className={`flow-pill ${battW > 20 ? 'charging' : battW < -20 ? 'discharging' : ''}`}>
          <BatteryCharging size={18} />
          <span>
            <strong>LiFePO₄ BESS ({f.batterySoc ?? 0}%):</strong>{' '}
            {battW > 20
              ? `Charging at +${battW} W`
              : battW < -20
              ? `Discharging at ${Math.abs(battW)} W`
              : f.batteryStatus || 'Standby'}
          </span>
        </div>

        <div className={`flow-pill ${isIslanded ? 'islanded' : gridW > 25 ? 'exporting' : gridW < -25 ? 'importing' : ''}`}>
          <UtilityPole size={18} />
          <span>
            <strong>Utility Grid:</strong>{' '}
            {isIslanded
              ? 'Disconnected (0 V Outage)'
              : gridW > 25
              ? `Exporting +${gridW} W`
              : gridW < -25
              ? `Importing ${Math.abs(gridW)} W`
              : 'Balanced (0 W)'}
          </span>
        </div>
      </div>
    </section>
  );
}
