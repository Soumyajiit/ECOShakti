import React, { useEffect, useState, useCallback } from 'react';
import { CloudLightning, ShieldAlert, Sun, Wind, CloudRain, Thermometer, CheckCircle2, Sparkles } from 'lucide-react';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../context/AuthContext';

export default function PredictiveReserveCard({ currentReserveSoc, onReserveApplied }) {
  const { updateProfile } = useAuth();
  const [advisory, setAdvisory] = useState(null);
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', msg: '' });

  const loadAdvisory = useCallback(async () => {
    try {
      const data = await apiRequest('/api/analytics/reserve-advisory');
      setAdvisory(data);
    } catch {
      setAdvisory(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAdvisory();
  }, [loadAdvisory, currentReserveSoc]);

  const handleApplyReserve = async () => {
    if (!advisory?.recommendedReserveSoc) return;
    setApplying(true);
    setFeedback({ type: '', msg: '' });
    try {
      await updateProfile({ batteryMinSoc: advisory.recommendedReserveSoc });
      await onReserveApplied?.();
      await loadAdvisory();
      setFeedback({
        type: 'success',
        msg: `Battery reserve updated to ${advisory.recommendedReserveSoc}% on your live twin.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', msg: err.message || 'Could not apply reserve target.' });
    } finally {
      setApplying(false);
    }
  };

  if (loading || !advisory) return null;

  const isMatched = advisory.available && Number(currentReserveSoc ?? advisory.currentReserveSoc) === advisory.recommendedReserveSoc;
  const levelClass = advisory.riskLevel === 'high' ? 'high' : advisory.riskLevel === 'moderate' ? 'moderate' : 'low';

  return (
    <section className={`card reserve-advisory-card risk-${levelClass}`} aria-label="Weather-Aware Predictive Reserve Advisory">
      <div className="reserve-advisory-header">
        <div className="reserve-advisory-title-group">
          <div className={`reserve-icon-badge ${levelClass}`}>
            {advisory.riskLevel === 'high' ? (
              <ShieldAlert size={20} />
            ) : advisory.riskLevel === 'moderate' ? (
              <CloudLightning size={20} />
            ) : (
              <Sparkles size={20} />
            )}
          </div>
          <div>
            <div className="reserve-kicker">
              Weather-Aware Reserve Advisory
              {advisory.forecastDate ? ` · Tomorrow (${advisory.forecastDate})` : ''}
            </div>
            <h3 className="reserve-action-title">{advisory.action}</h3>
          </div>
        </div>

        {advisory.available && (
          <div className="reserve-risk-pill-wrap">
            <span className={`reserve-risk-pill ${levelClass}`}>
              {advisory.outageRiskPct}% Outage Risk
            </span>
          </div>
        )}
      </div>

      <p className="reserve-summary">{advisory.summary}</p>

      {advisory.available && (
        <>
          <div className="reserve-metrics-row">
            <div className="reserve-metric">
              <Sun size={15} />
              <span>Tomorrow Solar</span>
              <strong>{advisory.tomorrowSolarKwh ?? '--'} kWh</strong>
            </div>
            <div className="reserve-metric">
              <Wind size={15} />
              <span>Peak Gusts</span>
              <strong>{advisory.metrics.peakWindGustKmh} km/h</strong>
            </div>
            <div className="reserve-metric">
              <CloudRain size={15} />
              <span>Rain Forecast</span>
              <strong>{advisory.metrics.totalRainMm} mm</strong>
            </div>
            <div className="reserve-metric">
              <Thermometer size={15} />
              <span>Max Temp</span>
              <strong>{advisory.metrics.maxTempC} °C</strong>
            </div>
          </div>

          <div className="reserve-footer-row">
            <div className="reserve-factors">
              {advisory.factors.map((f, idx) => (
                <span key={idx} className={`reserve-factor-chip impact-${f.impact}`} title={f.detail}>
                  {f.label}: {f.detail}
                </span>
              ))}
            </div>

            <div className="reserve-cta-group">
              <div className="reserve-target-compare">
                <span>Reserve Target</span>
                <strong>
                  {currentReserveSoc ?? advisory.currentReserveSoc}% → {advisory.recommendedReserveSoc}%
                </strong>
              </div>
              {isMatched ? (
                <span className="reserve-applied-badge">
                  <CheckCircle2 size={15} /> Applied
                </span>
              ) : (
                <button
                  type="button"
                  className="submit-button reserve-apply-btn"
                  onClick={handleApplyReserve}
                  disabled={applying}
                >
                  {applying ? 'Applying...' : `Apply ${advisory.recommendedReserveSoc}% Reserve`}
                </button>
              )}
            </div>
          </div>
        </>
      )}

      {feedback.msg && (
        <div className={feedback.type === 'success' ? 'inline-success' : 'inline-error'} style={{ marginTop: '0.75rem', marginBottom: 0 }}>
          {feedback.msg}
        </div>
      )}
    </section>
  );
}
