import React, { useState, useEffect } from 'react';
import { CalendarDays, Sun, Zap, ArrowLeftRight } from 'lucide-react';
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

  if (loading) return <div className="card">Loading 7-day microgrid history...</div>;
  if (days.length === 0) return <div className="card">No historical daily summaries available yet.</div>;

  const selectedDay = days.find((d) => d.date === selectedDate) || days[0];
  const netEnergy = selectedDay.totalGeneration - selectedDay.totalConsumption;
  const selfSufficiency = selectedDay.selfSufficiency ?? 0;

  return (
    <>
      <h2 className="page-title">7-Day Performance History</h2>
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

        <div className="day-details">
          <div className="day-details-header">
            <CalendarDays size={22} />
            <div>
              <h3>
                {parseLocalDate(selectedDay.date).toLocaleDateString('en-US', {
                  weekday: 'long',
                  month: 'long',
                  day: 'numeric',
                })}
              </h3>
              <span className="card-subtitle">Weather: {selectedDay.weather} · Peak: {selectedDay.peakGeneration} kW</span>
            </div>
          </div>

          <div className="day-details-body">
            <div className="day-stats">
              <div className="stat-item">
                <Sun size={20} className="orange-icon" />
                <div>
                  <span>Total Solar Generation</span>
                  <strong>{selectedDay.totalGeneration} kWh</strong>
                </div>
              </div>
              <div className="stat-item">
                <Zap size={20} className="blue-icon" />
                <div>
                  <span>Total Home Load</span>
                  <strong>{selectedDay.totalConsumption} kWh</strong>
                </div>
              </div>
              <div className="stat-item">
                <ArrowLeftRight size={20} className={netEnergy >= 0 ? 'green-icon' : 'red-icon'} />
                <div>
                  <span>Net Energy Balance</span>
                  <strong className={netEnergy >= 0 ? 'positive' : 'negative'}>
                    {netEnergy >= 0 ? `+${netEnergy.toFixed(2)}` : netEnergy.toFixed(2)} kWh
                  </strong>
                </div>
              </div>
            </div>

            <div className="day-chart">
              <RingChart size={140} strokeWidth={12} percentage={selfSufficiency} color="#F97316" />
              <h4>Energy Self-Sufficiency</h4>
              <p>
                Solar + BESS covered {Math.round(selfSufficiency)}% of load (Imported {selectedDay.gridImport} kWh · Exported {selectedDay.gridExport} kWh).
              </p>
            </div>
          </div>

          <div className="day-details-footer">
            <p><strong>Telemetry Summary:</strong> {selectedDay.notes}</p>
          </div>
        </div>
      </div>
    </>
  );
}
