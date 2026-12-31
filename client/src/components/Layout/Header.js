import React from 'react';
import { Bell, Search, Menu, LogOut, AlertTriangle, CheckCircle2, Moon, Sun } from 'lucide-react';

export default function Header({
  onMenuClick,
  onLogout,
  onNotificationClick,
  onProfileClick,
  onToggleTheme,
  theme = 'light',
  unreadCount,
  user,
  searchQuery,
  onSearchChange,
  faultCode,
  connectionState,
}) {
  const initials = user?.name
    ? user.name
        .split(' ')
        .map((part) => part[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : 'OP';

  const hasFault = faultCode && faultCode !== 'none';

  return (
    <header className="header">
      <div className="header-content">
        <button type="button" className="menu-button" onClick={onMenuClick} aria-label="Toggle Menu">
          <Menu size={22} />
        </button>

        <div className="search-bar-container">
          <Search className="search-icon" size={17} />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Filter alerts, events, or appliances..."
            className="search-input"
            aria-label="Filter dashboard items"
          />
        </div>

        <div className="header-right">
          <div className={`status-pill ${hasFault ? 'fault' : connectionState === 'live' ? 'live' : 'warn'}`}>
            {hasFault ? <AlertTriangle size={14} /> : <CheckCircle2 size={14} />}
            <span>{hasFault ? 'Fault Active' : connectionState === 'live' ? 'Live Telemetry' : 'Reconnecting'}</span>
          </div>

          <button
            type="button"
            className="theme-toggle-button"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>

          <button
            type="button"
            className="notification-button"
            onClick={onNotificationClick}
            aria-label="Toggle Notifications"
          >
            <Bell size={20} />
            {unreadCount > 0 && <span className="notification-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>}
          </button>

          <button
            type="button"
            className="user-menu user-menu-btn"
            onClick={onProfileClick}
            title={`Open profile settings (${user?.email || 'Operator'})`}
            aria-label="Open profile settings"
          >
            <div className="user-avatar-initials">{initials}</div>
            <div className="user-meta">
              <span className="user-name">{user?.name || 'Operator'}</span>
              <span className="user-role">{user?.role || 'operator'}</span>
            </div>
          </button>

          <button type="button" onClick={onLogout} className="logout-button" title="Sign Out" aria-label="Sign Out">
            <LogOut size={19} />
          </button>
        </div>
      </div>
    </header>
  );
}
