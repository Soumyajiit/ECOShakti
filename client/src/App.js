import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { useTelemetryStream } from './hooks/useTelemetryStream';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import Sidebar from './components/Layout/Sidebar';
import Header from './components/Layout/Header';
import NotificationDrawer from './components/Layout/NotificationDrawer';
import KpiGrid from './components/Dashboard/KpiGrid';
import SystemHealthStrip from './components/Dashboard/SystemHealthStrip';
import EnergyMixAndGauge from './components/Dashboard/EnergyMixAndGauge';
import PowerFlowDiagram from './components/Dashboard/PowerFlowDiagram';
import SimulatorControlBar from './components/Dashboard/SimulatorControlBar';
import SmartAdvisorsDeck from './components/Dashboard/SmartAdvisorsDeck';
import TelemetryCharts from './components/Dashboard/TelemetryCharts';
import EventAndManualPanel from './components/Dashboard/EventAndManualPanel';
import ApplianceView from './components/Views/ApplianceView';
import HistoryView from './components/Views/HistoryView';
import EconomyView from './components/Views/EconomyView';
import ProfileView from './components/Views/ProfileView';
import ArchitectureView from './components/Views/ArchitectureView';
import './App.css';

function ProtectedDashboard({ theme, onToggleTheme }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeView, setActiveView] = useState('dashboard');
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const {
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
    reloadSnapshot,
  } = useTelemetryStream(true);

  const unreadCount = alerts.filter((a) => !a.acknowledged).length;

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="app-container">
      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        activeView={activeView}
        setActiveView={setActiveView}
        simConfig={snapshot?.config}
        connectionState={connectionState}
        user={user}
      />
      {sidebarOpen && <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />}

      <div className="content-wrapper">
        <Header
          onMenuClick={() => setSidebarOpen((prev) => !prev)}
          onLogout={handleLogout}
          onNotificationClick={() => setNotificationOpen((prev) => !prev)}
          onProfileClick={() => setActiveView('profile')}
          onToggleTheme={onToggleTheme}
          theme={theme}
          unreadCount={unreadCount}
          user={user}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          faultCode={snapshot?.config?.faultCode}
          connectionState={connectionState}
        />

        {notificationOpen && (
          <NotificationDrawer
            alerts={alerts}
            onAcknowledge={acknowledgeAlert}
            onAckAll={acknowledgeAllAlerts}
            onClose={() => setNotificationOpen(false)}
          />
        )}

        <main className="main-content">
          {error && <div className="error-banner">{error}</div>}
          <div key={activeView} className="view-transition">

          {activeView === 'dashboard' && (
            <>
              <div className="page-header-row">
                <div>
                  <h2 className="page-title">Live Monitor</h2>
                  <p className="page-subtitle">
                    {snapshot?.specs?.siteName || 'ECOShakti Rooftop Microgrid'} · Ambient {snapshot?.frame?.ambientTempC ?? '--'} °C · Panel {snapshot?.frame?.panelTempC ?? '--'} °C
                    {snapshot?.indiaTelemetry?.siteName
                      ? ` · ${snapshot.indiaTelemetry.siteName}${
                          snapshot.indiaTelemetry.meritRenewableMw
                            ? ` (MERIT ${(snapshot.indiaTelemetry.meritRenewableMw / 1000).toFixed(1)} GW)`
                            : ''
                        }`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  className="export-btn"
                  onClick={() => setActiveView('simulator')}
                >
                  Open Simulator Lab
                </button>
              </div>

              <SystemHealthStrip
                frame={snapshot?.frame}
                indiaTelemetry={snapshot?.indiaTelemetry}
                connectionState={connectionState}
              />

              <KpiGrid frame={snapshot?.frame} todaySummary={snapshot?.todaySummary} />
              <PowerFlowDiagram frame={snapshot?.frame} specs={snapshot?.specs} />
              <EnergyMixAndGauge
                frame={snapshot?.frame}
                todaySummary={snapshot?.todaySummary}
                specs={snapshot?.specs}
              />

              <SmartAdvisorsDeck
                snapshot={snapshot}
                onReserveApplied={reloadSnapshot}
                onLoadShed={reloadSnapshot}
              />

              <TelemetryCharts series={series} theme={theme} />
              <EventAndManualPanel
                alerts={alerts}
                searchQuery={searchQuery}
                onLogManual={logManualReading}
              />
            </>
          )}

          {activeView === 'simulator' && (
            <>
              <div className="page-header-row">
                <div>
                  <h2 className="page-title">Simulator Lab</h2>
                  <p className="page-subtitle">
                    Inject weather profiles, time-of-day jumps, and hardware faults against your isolated digital twin.
                  </p>
                </div>
                <button
                  type="button"
                  className="export-btn"
                  onClick={() => setActiveView('dashboard')}
                >
                  Back to Live Monitor
                </button>
              </div>

              <SystemHealthStrip
                frame={snapshot?.frame}
                indiaTelemetry={snapshot?.indiaTelemetry}
                connectionState={connectionState}
              />
              <SimulatorControlBar
                config={snapshot?.config}
                options={options}
                onUpdate={updateSimulator}
                onReset={resetSimulator}
              />
              <PowerFlowDiagram frame={snapshot?.frame} specs={snapshot?.specs} />
              <EventAndManualPanel
                alerts={alerts}
                searchQuery={searchQuery}
                onLogManual={logManualReading}
              />
            </>
          )}

          {activeView === 'appliances' && (
            <ApplianceView searchQuery={searchQuery} onLoadChanged={reloadSnapshot} />
          )}
          {activeView === 'history' && <HistoryView />}
          {activeView === 'economy' && <EconomyView theme={theme} />}
          {activeView === 'profile' && <ProfileView onProfileUpdated={reloadSnapshot} />}
          {activeView === 'about' && <ArchitectureView specs={snapshot?.specs} />}
          </div>
        </main>
      </div>
    </div>
  );
}

function AppRoutes({ theme, onToggleTheme }) {
  const { isAuthenticated, authLoading, authSlow, logout } = useAuth();

  if (authLoading) {
    return (
      <div className="auth-container">
        <div className="loading-card">
          <div className="loading-spinner" aria-hidden="true" />
          <p className="loading-title">Verifying operator session...</p>
          {authSlow && (
            <>
              <p className="loading-sub">
                Waking up the cloud backend (free tier can take 15&ndash;45s after idle).
              </p>
              <button type="button" className="export-btn" onClick={logout}>
                Continue to Sign In
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/login" element={!isAuthenticated ? <LoginPage /> : <Navigate to="/" replace />} />
      <Route path="/register" element={!isAuthenticated ? <RegisterPage /> : <Navigate to="/" replace />} />
      <Route
        path="/"
        element={
          isAuthenticated ? (
            <ProtectedDashboard theme={theme} onToggleTheme={onToggleTheme} />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />
      <Route path="*" element={<Navigate to={isAuthenticated ? '/' : '/login'} replace />} />
    </Routes>
  );
}

export default function App() {
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem('ecoshakti_theme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // Ignore storage failures in restricted browsing modes
    }
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return 'light';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleSystemChange = (e) => {
      try {
        if (!localStorage.getItem('ecoshakti_theme')) {
          setTheme(e.matches ? 'dark' : 'light');
        }
      } catch {
        setTheme(e.matches ? 'dark' : 'light');
      }
    };
    mq.addEventListener?.('change', handleSystemChange);
    return () => mq.removeEventListener?.('change', handleSystemChange);
  }, []);

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem('ecoshakti_theme', next);
      } catch {
        // Ignore storage failures
      }
      return next;
    });
  };

  return (
    <AuthProvider>
      <Router>
        <AppRoutes theme={theme} onToggleTheme={toggleTheme} />
      </Router>
    </AuthProvider>
  );
}
