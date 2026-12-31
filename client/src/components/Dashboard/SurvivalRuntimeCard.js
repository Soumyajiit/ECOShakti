import React, { useEffect, useState, useCallback } from 'react';
import { BatteryCharging, Clock, PowerOff, Sunrise, ShieldCheck, AlertTriangle } from 'lucide-react';
import { apiRequest } from '../../api/client';

export default function SurvivalRuntimeCard({ frame, batteryMinSoc, onLoadShed }) {
  const [runtime, setRuntime] = useState(null);
  const [loading, setLoading] = useState(true);
  const [shedding, setShedding] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', msg: '' });

  const loadRuntime = useCallback(async () => {
    try {
      const data = await apiRequest('/api/analytics/survival-runtime');
      setRuntime(data);
    } catch {
      setRuntime(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRuntime();
  }, [loadRuntime, frame?.batterySoc, frame?.applianceLoadW, batteryMinSoc]);

  const handleShedNonEssential = async () => {
    setShedding(true);
    setFeedback({ type: '', msg: '' });
    try {
      const res = await apiRequest('/api/appliances/shed-non-essential', { method: 'POST' });
      await onLoadShed?.();
      await loadRuntime();
      setFeedback({
        type: 'success',
        msg:
          res.shedCount > 0
            ? `Shed ${res.shedCount} non-essential appliance(s) to extend battery backup.`
            : 'All non-essential appliances are already off.',
      });
    } catch (err) {
      setFeedback({ type: 'error', msg: err.message || 'Could not shed non-essential loads.' });
    } finally {
      setShedding(false);
    }
  };

  if (loading || !runtime) return null;

  const statusClass = runtime.statusLevel === 'critical' ? 'critical' : runtime.statusLevel === 'caution' ? 'caution' : 'safe';
  const hasSheddable = runtime.sheddableActiveApps.length > 0;

  return (
    <section className={`card survival-card status-${statusClass}`} aria-label="Outage Survival Runtime Predictor">
      <div className="survival-header">
        <div className="survival-title-group">
          <div className={`survival-icon-badge ${statusClass}`}>
            {statusClass === 'critical' ? (
              <AlertTriangle size={20} />
            ) : (
              <BatteryCharging size={20} />
            )}
          </div>
          <div>
            <div className="reserve-kicker">Outage Survival Runtime Predictor</div>
            <h3 className="reserve-action-title">
              {runtime.currentRuntimeLabel} backup remaining at {runtime.currentLoadW} W load
            </h3>
          </div>
        </div>

        <span className={`survival-status-pill ${statusClass}`}>
          {runtime.usableEnergyKwh} kWh usable above {runtime.batteryMinSoc}% reserve
        </span>
      </div>

      <div className="survival-metrics-grid">
        <div className="survival-metric">
          <Clock size={15} />
          <span>Current Load ({runtime.currentLoadW} W)</span>
          <strong>{runtime.currentRuntimeLabel}</strong>
        </div>

        <div className="survival-metric highlight">
          <ShieldCheck size={15} />
          <span>Essential Only ({runtime.essentialOnlyLoadW} W)</span>
          <strong>{runtime.essentialRuntimeLabel}</strong>
        </div>

        <div className="survival-metric">
          <Sunrise size={15} />
          <span>{runtime.isNight ? `Time to Sunrise (${runtime.hoursToSunrise}h)` : 'Daytime Solar Window'}</span>
          <strong>
            {runtime.isNight
              ? runtime.survivesEssentialToSunrise
                ? 'Reaches Sunrise'
                : 'Short of Sunrise'
              : runtime.solarOffsetActive
              ? 'Solar Assisting'
              : 'Standby Ready'}
          </strong>
        </div>
      </div>

      <div className="survival-footer">
        <div className="survival-shed-info">
          {hasSheddable ? (
            <span>
              Turning off{' '}
              <strong>
                {runtime.sheddableActiveApps.map((a) => `${a.name} (${a.power} W)`).join(', ')}
              </strong>{' '}
              gains <strong className="gain-text">{runtime.hoursGainedLabel}</strong> extra backup.
            </span>
          ) : (
            <span>
              No non-essential loads active — running on essential loads + base standby ({runtime.essentialOnlyLoadW} W).
            </span>
          )}
        </div>

        {hasSheddable && (
          <button
            type="button"
            className="submit-button survival-shed-btn"
            onClick={handleShedNonEssential}
            disabled={shedding}
          >
            <PowerOff size={15} />
            <span>{shedding ? 'Shedding...' : `Shed ${runtime.sheddableActiveApps.length} Load(s) (${runtime.hoursGainedLabel})`}</span>
          </button>
        )}
      </div>

      {feedback.msg && (
        <div className={feedback.type === 'success' ? 'inline-success' : 'inline-error'} style={{ marginTop: '0.75rem', marginBottom: 0 }}>
          {feedback.msg}
        </div>
      )}
    </section>
  );
}
