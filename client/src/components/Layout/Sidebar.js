import React from 'react';
import { LayoutDashboard, History, BarChart3, PlugZap, Cpu, Sun, Radio } from 'lucide-react';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Live Monitor', icon: LayoutDashboard },
  { id: 'appliances', label: 'Appliances', icon: PlugZap },
  { id: 'history', label: '7-Day History', icon: History },
  { id: 'economy', label: 'Economy & CO₂', icon: BarChart3 },
  { id: 'about', label: 'Architecture', icon: Cpu },
];

export default function Sidebar({ isOpen, onClose, activeView, setActiveView, simConfig, connectionState }) {
  const handleSelect = (id) => {
    setActiveView(id);
    onClose?.();
  };

  return (
    <aside className={`sidebar ${isOpen ? 'open' : ''}`}>
      <div className="sidebar-header">
        <div className="sidebar-brand-icon">
          <Sun size={22} />
        </div>
        <div>
          <h1 className="sidebar-title">ECOSHAKTI</h1>
          <span className="sidebar-subtitle">4.0 kWp · 10 kWh BESS</span>
        </div>
      </div>

      <nav className="sidebar-nav" aria-label="Primary Navigation">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={`nav-item ${activeView === id ? 'active' : ''}`}
            onClick={() => handleSelect(id)}
          >
            <Icon className="nav-item-icon" size={19} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <div className="sidebar-footer">
        <div className="twin-status-card">
          <div className="twin-status-header">
            <Radio size={15} className={connectionState === 'live' ? 'pulse-green' : 'pulse-amber'} />
            <span>Hardware Twin</span>
          </div>
          <div className="twin-status-meta">
            <span>Stream: <strong>{connectionState === 'live' ? 'Connected' : 'Syncing'}</strong></span>
            <span>Sim Clock: <strong>{simConfig?.simTime || '--:--'}</strong></span>
            <span>Speed: <strong>{simConfig?.timeScale || 1}x</strong></span>
          </div>
        </div>
      </div>
    </aside>
  );
}
