import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';

export default function EventAndManualPanel({ alerts, searchQuery, onLogManual }) {
  const [form, setForm] = useState({
    time: '',
    generationW: '',
    consumptionW: '',
    batterySoc: '',
    sunlightPct: '',
  });
  const [statusMsg, setStatusMsg] = useState({ type: '', text: '' });
  const [submitting, setSubmitting] = useState(false);

  const normalizedQuery = (searchQuery || '').trim().toLowerCase();
  const filteredAlerts = alerts
    .filter((a) =>
      !normalizedQuery
        ? true
        : a.title.toLowerCase().includes(normalizedQuery) ||
          a.message.toLowerCase().includes(normalizedQuery) ||
          (a.source || '').toLowerCase().includes(normalizedQuery)
    )
    .slice(0, 8);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.time) {
      setStatusMsg({ type: 'error', text: 'Please select a valid HH:MM time.' });
      return;
    }
    setSubmitting(true);
    setStatusMsg({ type: '', text: '' });
    try {
      await onLogManual({
        time: form.time,
        generationW: Number(form.generationW || 0),
        consumptionW: Number(form.consumptionW || 0),
        batterySoc: Number(form.batterySoc || 0),
        sunlightPct: Number(form.sunlightPct || 0),
      });
      setForm({ time: '', generationW: '', consumptionW: '', batterySoc: '', sunlightPct: '' });
      setStatusMsg({ type: 'success', text: 'Calibration reading saved to telemetry stream.' });
    } catch (err) {
      setStatusMsg({ type: 'error', text: err.message || 'Failed to log reading.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bottom-grid">
      <div className="event-log-container">
        <h3 className="event-log-title">Recent System Events & Diagnostics</h3>
        <div className="table-scroll">
          <table className="event-log-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Event</th>
                <th>Severity</th>
              </tr>
            </thead>
            <tbody>
              {filteredAlerts.length === 0 ? (
                <tr>
                  <td colSpan={3} className="empty-cell">No matching events recorded.</td>
                </tr>
              ) : (
                filteredAlerts.map((item) => (
                  <tr key={item.id}>
                    <td>{new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</td>
                    <td>
                      <div className="event-cell">
                        {item.severity === 'critical' || item.severity === 'warning' ? (
                          <AlertTriangle size={15} className={item.severity === 'critical' ? 'text-red' : 'text-amber'} />
                        ) : item.severity === 'optimal' ? (
                          <CheckCircle2 size={15} className="text-green" />
                        ) : (
                          <Info size={15} className="text-blue" />
                        )}
                        <div>
                          <strong>{item.title}</strong>
                          <div className="event-submsg">{item.message}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className={`status-badge ${item.severity}`}>{item.severity}</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="data-entry-container">
        <h3 className="data-entry-title">Manual Sensor Calibration</h3>
        {statusMsg.text && (
          <div className={statusMsg.type === 'error' ? 'inline-error' : 'inline-success'}>{statusMsg.text}</div>
        )}
        <form onSubmit={handleSubmit} className="data-entry-form">
          <div className="form-group">
            <label htmlFor="manual-time">Time (HH:MM)</label>
            <input
              id="manual-time"
              type="time"
              value={form.time}
              onChange={(e) => setForm({ ...form, time: e.target.value })}
              required
            />
          </div>
          <div className="form-row-2">
            <div className="form-group">
              <label htmlFor="manual-gen">Generation (W)</label>
              <input
                id="manual-gen"
                type="number"
                min="0"
                max="10000"
                value={form.generationW}
                onChange={(e) => setForm({ ...form, generationW: e.target.value })}
                placeholder="e.g. 2400"
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="manual-load">Consumption (W)</label>
              <input
                id="manual-load"
                type="number"
                min="0"
                max="20000"
                value={form.consumptionW}
                onChange={(e) => setForm({ ...form, consumptionW: e.target.value })}
                placeholder="e.g. 950"
                required
              />
            </div>
          </div>
          <div className="form-row-2">
            <div className="form-group">
              <label htmlFor="manual-soc">Battery SoC (%)</label>
              <input
                id="manual-soc"
                type="number"
                min="0"
                max="100"
                value={form.batterySoc}
                onChange={(e) => setForm({ ...form, batterySoc: e.target.value })}
                placeholder="e.g. 85"
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="manual-sun">Sunlight (%)</label>
              <input
                id="manual-sun"
                type="number"
                min="0"
                max="100"
                value={form.sunlightPct}
                onChange={(e) => setForm({ ...form, sunlightPct: e.target.value })}
                placeholder="e.g. 90"
                required
              />
            </div>
          </div>
          <button type="submit" className="submit-button" disabled={submitting}>
            {submitting ? 'Logging...' : 'Log Calibration Point'}
          </button>
        </form>
      </div>
    </div>
  );
}
