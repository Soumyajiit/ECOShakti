import React, { useState, useEffect, useMemo } from 'react';
import { CalendarDays, Search } from 'lucide-react';
import { apiRequest } from '../../api/client';

function parseLocalDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function RingChart({ size, strokeWidth, percentage, color }) {
  const viewBox = `0 0 ${size} ${size}`;
  const radius = (size - strokeWidth) / 2;
  const circumference = radius * 2 * Math.PI;
  const clamped = Math.max(0, Math.min(100, percentage));
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <svg width={size} height={size} viewBox={viewBox} className="ring-chart-svg">
      <circle className="ring-chart-background" cx={size / 2} cy={size / 2} r={radius} strokeWidth={strokeWidth} />
      <circle
        className="ring-chart-progress"
        cx={size / 2}
        cy={size / 2}
        r={radius}
        strokeWidth={strokeWidth}
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        stroke={color}
      />
      <text className="ring-chart-text" x="50%" y="50%" dy=".35em" textAnchor="middle">
        {`${Math.round(clamped)}%`}
      </text>
    </svg>
  );
}

export default function HistoryView() {
  const [days, setDays] = useState([]);
  const [selectedDate, setSelectedDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let active = true;
    apiRequest('/api/analytics/history')
      .then((res) => {
        if (!active) return;
        const list = res.days || [];
        setDays(list);
        if (list.length > 0) setSelectedDate(list[0].date);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredDays = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return days;
    return days.filter(
      (d) =>
        d.date.toLowerCase().includes(q) ||
        String(d.weather || '').toLowerCase().includes(q) ||
        String(d.notes || '').toLowerCase().includes(q)
    );
  }, [days, query]);

  if (loading) {
    return (
      <div className="skeleton-stack" aria-label="Loading history">
        <div className="skeleton sk-title" />
        <div className="skeleton sk-panel" />
        <div className="skeleton sk-table" />
      </div>
    );
  }

  if (days.length === 0) {
    return (
      <div className="panel-surface empty-panel">
        <CalendarDays size={20} className="kpi-icon-muted" />
        <p>No historical daily summaries available yet.</p>
      </div>
    );
  }

  const selectedDay = days.find((d) => d.date === selectedDate) || days[0];
  const netEnergy = selectedDay.totalGeneration - selectedDay.totalConsumption;
  const selfSufficiency = selectedDay.selfSufficiency ?? 0;

  return (
    <>
      <div className="page-header-row">
        <div>
          <h2 className="page-title">7-Day Performance History</h2>
          <p className="page-subtitle">Daily solar generation, home demand, grid balance, and self-sufficiency breakdown</p>
        </div>
      </div>

      <div className="history-container">
        <div className="day-selector">
          {days.map((day) => {
            const d = parseLocalDate(day.date);
            return (
              <button
                key={day.date}
                type="button"
                className={`day-selector-item ${selectedDay.date === day.date ? 'active' : ''}`}
                onClick={() => setSelectedDate(day.date)}
              >
                <span>{d.toLocaleDateString('en-US', { weekday: 'short' })}</span>
                <strong>{d.toLocaleDateString('en-US', { day: '2-digit' })}</strong>
              </button>
            );
          })}
        </div>

        <div className="panel-surface day-details">
          <div className="panel-head-row">
            <div>
              <h3 className="panel-title">
                {parseLocalDate(selectedDay.date).toLocaleDateString('en-US', {
                  weekday: 'long',
                  month: 'long',
                  day: 'numeric',
                })}
              </h3>
              <span className="panel-sub">{selectedDay.weather} · Peak {selectedDay.peakGeneration} kW</span>
            </div>
            <span className={`mono-chip ${netEnergy >= 0 ? 'ok' : 'warn'}`}>
              {netEnergy >= 0 ? `+${netEnergy.toFixed(2)}` : netEnergy.toFixed(2)} kWh net
            </span>
          </div>

          <div className="day-details-body">
            <div className="gauge-meta-list">
              <div className="gauge-meta-row">
                <span>Solar generation</span>
                <strong>{selectedDay.totalGeneration} kWh</strong>
              </div>
              <div className="gauge-meta-row">
                <span>Home load</span>
                <strong>{selectedDay.totalConsumption} kWh</strong>
              </div>
              <div className="gauge-meta-row">
                <span>Grid imported</span>
                <strong>{selectedDay.gridImport} kWh</strong>
              </div>
              <div className="gauge-meta-row">
                <span>Grid exported</span>
                <strong>{selectedDay.gridExport} kWh</strong>
              </div>
            </div>

            <div className="day-chart">
              <RingChart size={132} strokeWidth={11} percentage={selfSufficiency} color="#F97316" />
              <h4>Self-Sufficiency</h4>
              <p>{selectedDay.notes}</p>
            </div>
          </div>
        </div>
      </div>

      <section className="panel-surface table-panel">
        <div className="table-toolbar">
          <h3 className="panel-title">Daily Ledger</h3>
          <div className="table-search-wrap">
            <Search size={14} className="table-search-icon" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter date or weather..."
              className="table-search-input"
              aria-label="Filter daily history"
            />
          </div>
        </div>

        <div className="table-scroll">
          <table className="pro-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Weather</th>
                <th className="num">Generated</th>
                <th className="num">Consumed</th>
                <th className="num">Imported</th>
                <th className="num">Exported</th>
                <th className="num">Self-Suff.</th>
              </tr>
            </thead>
            <tbody>
              {filteredDays.length > 0 ? (
                filteredDays.map((day) => (
                  <tr
                    key={day.date}
                    className={selectedDay.date === day.date ? 'is-selected' : ''}
                    onClick={() => setSelectedDate(day.date)}
                  >
                    <td className="mono">{day.date}</td>
                    <td>{day.weather}</td>
                    <td className="num mono">{Number(day.totalGeneration).toFixed(2)} kWh</td>
                    <td className="num mono">{Number(day.totalConsumption).toFixed(2)} kWh</td>
                    <td className="num mono">{Number(day.gridImport).toFixed(2)} kWh</td>
                    <td className="num mono">{Number(day.gridExport).toFixed(2)} kWh</td>
                    <td className="num mono">
                      <span className={`kpi-inline-status ${day.selfSufficiency >= 70 ? 'ok' : day.selfSufficiency >= 40 ? 'warn' : 'neutral'}`}>
                        {Math.round(day.selfSufficiency ?? 0)}%
                      </span>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="table-empty-cell">No matching days found for &ldquo;{query}&rdquo;.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
