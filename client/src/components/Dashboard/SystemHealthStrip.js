import React from 'react';

function getStatus(conditionWarn, conditionFault) {
  if (conditionFault) return 'fault';
  if (conditionWarn) return 'warn';
  return 'ok';
}

export default function SystemHealthStrip({ frame, indiaTelemetry, connectionState }) {
  const f = frame || {};
  const fault = f.faultCode || 'none';

  const items = [
    {
      label: 'Inverter',
      value: `${f.inverterEfficiencyPct ?? 0}% · ${f.inverterTempC ?? '--'} °C`,
      status: getStatus(false, fault === 'inverter_overtemp'),
    },
    {
      label: 'PV Strings',
      value: `${f.stringA_W ?? 0} / ${f.stringB_W ?? 0} W`,
      status: getStatus(fault === 'pv_soiling_fault', false),
    },
    {
      label: 'Battery BMS',
      value: `${f.batteryVoltageV ?? '--'} V · ${f.batteryTempC ?? '--'} °C`,
      status: getStatus(fault === 'bms_cell_imbalance' || (f.batterySoc ?? 100) < 20, false),
    },
    {
      label: 'Grid Relay',
      value: fault === 'grid_outage' ? 'Islanded (0 V)' : `${f.gridVoltageV ?? '--'} V · ${f.gridFreqHz ?? '--'} Hz`,
      status: getStatus(false, fault === 'grid_outage'),
    },
    {
      label: 'Data Feed',
      value: indiaTelemetry?.siteName
        ? indiaTelemetry.mode === 'modifier'
          ? 'India Baseline*'
          : 'Live India'
        : connectionState === 'live'
        ? 'Digital Twin'
        : 'Reconnecting',
      status: getStatus(connectionState !== 'live', false),
    },
  ];

  return (
    <section className="health-strip" aria-label="Subsystem Diagnostics">
      {items.map((item) => (
        <div key={item.label} className="health-strip-item">
          <span className={`health-dot ${item.status}`} aria-hidden="true" />
          <span className="health-label">{item.label}</span>
          <span className="health-value">{item.value}</span>
        </div>
      ))}
    </section>
  );
}
