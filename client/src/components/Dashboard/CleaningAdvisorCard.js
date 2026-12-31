import React, { useEffect, useState, useCallback } from 'react';
import { Sparkles, CloudRain, Droplets, CheckCircle2, Eye } from 'lucide-react';
import { apiRequest } from '../../api/client';

export default function CleaningAdvisorCard({ faultCode, sunlightPct, generationW }) {
  const [advisory, setAdvisory] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadAdvisory = useCallback(async () => {
    try {
      const data = await apiRequest('/api/analytics/cleaning-advisor');
      setAdvisory(data);
    } catch {
      setAdvisory(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAdvisory();
  }, [loadAdvisory, faultCode, sunlightPct, generationW]);

  if (loading || !advisory) return null;

  const verdict = advisory.verdict || 'optimal';

  const Icon =
    verdict === 'clean_now'
      ? Droplets
      : verdict === 'wait_for_rain'
      ? CloudRain
      : verdict === 'monitor'
      ? Eye
      : CheckCircle2;

  const badgeText =
    verdict === 'clean_now'
      ? 'Clean Recommended'
      : verdict === 'wait_for_rain'
      ? 'Wait for Rain'
      : verdict === 'monitor'
      ? 'Monitor'
      : 'Clean';

  return (
    <section className={`card cleaning-card verdict-${verdict}`} aria-label="Soiling and Rain-Aware Cleaning Advisor">
      <div className="cleaning-header">
        <div className="cleaning-title-group">
          <div className={`cleaning-icon-badge ${verdict}`}>
            <Icon size={20} />
          </div>
          <div>
            <div className="reserve-kicker">
              <Sparkles size={11} style={{ verticalAlign: 'middle', marginRight: '0.25rem' }} />
              Soiling &amp; Rain-Aware Cleaning Advisor
            </div>
            <h3 className="reserve-action-title">{advisory.headline}</h3>
          </div>
        </div>
        <span className={`cleaning-pill ${verdict}`}>{badgeText}</span>
      </div>

      <p className="reserve-summary">{advisory.summary}</p>

      <div className="cleaning-metrics-row">
        <div className="cleaning-metric">
          <span>Est. Soiling Loss</span>
          <strong>{advisory.estimatedLossPct}%</strong>
        </div>
        <div className="cleaning-metric">
          <span>Daily Revenue Impact</span>
          <strong>₹{advisory.dailyLossInr}/day</strong>
        </div>
        <div className="cleaning-metric">
          <span>Upcoming Rain</span>
          <strong>{advisory.rainExpectedMm} mm</strong>
        </div>
        <div className="cleaning-metric">
          <span>String Balance</span>
          <strong>
            {advisory.stringA_W > 0 || advisory.stringB_W > 0
              ? `${advisory.stringA_W} W / ${advisory.stringB_W} W`
              : 'Standby (Night)'}
          </strong>
        </div>
      </div>
    </section>
  );
}
