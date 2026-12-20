import React, { useState, useEffect, useCallback } from 'react';
import { Trash2, Shield, Zap } from 'lucide-react';
import { apiRequest } from '../../api/client';

const CATEGORIES = ['Cooling', 'Kitchen', 'Lighting', 'Computing', 'Backup', 'Other'];

export default function ApplianceView({ searchQuery, onLoadChanged }) {
  const [appliances, setAppliances] = useState([]);
  const [spikeLogs, setSpikeLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    name: '',
    power: '',
    category: 'Other',
    priority: 'sheddable',
  });

  const fetchAppliances = useCallback(async () => {
    try {
      const data = await apiRequest('/api/appliances');
      setAppliances(data.appliances || []);
      setSpikeLogs(data.spikeLogs || []);
      setError('');
    } catch (err) {
      setError(err.message || 'Failed to load appliances.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAppliances();
  }, [fetchAppliances]);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.power) {
      setError('Please enter both appliance name and power rating.');
      return;
    }
    try {
      const res = await apiRequest('/api/appliances', {
        method: 'POST',
        body: {
          name: form.name.trim(),
          power: Number(form.power),
          category: form.category,
          priority: form.priority,
          isOn: false,
        },
      });
      setAppliances((prev) => [...prev, res.appliance]);
      setForm({ name: '', power: '', category: 'Other', priority: 'sheddable' });
      setError('');
      onLoadChanged?.();
    } catch (err) {
      setError(err.message || 'Failed to add appliance.');
    }
  };

  const handleToggle = async (app) => {
    try {
      const res = await apiRequest(`/api/appliances/${encodeURIComponent(app.id)}`, {
        method: 'PATCH',
        body: { isOn: !app.isOn },
      });
      setAppliances((prev) => prev.map((a) => (a.id === app.id ? res.appliance : a)));
      onLoadChanged?.();
    } catch (err) {
      setError(err.message || 'Failed to toggle appliance.');
    }
  };

  const handleRemove = async (id) => {
    try {
      await apiRequest(`/api/appliances/${encodeURIComponent(id)}`, { method: 'DELETE' });
      setAppliances((prev) => prev.filter((a) => a.id !== id));
      onLoadChanged?.();
    } catch (err) {
      setError(err.message || 'Failed to delete appliance.');
    }
  };

  const normalizedQuery = (searchQuery || '').trim().toLowerCase();
  const visibleAppliances = appliances.filter((a) =>
    !normalizedQuery
      ? true
      : a.name.toLowerCase().includes(normalizedQuery) || a.category.toLowerCase().includes(normalizedQuery)
  );

  const activeWatts = appliances.filter((a) => a.isOn).reduce((sum, a) => sum + a.power, 0);

  return (
    <>
      <div className="page-header-row">
        <div>
          <h2 className="page-title">Smart Appliance & Load Control</h2>
          <p className="page-subtitle">
            Active Scheduled Load: <strong>{activeWatts} W</strong> · Toggling loads updates the live hardware twin immediately
          </p>
        </div>
      </div>

      {error && <div className="error-message">{error}</div>}

      <div className="appliance-grid">
        <div className="appliance-form-container">
          <h3 className="form-title">Add Smart Load</h3>
          <form onSubmit={handleAdd} className="appliance-form">
            <div className="form-group">
              <label htmlFor="appliance-name">Appliance Name</label>
              <input
                id="appliance-name"
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g., Induction Cooktop"
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="appliance-power">Rated Power (W)</label>
              <input
                id="appliance-power"
                type="number"
                min="1"
                max="15000"
                value={form.power}
                onChange={(e) => setForm({ ...form, power: e.target.value })}
                placeholder="e.g., 1200"
                required
              />
            </div>
            <div className="form-row-2">
              <div className="form-group">
                <label htmlFor="appliance-category">Category</label>
                <select
                  id="appliance-category"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label htmlFor="appliance-priority">Outage Priority</label>
                <select
                  id="appliance-priority"
                  value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: e.target.value })}
                >
                  <option value="essential">Essential (Keep On)</option>
                  <option value="sheddable">Sheddable (Auto-Shed)</option>
                </select>
              </div>
            </div>
            <button type="submit" className="submit-button">Add Appliance</button>
          </form>
        </div>

        <div className="appliance-list-container">
          <h3 className="list-title">Registered Loads ({visibleAppliances.length})</h3>
          {loading ? (
            <div className="empty-state-sm">Loading appliances...</div>
          ) : (
            <div className="appliance-list">
              {visibleAppliances.map((app) => (
                <div key={app.id} className="appliance-item">
                  <div className="appliance-info">
                    <div className="appliance-title-row">
                      <span className="appliance-name">{app.name}</span>
                      <span className={`priority-tag ${app.priority}`}>
                        {app.priority === 'essential' ? <Shield size={11} /> : <Zap size={11} />}
                        {app.priority}
                      </span>
                    </div>
                    <span className="appliance-power">{app.power} W · {app.category}</span>
                  </div>
                  <div className="appliance-controls">
                    <label className="switch" aria-label={`Toggle ${app.name}`}>
                      <input type="checkbox" checked={app.isOn} onChange={() => handleToggle(app)} />
                      <span className="slider round"></span>
                    </label>
                    <button
                      type="button"
                      onClick={() => handleRemove(app.id)}
                      className="delete-button"
                      aria-label={`Delete ${app.name}`}
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="data-table-container">
        <h3 className="table-title">Consumption Spike & Anomaly Log</h3>
        <div className="responsive-table">
          <div className="table-header">
            <div className="table-cell">Timestamp</div>
            <div className="table-cell">Expected Load</div>
            <div className="table-cell">Measured Load</div>
            <div className="table-cell">Cause</div>
          </div>
          {spikeLogs.length > 0 ? (
            spikeLogs.map((log) => (
              <div className="table-row" key={log.id}>
                <div className="table-cell" data-label="Timestamp">{new Date(log.timestamp).toLocaleString()}</div>
                <div className="table-cell" data-label="Expected">{log.expectedW} W</div>
                <div className="table-cell" data-label="Measured"><strong>{log.actualW} W</strong> (+{log.excessW} W)</div>
                <div className="table-cell" data-label="Cause">{log.cause}</div>
              </div>
            ))
          ) : (
            <div className="table-row">
              <div className="table-cell empty-cell">No unexpected load spikes logged. Try injecting "Phantom Load Spike" on the dashboard to test detection.</div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
