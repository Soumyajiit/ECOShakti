import React, { useState, useEffect } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { IndianRupee, Leaf, Zap, Sun } from 'lucide-react';
import { apiRequest } from '../../api/client';

export default function EconomyView() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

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

  if (loading) return <div className="card">Loading 6-month economy and carbon report...</div>;
  if (!data) return <div className="card">Unable to load economy report.</div>;

  const { months, totals, tariffs } = data;
  const equivalentTrees = Math.round(totals.co2AvoidedKg / 21);

  return (
    <>
      <div className="page-header-row">
        <div>
          <h2 className="page-title">Financial & Carbon Impact</h2>
          <p className="page-subtitle">
            Import Tariff: ₹{tariffs.importPerKwh}/kWh · Net-Meter Feed-In: ₹{tariffs.exportPerKwh}/kWh · Grid Factor: {tariffs.emissionFactorKgPerKwh} kg CO₂/kWh
          </p>
        </div>
      </div>

      <div className="stat-cards-grid">
        <div className="stat-card">
          <div className="stat-card-icon orange"><Sun size={22} /></div>
          <div className="stat-card-info">
            <p className="stat-card-title">6-Month Solar Yield</p>
            <h4 className="stat-card-value">{totals.totalGeneration} kWh</h4>
            <p className="stat-card-sub">Load: {totals.totalConsumption} kWh</p>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-card-icon green"><IndianRupee size={22} /></div>
          <div className="stat-card-info">
            <p className="stat-card-title">Total Value Saved</p>
            <h4 className="stat-card-value">₹{totals.totalBenefitInr.toLocaleString('en-IN')}</h4>
            <p className="stat-card-sub">Self-use + export credits</p>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-card-icon blue"><Zap size={22} /></div>
          <div className="stat-card-info">
            <p className="stat-card-title">Remaining Grid Bill</p>
            <h4 className="stat-card-value">₹{totals.totalGridBillInr.toLocaleString('en-IN')}</h4>
            <p className="stat-card-sub">Over 6 months</p>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-card-icon green"><Leaf size={22} /></div>
          <div className="stat-card-info">
            <p className="stat-card-title">CO₂ Emissions Avoided</p>
            <h4 className="stat-card-value">{totals.co2AvoidedKg} kg</h4>
            <p className="stat-card-sub">≈ {equivalentTrees} mature trees/yr</p>
          </div>
        </div>
      </div>

      <div className="chart-container">
        <h3 className="chart-title">Monthly Energy Balance & Net Savings</h3>
        <ResponsiveContainer width="100%" height={360}>
          <BarChart data={months} margin={{ top: 15, right: 25, left: 10, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
            <XAxis dataKey="month" />
            <YAxis yAxisId="kwh" />
            <YAxis yAxisId="inr" orientation="right" />
            <Tooltip />
            <Legend />
            <Bar yAxisId="kwh" dataKey="totalGeneration" fill="#F97316" name="Generation (kWh)" radius={[4, 4, 0, 0]} />
            <Bar yAxisId="kwh" dataKey="totalConsumption" fill="#3B82F6" name="Consumption (kWh)" radius={[4, 4, 0, 0]} />
            <Bar yAxisId="inr" dataKey="totalBenefitInr" fill="#16A34A" name="Savings & Credits (₹)" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="data-table-container">
        <h3 className="table-title">Monthly Tariff & Carbon Breakdown</h3>
        <div className="responsive-table">
          <div className="table-header">
            <div className="table-cell">Month</div>
            <div className="table-cell">Generated</div>
            <div className="table-cell">Export Credit</div>
            <div className="table-cell">Total Savings</div>
            <div className="table-cell">CO₂ Avoided</div>
          </div>
          {months.map((m) => (
            <div className="table-row" key={m.monthKey}>
              <div className="table-cell" data-label="Month"><strong>{m.month}</strong></div>
              <div className="table-cell" data-label="Generated">{m.totalGeneration} kWh</div>
              <div className="table-cell" data-label="Export Credit">₹{m.exportCreditInr.toFixed(2)}</div>
              <div className="table-cell" data-label="Total Savings"><strong>₹{m.totalBenefitInr.toFixed(2)}</strong></div>
              <div className="table-cell" data-label="CO₂ Avoided">{m.co2AvoidedKg} kg</div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
