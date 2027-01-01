import React, { useState, useEffect, useMemo } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { IndianRupee, Leaf, Zap, Sun, Search } from 'lucide-react';
import { apiRequest } from '../../api/client';

export default function EconomyView({ theme = 'light' }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let active = true;
    apiRequest('/api/analytics/economy')
      .then((res) => {
        if (active) setData(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredMonths = useMemo(() => {
    const list = data?.months || [];
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter((m) => String(m.month || '').toLowerCase().includes(q));
  }, [data, query]);

  if (loading) {
    return (
      <div className="skeleton-stack" aria-label="Loading economy report">
        <div className="skeleton sk-title" />
        <div className="skeleton sk-panel" />
        <div className="skeleton sk-table" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="panel-surface empty-panel">
        <p>Unable to load economy report.</p>
      </div>
    );
  }

  const { months, totals, tariffs } = data;
  const equivalentTrees = Math.round(totals.co2AvoidedKg / 21);
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#24324D' : '#E2E8F0';
  const tickColor = isDark ? '#94A3B8' : '#475569';
  const tooltipStyle = isDark
    ? { backgroundColor: '#0F182B', borderColor: '#334669', color: '#F1F5F9', borderRadius: '8px' }
    : { backgroundColor: '#FFFFFF', borderColor: '#E2E8F0', color: '#0F172A', borderRadius: '8px' };

  return (
    <>
      <div className="page-header-row">
        <div>
          <h2 className="page-title">Financial &amp; Carbon Impact</h2>
          <p className="page-subtitle">
            Import ₹{tariffs.importPerKwh}/kWh · Export ₹{tariffs.exportPerKwh}/kWh · Factor {tariffs.emissionFactorKgPerKwh} kg CO₂/kWh
          </p>
        </div>
      </div>

      <div className="stat-cards-grid">
        <div className="stat-card">
          <div className="kpi-top-row">
            <span className="kpi-label">6-Month Solar Yield</span>
            <Sun size={15} className="kpi-icon-muted" />
          </div>
          <div className="kpi-value-row">
            <h4 className="stat-card-value">{totals.totalGeneration}</h4>
            <span className="kpi-unit">kWh</span>
          </div>
          <div className="kpi-meta-row">
            <span>Demand</span>
            <span className="kpi-mono-tag">{totals.totalConsumption} kWh</span>
          </div>
        </div>

        <div className="stat-card">
          <div className="kpi-top-row">
            <span className="kpi-label">Total Value Saved</span>
            <IndianRupee size={15} className="kpi-icon-muted" />
          </div>
          <div className="kpi-value-row">
            <span className="kpi-unit">₹</span>
            <h4 className="stat-card-value">{totals.totalBenefitInr.toLocaleString('en-IN')}</h4>
          </div>
          <div className="kpi-meta-row">
            <span>Self-use + credits</span>
            <span className="kpi-inline-status ok">Net benefit</span>
          </div>
        </div>

        <div className="stat-card">
          <div className="kpi-top-row">
            <span className="kpi-label">Remaining Grid Bill</span>
            <Zap size={15} className="kpi-icon-muted" />
          </div>
          <div className="kpi-value-row">
            <span className="kpi-unit">₹</span>
            <h4 className="stat-card-value">{totals.totalGridBillInr.toLocaleString('en-IN')}</h4>
          </div>
          <div className="kpi-meta-row">
            <span>6-month period</span>
            <span className="kpi-mono-tag">Utility import</span>
          </div>
        </div>

        <div className="stat-card">
          <div className="kpi-top-row">
            <span className="kpi-label">CO₂ Avoided</span>
            <Leaf size={15} className="kpi-icon-muted" />
          </div>
          <div className="kpi-value-row">
            <h4 className="stat-card-value">{totals.co2AvoidedKg}</h4>
            <span className="kpi-unit">kg</span>
          </div>
          <div className="kpi-meta-row">
            <span>Equivalent offset</span>
            <span className="kpi-mono-tag">≈ {equivalentTrees} trees/yr</span>
          </div>
        </div>
      </div>

      <div className="panel-surface" style={{ marginBottom: '1.25rem' }}>
        <div className="panel-head-row">
          <div>
            <h3 className="panel-title">Monthly Energy Balance &amp; Savings</h3>
            <p className="panel-sub">Generation and load (kWh) compared with estimated savings (₹)</p>
          </div>
        </div>
        <ResponsiveContainer width="100%" height={330}>
          <BarChart data={months} margin={{ top: 12, right: 20, left: 6, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
            <XAxis dataKey="month" stroke={tickColor} tick={{ fill: tickColor, fontSize: 12 }} />
            <YAxis yAxisId="kwh" stroke={tickColor} tick={{ fill: tickColor, fontSize: 12 }} />
            <YAxis yAxisId="inr" orientation="right" stroke={tickColor} tick={{ fill: tickColor, fontSize: 12 }} />
            <Tooltip contentStyle={tooltipStyle} />
            <Legend wrapperStyle={{ color: tickColor }} />
            <Bar yAxisId="kwh" dataKey="totalGeneration" fill="#F97316" name="Generation (kWh)" radius={[3, 3, 0, 0]} />
            <Bar yAxisId="kwh" dataKey="totalConsumption" fill="#3B82F6" name="Consumption (kWh)" radius={[3, 3, 0, 0]} />
            <Bar yAxisId="inr" dataKey="totalBenefitInr" fill="#16A34A" name="Savings & Credits (₹)" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <section className="panel-surface table-panel">
        <div className="table-toolbar">
          <h3 className="panel-title">Monthly Tariff &amp; Carbon Ledger</h3>
          <div className="table-search-wrap">
            <Search size={14} className="table-search-icon" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter month..."
              className="table-search-input"
              aria-label="Filter monthly economy rows"
            />
          </div>
        </div>

        <div className="table-scroll">
          <table className="pro-table">
            <thead>
              <tr>
                <th>Month</th>
                <th className="num">Generated</th>
                <th className="num">Consumed</th>
                <th className="num">Export Credit</th>
                <th className="num">Total Savings</th>
                <th className="num">CO₂ Avoided</th>
              </tr>
            </thead>
            <tbody>
              {filteredMonths.length > 0 ? (
                filteredMonths.map((m) => (
                  <tr key={m.monthKey}>
                    <td><strong>{m.month}</strong></td>
                    <td className="num mono">{Number(m.totalGeneration).toFixed(1)} kWh</td>
                    <td className="num mono">{Number(m.totalConsumption).toFixed(1)} kWh</td>
                    <td className="num mono">₹{m.exportCreditInr.toFixed(2)}</td>
                    <td className="num mono"><strong>₹{m.totalBenefitInr.toFixed(2)}</strong></td>
                    <td className="num mono">{m.co2AvoidedKg} kg</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="table-empty-cell">No months match &ldquo;{query}&rdquo;.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
