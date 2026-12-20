import React, { useEffect, useRef } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

function SeverityIcon({ severity }) {
  if (severity === 'critical' || severity === 'warning') {
    return <AlertTriangle size={18} className={severity === 'critical' ? 'text-red' : 'text-amber'} />;
  }
  if (severity === 'optimal') {
    return <CheckCircle2 size={18} className="text-green" />;
  }
  return <Info size={18} className="text-blue" />;
}

export default function NotificationDrawer({ alerts, onAcknowledge, onAckAll, onClose }) {
  const panelRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (panelRef.current && !panelRef.current.contains(event.target) && !event.target.closest('.notification-button')) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [onClose]);

  return (
    <div className="notification-panel" ref={panelRef} role="dialog" aria-label="System Alerts">
      <div className="notification-header">
        <h3>System Alerts ({alerts.filter((a) => !a.acknowledged).length})</h3>
        <div className="notification-header-actions">
          <button type="button" onClick={onAckAll}>
            Mark all read
          </button>
          <button type="button" onClick={onClose} aria-label="Close Alerts">
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="notification-list">
        {alerts.length === 0 ? (
          <div className="empty-state-sm">No alerts recorded yet.</div>
        ) : (
          alerts.map((alert) => (
            <div key={alert.id} className={`notification-item ${!alert.acknowledged ? 'unread' : ''}`}>
              <div className="notification-icon">
                <SeverityIcon severity={alert.severity} />
              </div>
              <div className="notification-content">
                <div className="notification-title-row">
                  <h4>{alert.title}</h4>
                  {!alert.acknowledged && (
                    <button
                      type="button"
                      className="ack-chip"
                      onClick={() => onAcknowledge(alert.id)}
                    >
                      Ack
                    </button>
                  )}
                </div>
                <p>{alert.message}</p>
                <span>
                  {alert.source} · {new Date(alert.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
