import React, { useState } from 'react';
import { CloudSun, Gauge, Clock, ShieldAlert, Play, Pause, RotateCcw, ChevronDown, ChevronUp } from 'lucide-react';

const SPEED_OPTIONS = [
  { value: 1, label: '1x (Real)' },
  { value: 60, label: '60x (1m/s)' },
  { value: 300, label: '300x (5m/s)' },
  { value: 1200, label: '1200x (20m/s)' },
];

const TIME_PRESETS = [
  { value: 'now', label: 'Sync Now' },
  { value: '07:30', label: '07:30 Morning' },
  { value: '12:30', label: '12:30 Noon' },
  { value: '18:30', label: '18:30 Evening' },
  { value: '22:30', label: '22:30 Night' },
];

export default function SimulatorControlBar({ config, options, onUpdate, onReset }) {
  const [busy, setBusy] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const runUpdate = async (patch) => {
    setBusy(true);
    try {
      await onUpdate(patch);
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    setBusy(true);
    try {
      await onReset();
    } finally {
      setBusy(false);
    }
  };

  const weatherEntries = Object.entries(options?.weatherProfiles || {
    clear: { label: 'Clear Sky' },
    partly_cloudy: { label: 'Partly Cloudy' },
    overcast: { label: 'Monsoon Overcast' },
    heatwave: { label: 'Heatwave Derating' },
  });

  const faultEntries = Object.entries(options?.faultScenarios || {
    none: { label: 'Normal Operation' },
    pv_soiling_fault: { label: 'PV String B Degradation' },
    inverter_overtemp: { label: 'Inverter Over-Temperature' },
    unmonitored_load_spike: { label: 'Phantom Load Spike (+1850 W)' },
    bms_cell_imbalance: { label: 'Battery BMS Current Limit' },
    grid_outage: { label: 'Utility Grid Outage (Islanded)' },
  });

  return (
    <section className="card simulator-bar" aria-label="Hardware Twin Controls">
      <div className="simulator-bar-header" style={collapsed ? { marginBottom: 0 } : undefined}>
        <div>
          <h3 className="simulator-title">IoT Hardware Twin Controls</h3>
          <p className="card-subtitle">
            Simulated Clock: <strong>{config?.simTime || '--:--'}</strong> · Weather: <strong>{config?.weather || 'clear'}</strong> · Speed: <strong>{config?.timeScale || 1}x</strong>
          </p>
        </div>
        <div className="simulator-quick-actions">
          {!collapsed && (
            <>
              <button
                type="button"
                className="sim-btn"
                disabled={busy}
                onClick={() => runUpdate({ isPaused: !config?.isPaused })}
              >
                {config?.isPaused ? <Play size={15} /> : <Pause size={15} />}
                {config?.isPaused ? 'Resume' : 'Pause'}
              </button>
              <button type="button" className="sim-btn secondary" disabled={busy} onClick={handleReset}>
                <RotateCcw size={15} />
                Reset Twin
              </button>
            </>
          )}
          <button
            type="button"
            className="sim-btn secondary"
            onClick={() => setCollapsed((prev) => !prev)}
            aria-expanded={!collapsed}
          >
            {collapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
            {collapsed ? 'Show Controls' : 'Hide'}
          </button>
        </div>
      </div>

      {!collapsed && <div className="simulator-controls-grid">
        <label className="sim-control">
          <span><CloudSun size={14} /> Weather Profile</span>
          <select
            value={config?.weather || 'clear'}
            disabled={busy}
            onChange={(e) => runUpdate({ weather: e.target.value })}
          >
            {weatherEntries.map(([key, item]) => (
              <option key={key} value={key}>{item.label}</option>
            ))}
          </select>
        </label>

        <label className="sim-control">
          <span><Gauge size={14} /> Simulation Speed</span>
          <select
            value={config?.timeScale || 1}
            disabled={busy}
            onChange={(e) => runUpdate({ timeScale: Number(e.target.value) })}
          >
            {SPEED_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </label>

        <label className="sim-control">
          <span><Clock size={14} /> Jump Time-of-Day</span>
          <select
            value=""
            disabled={busy}
            onChange={(e) => {
              if (e.target.value) runUpdate({ jumpToTime: e.target.value });
            }}
          >
            <option value="">Jump to...</option>
            {TIME_PRESETS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </label>

        <label className={`sim-control ${config?.faultCode && config.faultCode !== 'none' ? 'fault-active' : ''}`}>
          <span><ShieldAlert size={14} /> Fault Injection (Demo)</span>
          <select
            value={config?.faultCode || 'none'}
            disabled={busy}
            onChange={(e) => runUpdate({ faultCode: e.target.value })}
          >
            {faultEntries.map(([key, item]) => (
              <option key={key} value={key}>{item.label}</option>
            ))}
          </select>
        </label>
      </div>}
    </section>
  );
}
