import { useState, useEffect, useCallback, useRef } from 'react';
import { apiRequest, getApiUrl } from '../api/client';

export function useTelemetryStream(enabled) {
  const [snapshot, setSnapshot] = useState(null);
  const [series, setSeries] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [options, setOptions] = useState({ weatherProfiles: {}, faultScenarios: {} });
  const [connectionState, setConnectionState] = useState('connecting');
  const [error, setError] = useState('');
  const eventSourceRef = useRef(null);
  const reconnectTimerRef = useRef(null);

  const loadSnapshot = useCallback(async () => {
    const data = await apiRequest('/api/telemetry/snapshot?limit=96');
    setSnapshot({
      frame: data.frame,
      config: data.config,
      todaySummary: data.todaySummary,
      specs: data.specs,
      indiaTelemetry: data.indiaTelemetry || null,
    });
    setSeries(data.series || []);
    setAlerts(data.alerts || []);
    if (data.options) setOptions(data.options);
    return data;
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;

    async function connectStream() {
      try {
        setConnectionState('connecting');
        await loadSnapshot();
        if (cancelled) return;

        const { ticket } = await apiRequest('/api/telemetry/stream-ticket', { method: 'POST' });
        if (cancelled) return;

        const streamUrl = getApiUrl(`/api/telemetry/stream?ticket=${encodeURIComponent(ticket)}`);
        const es = new EventSource(streamUrl);
        eventSourceRef.current = es;

        es.onopen = () => {
          if (!cancelled) {
            setConnectionState('live');
            setError('');
          }
        };

        es.addEventListener('telemetry', (event) => {
          if (cancelled) return;
          try {
            const payload = JSON.parse(event.data);
            setSnapshot(payload);
            setConnectionState('live');
            if (payload.frame) {
              setSeries((prev) => {
                const last = prev[prev.length - 1];
                if (last && last.timestampMs === payload.frame.timestampMs) return prev;
                const next = [...prev, payload.frame];
                return next.length > 100 ? next.slice(next.length - 100) : next;
              });
            }
          } catch {
            // Ignore malformed SSE frame
          }
        });

        es.addEventListener('alert', (event) => {
          if (cancelled) return;
          try {
            const newAlert = JSON.parse(event.data);
            setAlerts((prev) => {
              const filtered = prev.filter(
                (a) =>
                  a.id !== newAlert.id &&
                  !(newAlert.code && !a.acknowledged && a.code === newAlert.code)
              );
              return [newAlert, ...filtered].slice(0, 50);
            });
          } catch {
            // Ignore malformed alert payload
          }
        });

        es.onerror = () => {
          if (cancelled) return;
          es.close();
          setConnectionState('reconnecting');
          reconnectTimerRef.current = setTimeout(connectStream, 3500);
        };
      } catch (err) {
        if (!cancelled) {
          setError(err.message || 'Unable to connect to telemetry server.');
          setConnectionState('reconnecting');
          reconnectTimerRef.current = setTimeout(connectStream, 4000);
        }
      }
    }

    connectStream();

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (eventSourceRef.current) eventSourceRef.current.close();
    };
  }, [enabled, loadSnapshot]);

  const updateSimulator = useCallback(async (patch) => {
    const updated = await apiRequest('/api/telemetry/simulator', { method: 'PATCH', body: patch });
    setSnapshot(updated);
    if (updated.frame) {
      setSeries((prev) => [...prev.slice(-99), updated.frame]);
    }
    const alertsRes = await apiRequest('/api/alerts');
    setAlerts(alertsRes.alerts || []);
    return updated;
  }, []);

  const resetSimulator = useCallback(async () => {
    const updated = await apiRequest('/api/telemetry/simulator/reset', { method: 'POST' });
    await loadSnapshot();
    return updated;
  }, [loadSnapshot]);

  const logManualReading = useCallback(async (entry) => {
    const res = await apiRequest('/api/telemetry/manual', { method: 'POST', body: entry });
    if (res.point) {
      setSeries((prev) => [...prev, res.point].sort((a, b) => a.time.localeCompare(b.time)));
    }
    const alertsRes = await apiRequest('/api/alerts');
    setAlerts(alertsRes.alerts || []);
    return res.point;
  }, []);

  const acknowledgeAlert = useCallback(async (id) => {
    await apiRequest(`/api/alerts/${encodeURIComponent(id)}/ack`, { method: 'PATCH' });
    setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, acknowledged: true } : a)));
  }, []);

  const acknowledgeAllAlerts = useCallback(async () => {
    await apiRequest('/api/alerts/ack-all', { method: 'PATCH' });
    setAlerts((prev) => prev.map((a) => ({ ...a, acknowledged: true })));
  }, []);

  return {
    snapshot,
    series,
    alerts,
    options,
    connectionState,
    error,
    updateSimulator,
    resetSimulator,
    logManualReading,
    acknowledgeAlert,
    acknowledgeAllAlerts,
    reloadSnapshot: loadSnapshot,
  };
}
