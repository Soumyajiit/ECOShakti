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
                  <h2 className="page-title">Microgrid Live Monitor</h2>
                  <p className="page-subtitle">
                    {snapshot?.specs?.siteName || 'ECOShakti Rooftop Microgrid'} · Ambient {snapshot?.frame?.ambientTempC ?? '--'} °C · Panel {snapshot?.frame?.panelTempC ?? '--'} °C
                    {snapshot?.indiaTelemetry?.siteName
                      ? ` · ${snapshot.indiaTelemetry.mode === 'modifier' ? 'India Baseline + Modifier' : 'Live India'}: ${snapshot.indiaTelemetry.siteName}${
                          snapshot.indiaTelemetry.meritRenewableMw
                            ? ` (MERIT RE ${(snapshot.indiaTelemetry.meritRenewableMw / 1000).toFixed(1)} GW)`
                            : ''
                        }`
                      : ''}
                  </p>
                </div>
              </div>

              <KpiGrid frame={snapshot?.frame} todaySummary={snapshot?.todaySummary} />
              <PowerFlowDiagram frame={snapshot?.frame} specs={snapshot?.specs} />

              <SmartAdvisorsDeck
                snapshot={snapshot}
                onReserveApplied={reloadSnapshot}
                onLoadShed={reloadSnapshot}
              />

              <SimulatorControlBar
                config={snapshot?.config}
                options={options}
                onUpdate={updateSimulator}
                onReset={resetSimulator}
              />
              <TelemetryCharts series={series} theme={theme} />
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
          {activeView === 'economy' && <EconomyView />}
          {activeView === 'profile' && <ProfileView onProfileUpdated={reloadSnapshot} />}
          {activeView === 'about' && <ArchitectureView specs={snapshot?.specs} />}
          </div>
        </main>
      </div>
    </div>
  );
}

function AppRoutes({ theme, onToggleTheme }) {
  const { isAuthenticated, authLoading } = useAuth();

  if (authLoading) {
    return (
      <div className="auth-container">
        <div className="loading-card">Verifying secure operator session...</div>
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
