import React from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceDot,
} from 'recharts';
import { Download } from 'lucide-react';

function sanitizeCsvCell(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : '';
  const str = String(val ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function exportSeriesToCsv(series) {
  const headers = ['Time', 'Generation(W)', 'Consumption(W)', 'BatterySoC(%)', 'Irradiance(W/m2)', 'StringA(W)', 'StringB(W)', 'GridPower(W)', 'Fault'];
  const rows = series.map((p) => [
    p.time,
    p.generationW,
    p.consumptionW,
    p.batterySoc,
    p.irradianceWm2,
    p.stringA_W ?? '',
    p.stringB_W ?? '',
    p.gridPowerW,
    p.faultCode || 'none',
  ]);
  const csv = [headers.join(','), ...rows.map((r) => r.map(sanitizeCsvCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `ecoshakti-telemetry-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export default function TelemetryCharts({ series, theme = 'light' }) {
  const chartData = series.slice(-60);
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#24324D' : '#E2E8F0';
  const tickColor = isDark ? '#94A3B8' : '#475569';
  const tooltipStyle = isDark
    ? { backgroundColor: '#0F182B', borderColor: '#334669', color: '#F1F5F9', borderRadius: '8px' }
    : { backgroundColor: '#FFFFFF', borderColor: '#E2E8F0', color: '#0F172A', borderRadius: '8px' };

  return (
    <div className="charts-stack">
      <div className="chart-container">
        <div className="chart-header-row">
          <div>
            <h3 className="chart-title">Generation, Load & Battery SoC</h3>
            <p className="card-subtitle">Real-time microgrid power balance across PV, home loads, and storage</p>
          </div>
          <button
            type="button"
            className="export-btn"
            onClick={() => exportSeriesToCsv(series)}
            disabled={series.length === 0}
          >
            <Download size={15} />
            Export CSV
          </button>
        </div>
        <ResponsiveContainer width="100%" height={300}>
          <AreaChart data={chartData}>
            <defs>
              <linearGradient id="gradGenMain" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#F97316" stopOpacity={0.65} />
                <stop offset="95%" stopColor="#F97316" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="gradLoadMain" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.5} />
                <stop offset="95%" stopColor="#3B82F6" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
            <XAxis dataKey="time" minTickGap={24} stroke={tickColor} tick={{ fill: tickColor, fontSize: 12 }} />
            <YAxis yAxisId="watts" stroke={tickColor} tick={{ fill: tickColor, fontSize: 12 }} />
            <YAxis yAxisId="soc" orientation="right" domain={[0, 100]} unit="%" stroke={tickColor} tick={{ fill: tickColor, fontSize: 12 }} />
            <Tooltip contentStyle={tooltipStyle} />
            <Legend wrapperStyle={{ color: tickColor }} />
            <Area yAxisId="watts" type="monotone" dataKey="generationW" stroke="#F97316" fill="url(#gradGenMain)" name="Generation (W)" strokeWidth={2} isAnimationActive={false} />
            <Area yAxisId="watts" type="monotone" dataKey="consumptionW" stroke="#3B82F6" fill="url(#gradLoadMain)" name="Consumption (W)" strokeWidth={2} isAnimationActive={false} />
            <Area yAxisId="soc" type="monotone" dataKey="batterySoc" stroke="#16A34A" fill="none" name="Battery SoC (%)" strokeWidth={2} dot={false} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      <div className="chart-container">
        <div className="chart-header-row">
          <div>
            <h3 className="chart-title">Irradiance & PV Diagnostics</h3>
            <p className="card-subtitle">Red markers indicate detected hardware anomalies, thermal derating, or shading faults</p>
          </div>
        </div>
        <ResponsiveContainer width="100%" height={280}>
          <AreaChart data={chartData}>
            <defs>
              <linearGradient id="gradPvDiag" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#F59E0B" stopOpacity={0.55} />
                <stop offset="95%" stopColor="#F59E0B" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
            <XAxis dataKey="time" minTickGap={24} stroke={tickColor} tick={{ fill: tickColor, fontSize: 12 }} />
            <YAxis yAxisId="left" stroke={tickColor} tick={{ fill: tickColor, fontSize: 12 }} />
            <YAxis yAxisId="right" orientation="right" stroke="#10B981" domain={[0, 1000]} tick={{ fill: '#10B981', fontSize: 12 }} />
            <Tooltip contentStyle={tooltipStyle} />
            <Legend wrapperStyle={{ color: tickColor }} />
            <Area yAxisId="left" type="monotone" dataKey="generationW" stroke="#F59E0B" fill="url(#gradPvDiag)" name="AC Output (W)" strokeWidth={2} isAnimationActive={false} />
            <Area yAxisId="right" type="monotone" dataKey="irradianceWm2" stroke="#10B981" fill="none" name="Irradiance (W/m²)" strokeWidth={2} dot={false} isAnimationActive={false} />
            {chartData.map((entry, idx) =>
              entry.isAnomaly ? (
                <ReferenceDot
                  key={`${entry.timestampMs}-${idx}`}
                  yAxisId="left"
                  x={entry.time}
                  y={entry.generationW}
                  r={5}
                  fill="#DC2626"
                  stroke="#FFFFFF"
                  strokeWidth={2}
                />
              ) : null
            )}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
