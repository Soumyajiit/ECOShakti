import React from 'react';

export default function EnergyMixAndGauge({ frame, todaySummary, specs }) {
  const f = frame || {};
  const t = todaySummary || {};

  const soc = Math.max(0, Math.min(100, Number(f.batterySoc ?? 0)));
  const reserve = Math.max(5, Math.min(85, Number(specs?.batteryMinSoc ?? 10)));
  const capKwh = (Number(specs?.batteryCapacityWh) || 10000) / 1000;
  const usableKwh = Math.max(0, ((soc - reserve) / 100) * capKwh).toFixed(2);
  const battW = Number(f.batteryPowerW ?? 0);

  // Arc gauge math (semi-circle from 180deg to 0deg)
  const r = 68;
  const cx = 90;
  const cy = 88;
  const circumference = Math.PI * r;
  const fillOffset = circumference * (1 - soc / 100);

  // Reserve floor marker angle on semicircle
  const reserveAngleRad = Math.PI * (1 - reserve / 100);
  const mx1 = cx + (r - 9) * Math.cos(reserveAngleRad);
  const my1 = cy - (r - 9) * Math.sin(reserveAngleRad);
  const mx2 = cx + (r + 9) * Math.cos(reserveAngleRad);
  const my2 = cy - (r + 9) * Math.sin(reserveAngleRad);

  const gaugeColor = soc <= reserve + 5 ? '#DC2626' : soc < 30 ? '#D97706' : '#16A34A';

  // Energy mix breakdown (today's totals in kWh)
  const genKwh = Math.max(0, Number(t.generationKwh ?? 0));
  const expKwh = Math.max(0, Number(t.gridExportKwh ?? 0));
  const impKwh = Math.max(0, Number(t.gridImportKwh ?? 0));
  const loadKwh = Math.max(0, Number(t.consumptionKwh ?? 0));
  const selfConsumedKwh = Math.max(0, Number((genKwh - expKwh).toFixed(2)));
  const totalFlow = Math.max(0.01, selfConsumedKwh + impKwh + expKwh);

  const segments = [
    { key: 'self', label: 'Self-Consumed Solar', kwh: selfConsumedKwh, pct: Math.round((selfConsumedKwh / totalFlow) * 100), color: '#F97316' },
    { key: 'export', label: 'Grid Exported', kwh: expKwh, pct: Math.round((expKwh / totalFlow) * 100), color: '#16A34A' },
    { key: 'import', label: 'Grid Imported', kwh: impKwh, pct: Math.round((impKwh / totalFlow) * 100), color: '#64748B' },
  ];

  const selfSufficiency = loadKwh > 0 ? Math.max(0, Math.min(100, Math.round(((loadKwh - impKwh) / loadKwh) * 100))) : 100;

  return (
    <section className="telemetry-split-grid" aria-label="Battery Reserve Gauge and Energy Mix">
      {/* Battery Reserve Arc Gauge */}
      <div className="panel-surface gauge-card">
        <div className="panel-head-row">
          <div>
            <h3 className="panel-title">Battery Dispatch &amp; Reserve</h3>
            <p className="panel-sub">{capKwh.toFixed(1)} kWh LiFePO₄ · Reserve floor {reserve}%</p>
          </div>
          <span className={`mono-chip ${battW > 20 ? 'ok' : battW < -20 ? 'warn' : ''}`}>
            {battW > 20 ? `+${battW} W` : battW < -20 ? `${battW} W` : 'Idle'}
          </span>
        </div>

        <div className="gauge-body">
          <svg viewBox="0 0 180 108" className="soc-arc-svg" role="img" aria-label={`Battery state of charge ${soc} percent`}>
            <path
              d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
              fill="none"
              stroke="var(--border-color)"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <path
              d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
              fill="none"
              stroke={gaugeColor}
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={fillOffset}
              style={{ transition: 'stroke-dashoffset 0.5s ease, stroke 0.3s ease' }}
            />
            <line
              x1={mx1}
              y1={my1}
              x2={mx2}
              y2={my2}
              stroke="var(--text-primary)"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <text x={cx} y={cy - 18} textAnchor="middle" className="soc-arc-val">
              {soc.toFixed(0)}%
            </text>
            <text x={cx} y={cy - 2} textAnchor="middle" className="soc-arc-label">
              {f.batteryStatus || 'Standby'}
            </text>
          </svg>

          <div className="gauge-meta-list">
            <div className="gauge-meta-row">
              <span>Usable above reserve</span>
              <strong>{usableKwh} kWh</strong>
            </div>
            <div className="gauge-meta-row">
              <span>Pack voltage</span>
              <strong>{f.batteryVoltageV ?? 48} V</strong>
            </div>
            <div className="gauge-meta-row">
              <span>Cell temperature</span>
              <strong>{f.batteryTempC ?? 28} °C</strong>
            </div>
            <div className="gauge-meta-row">
              <span>Reserve floor</span>
              <strong>{reserve}%</strong>
            </div>
          </div>
        </div>
      </div>

      {/* Today's Energy Mix Bar */}
      <div className="panel-surface mix-card">
        <div className="panel-head-row">
          <div>
            <h3 className="panel-title">Today&apos;s Energy Mix</h3>
            <p className="panel-sub">Net distribution across solar, storage &amp; utility grid</p>
          </div>
          <div className="mix-efficiency">
            <strong>{selfSufficiency}%</strong>
            <span>self-sufficient</span>
          </div>
        </div>

        <div className="mix-stacked-bar" role="img" aria-label="Energy distribution bar">
          {segments.map((seg) => (
            <div
              key={seg.key}
              className="mix-bar-seg"
              style={{ width: `${Math.max(seg.kwh > 0 ? 4 : 0, seg.pct)}%`, backgroundColor: seg.color }}
              title={`${seg.label}: ${seg.kwh} kWh (${seg.pct}%)`}
            />
          ))}
        </div>

        <div className="mix-legend-list">
          {segments.map((seg) => (
            <div key={seg.key} className="mix-legend-row">
              <div className="mix-legend-left">
                <span className="mix-swatch" style={{ backgroundColor: seg.color }} />
                <span>{seg.label}</span>
              </div>
              <div className="mix-legend-right">
                <strong>{seg.kwh.toFixed(2)} kWh</strong>
                <span className="mix-pct">{seg.pct}%</span>
              </div>
            </div>
          ))}
          <div className="mix-legend-row total-row">
            <span>Total Home Demand</span>
            <div className="mix-legend-right">
              <strong>{loadKwh.toFixed(2)} kWh</strong>
              <span className="mix-pct">₹{t.savingsInr ?? 0} saved</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
