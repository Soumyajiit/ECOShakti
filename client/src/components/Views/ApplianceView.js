import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Trash2, Shield, Zap, Search } from 'lucide-react';
import { apiRequest } from '../../api/client';

const CATEGORIES = ['Cooling', 'Kitchen', 'Lighting', 'Computing', 'Backup', 'Other'];
const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'essential', label: 'Essential' },
  { id: 'sheddable', label: 'Sheddable' },
];

export default function ApplianceView({ searchQuery, onLoadChanged }) {
  const [appliances, setAppliances] = useState([]);
  const [spikeLogs, setSpikeLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeFilter, setActiveFilter] = useState('all');
  const [localQuery, setLocalQuery] = useState('');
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

  const visibleAppliances = useMemo(() => {
    const q = (localQuery || searchQuery || '').trim().toLowerCase();
    return appliances.filter((a) => {
      if (activeFilter === 'active' && !a.isOn) return false;
      if (activeFilter === 'essential' && a.priority !== 'essential') return false;
      if (activeFilter === 'sheddable' && a.priority !== 'sheddable') return false;
      if (!q) return true;
      return a.name.toLowerCase().includes(q) || a.category.toLowerCase().includes(q);
    });
  }, [appliances, activeFilter, localQuery, searchQuery]);

  const activeWatts = appliances.filter((a) => a.isOn).reduce((sum, a) => sum + a.power, 0);

  return (
    <>
      <div className="page-header-row">
        <div>
          <h2 className="page-title">Smart Appliance &amp; Load Control</h2>
          <p className="page-subtitle">
            Active scheduled load: <strong className="mono">{activeWatts} W</strong> · Toggling loads updates your live twin immediately
          </p>
        </div>
      </div>

      {error && <div className="error-message">{error}</div>}

      <div className="appliance-grid">
        <div className="panel-surface">
          <h3 className="panel-title" style={{ marginBottom: '0.9rem' }}>Add Smart Load</h3>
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

        <div className="panel-surface">
          <div className="table-toolbar" style={{ marginBottom: '0.8rem' }}>
            <h3 className="panel-title">Registered Loads ({visibleAppliances.length})</h3>
            <div className="table-search-wrap">
              <Search size={14} className="table-search-icon" />
              <input
                type="search"
                value={localQuery}
                onChange={(e) => setLocalQuery(e.target.value)}
                placeholder="Filter loads..."
                className="table-search-input"
                aria-label="Filter registered loads"
              />
            </div>
          </div>

          <div className="filter-pill-row" role="tablist" aria-label="Filter appliances by status or priority">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={activeFilter === f.id}
                className={`filter-pill ${activeFilter === f.id ? 'active' : ''}`}
                onClick={() => setActiveFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="skeleton-stack">
              <div className="skeleton sk-row" />
              <div className="skeleton sk-row" />
              <div className="skeleton sk-row" />
            </div>
          ) : visibleAppliances.length > 0 ? (
            <div className="appliance-list">
              {visibleAppliances.map((app) => (
                <div key={app.id} className="appliance-item">
                  <div className="appliance-info">
                    <div className="appliance-title-row">
                      <span className="appliance-name">{app.name}</span>
                      <span className={`kpi-inline-status ${app.priority === 'essential' ? 'ok' : 'neutral'}`}>
                        {app.priority === 'essential' ? <Shield size={11} style={{ verticalAlign: '-1px', marginRight: '3px' }} /> : <Zap size={11} style={{ verticalAlign: '-1px', marginRight: '3px' }} />}
                        {app.priority}
                      </span>
                    </div>
                    <span className="appliance-power mono">{app.power} W · {app.category}</span>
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
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="table-empty-cell">No appliances match this filter.</div>
          )}
        </div>
      </div>

      <section className="panel-surface table-panel" style={{ marginTop: '1.25rem' }}>
        <div className="table-toolbar">
          <h3 className="panel-title">Consumption Spike &amp; Anomaly Log</h3>
        </div>
        <div className="table-scroll">
          <table className="pro-table">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th className="num">Expected Load</th>
                <th className="num">Measured Load</th>
                <th>Cause</th>
              </tr>
            </thead>
            <tbody>
              {spikeLogs.length > 0 ? (
                spikeLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="mono">{new Date(log.timestamp).toLocaleString()}</td>
                    <td className="num mono">{log.expectedW} W</td>
                    <td className="num mono">
                      <strong>{log.actualW} W</strong> <span className="kpi-mono-tag">(+{log.excessW} W)</span>
                    </td>
                    <td>{log.cause}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={4} className="table-empty-cell">
                    No unexpected load spikes logged. Inject &ldquo;Phantom Load Spike&rdquo; in Simulator Lab to test detection.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
