import React, { useState, useEffect } from 'react';
import { User, Sliders, Lock, Save, MapPin, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export default function ProfileView({ onProfileUpdated }) {
  const { user, updateProfile, changePassword } = useAuth();
  const profile = user?.profile || {};

  const [identityForm, setIdentityForm] = useState({
    name: '',
    siteName: '',
    locationName: '',
  });
  const [specsForm, setSpecsForm] = useState({
    pvKw: '4.0',
    batteryKwh: '10.0',
    batteryMinSoc: '10',
    inverterKva: '5.0',
    tariffImportPerKwh: '6.5',
    tariffExportPerKwh: '3.5',
  });
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });

  const [identityStatus, setIdentityStatus] = useState({ type: '', msg: '' });
  const [specsStatus, setSpecsStatus] = useState({ type: '', msg: '' });
  const [passwordStatus, setPasswordStatus] = useState({ type: '', msg: '' });
  const [saving, setSaving] = useState({ identity: false, specs: false, password: false });

  useEffect(() => {
    if (!user) return;
    setIdentityForm({
      name: user.name || '',
      siteName: profile.siteName || 'ECOShakti Rooftop Microgrid',
      locationName: profile.locationName || 'Bhadla Solar Park, Rajasthan',
    });
    setSpecsForm({
      pvKw: ((Number(profile.pvRatedWatts) || 4000) / 1000).toFixed(1),
      batteryKwh: ((Number(profile.batteryCapacityWh) || 10000) / 1000).toFixed(1),
      batteryMinSoc: String(Number(profile.batteryMinSoc) || 10),
      inverterKva: ((Number(profile.inverterRatedVA) || 5000) / 1000).toFixed(1),
      tariffImportPerKwh: String(profile.tariffImportPerKwh ?? 6.5),
      tariffExportPerKwh: String(profile.tariffExportPerKwh ?? 3.5),
    });
  }, [
    user,
    profile.siteName,
    profile.locationName,
    profile.pvRatedWatts,
    profile.batteryCapacityWh,
    profile.batteryMinSoc,
    profile.inverterRatedVA,
    profile.tariffImportPerKwh,
    profile.tariffExportPerKwh,
  ]);

  const handleIdentitySubmit = async (e) => {
    e.preventDefault();
    setIdentityStatus({ type: '', msg: '' });
    setSaving((s) => ({ ...s, identity: true }));
    try {
      await updateProfile({
        name: identityForm.name.trim(),
        siteName: identityForm.siteName.trim(),
        locationName: identityForm.locationName.trim(),
      });
      await onProfileUpdated?.();
      setIdentityStatus({ type: 'success', msg: 'Profile and site identity updated.' });
    } catch (err) {
      setIdentityStatus({ type: 'error', msg: err.message || 'Could not update profile.' });
    } finally {
      setSaving((s) => ({ ...s, identity: false }));
    }
  };

  const handleSpecsSubmit = async (e) => {
    e.preventDefault();
    setSpecsStatus({ type: '', msg: '' });
    const pvKw = Number(specsForm.pvKw);
    const batteryKwh = Number(specsForm.batteryKwh);
    const inverterKva = Number(specsForm.inverterKva);

    if (!Number.isFinite(pvKw) || pvKw < 0.5 || pvKw > 50) {
      setSpecsStatus({ type: 'error', msg: 'PV array size must be between 0.5 kWp and 50.0 kWp.' });
      return;
    }
    if (!Number.isFinite(batteryKwh) || batteryKwh < 1 || batteryKwh > 100) {
      setSpecsStatus({ type: 'error', msg: 'Battery capacity must be between 1.0 kWh and 100.0 kWh.' });
      return;
    }
    if (!Number.isFinite(inverterKva) || inverterKva < 0.5 || inverterKva > 60) {
      setSpecsStatus({ type: 'error', msg: 'Inverter rating must be between 0.5 kVA and 60.0 kVA.' });
      return;
    }

    setSaving((s) => ({ ...s, specs: true }));
    try {
      await updateProfile({
        pvRatedWatts: Math.round(pvKw * 1000),
        batteryCapacityWh: Math.round(batteryKwh * 1000),
        batteryMinSoc: Number(specsForm.batteryMinSoc),
        inverterRatedVA: Math.round(inverterKva * 1000),
        tariffImportPerKwh: Number(specsForm.tariffImportPerKwh),
        tariffExportPerKwh: Number(specsForm.tariffExportPerKwh),
      });
      await onProfileUpdated?.();
      setSpecsStatus({
        type: 'success',
        msg: 'Microgrid specs applied to your live digital twin and tariff calculations.',
      });
    } catch (err) {
      setSpecsStatus({ type: 'error', msg: err.message || 'Could not update microgrid specifications.' });
    } finally {
      setSaving((s) => ({ ...s, specs: false }));
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setPasswordStatus({ type: '', msg: '' });
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setPasswordStatus({ type: 'error', msg: 'New password and confirmation do not match.' });
      return;
    }
    setSaving((s) => ({ ...s, password: true }));
    try {
      await changePassword({
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setPasswordStatus({ type: 'success', msg: 'Password updated successfully.' });
    } catch (err) {
      setPasswordStatus({ type: 'error', msg: err.message || 'Could not update password.' });
    } finally {
      setSaving((s) => ({ ...s, password: false }));
    }
  };

  const initials = user?.name
    ? user.name
        .split(' ')
        .map((part) => part[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : 'OP';

  return (
    <div className="profile-view">
      <div className="page-header-row">
        <div>
          <h2 className="page-title">Profile &amp; System Settings</h2>
          <p className="page-subtitle">
            Personalize your account, microgrid hardware ratings, and utility tariffs. All changes apply only to your isolated digital twin.
          </p>
        </div>
      </div>

      <section className="card profile-summary-card">
        <div className="profile-summary-left">
          {user?.avatarUrl ? (
            <img src={user.avatarUrl} alt={user.name || 'Operator'} className="profile-avatar-img" referrerPolicy="no-referrer" />
          ) : (
            <div className="profile-avatar-lg">{initials}</div>
          )}
          <div>
            <h3 className="profile-summary-name">{user?.name || 'Operator'}</h3>
            <p className="profile-summary-email">{user?.email}</p>
            <div className="profile-summary-badges">
              <span className="status-badge info">
                <ShieldCheck size={12} /> {user?.authProvider === 'google' ? 'Google Sign-In' : user?.role || 'operator'}
              </span>
              <span className="status-badge optimal">
                <MapPin size={12} /> {profile.locationName || 'Bhadla Solar Park, Rajasthan'}
              </span>
            </div>
          </div>
        </div>
        <div className="profile-summary-metrics">
          <div className="profile-mini-stat">
            <span>PV Array</span>
            <strong>{((Number(profile.pvRatedWatts) || 4000) / 1000).toFixed(1)} kWp</strong>
          </div>
          <div className="profile-mini-stat">
            <span>Battery</span>
            <strong>{((Number(profile.batteryCapacityWh) || 10000) / 1000).toFixed(1)} kWh</strong>
          </div>
          <div className="profile-mini-stat">
            <span>Inverter</span>
            <strong>{((Number(profile.inverterRatedVA) || 5000) / 1000).toFixed(1)} kVA</strong>
          </div>
        </div>
      </section>

      <div className="profile-grid">
        <section className="card">
          <div className="card-heading-row">
            <User size={18} className="accent-orange-icon" />
            <h3 className="form-title" style={{ margin: 0 }}>Personal Profile &amp; Site Identity</h3>
          </div>
          <form className="profile-form" onSubmit={handleIdentitySubmit}>
            {identityStatus.msg && (
              <div className={identityStatus.type === 'success' ? 'inline-success' : 'inline-error'}>
                {identityStatus.msg}
              </div>
            )}
            <div className="form-group">
              <label htmlFor="profile-name">Full Name</label>
              <input
                id="profile-name"
                type="text"
                value={identityForm.name}
                onChange={(e) => setIdentityForm((f) => ({ ...f, name: e.target.value }))}
                minLength={2}
                maxLength={60}
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="profile-email">Email Address (Read-only)</label>
              <input id="profile-email" type="email" value={user?.email || ''} disabled />
            </div>
            <div className="form-group">
              <label htmlFor="profile-site">Microgrid Site Name</label>
              <input
                id="profile-site"
                type="text"
                value={identityForm.siteName}
                onChange={(e) => setIdentityForm((f) => ({ ...f, siteName: e.target.value }))}
                minLength={2}
                maxLength={80}
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="profile-location">Site Location</label>
              <input
                id="profile-location"
                type="text"
                value={identityForm.locationName}
                onChange={(e) => setIdentityForm((f) => ({ ...f, locationName: e.target.value }))}
                maxLength={80}
                placeholder="e.g. Kolkata, West Bengal"
              />
            </div>
            <button type="submit" className="submit-button profile-submit-btn" disabled={saving.identity}>
              <Save size={16} />
              <span>{saving.identity ? 'Saving...' : 'Save Profile'}</span>
            </button>
          </form>
        </section>

        <section className="card">
          <div className="card-heading-row">
            <Sliders size={18} className="accent-blue-icon" />
            <h3 className="form-title" style={{ margin: 0 }}>My Microgrid Specifications</h3>
          </div>
          <form className="profile-form" onSubmit={handleSpecsSubmit}>
            {specsStatus.msg && (
              <div className={specsStatus.type === 'success' ? 'inline-success' : 'inline-error'}>
                {specsStatus.msg}
              </div>
            )}
            <div className="form-row-2">
              <div className="form-group">
                <label htmlFor="spec-pv">PV Array Size (kWp)</label>
                <input
                  id="spec-pv"
                  type="number"
                  step="0.1"
                  min="0.5"
                  max="50"
                  value={specsForm.pvKw}
                  onChange={(e) => setSpecsForm((f) => ({ ...f, pvKw: e.target.value }))}
                  required
                />
              </div>
              <div className="form-group">
                <label htmlFor="spec-batt">Battery Capacity (kWh)</label>
                <input
                  id="spec-batt"
                  type="number"
                  step="0.5"
                  min="1"
                  max="100"
                  value={specsForm.batteryKwh}
                  onChange={(e) => setSpecsForm((f) => ({ ...f, batteryKwh: e.target.value }))}
                  required
                />
              </div>
            </div>
            <div className="form-row-2">
              <div className="form-group">
                <label htmlFor="spec-soc">Min Reserve SoC (%)</label>
                <input
                  id="spec-soc"
                  type="number"
                  step="1"
                  min="5"
                  max="50"
                  value={specsForm.batteryMinSoc}
                  onChange={(e) => setSpecsForm((f) => ({ ...f, batteryMinSoc: e.target.value }))}
                  required
                />
              </div>
              <div className="form-group">
                <label htmlFor="spec-inv">Inverter Rating (kVA)</label>
                <input
                  id="spec-inv"
                  type="number"
                  step="0.1"
                  min="0.5"
                  max="60"
                  value={specsForm.inverterKva}
                  onChange={(e) => setSpecsForm((f) => ({ ...f, inverterKva: e.target.value }))}
                  required
                />
              </div>
            </div>
            <div className="form-row-2">
              <div className="form-group">
                <label htmlFor="spec-import">Import Tariff (₹/kWh)</label>
                <input
                  id="spec-import"
                  type="number"
                  step="0.1"
                  min="0.5"
                  max="50"
                  value={specsForm.tariffImportPerKwh}
                  onChange={(e) => setSpecsForm((f) => ({ ...f, tariffImportPerKwh: e.target.value }))}
                  required
                />
              </div>
              <div className="form-group">
                <label htmlFor="spec-export">Export Tariff (₹/kWh)</label>
                <input
                  id="spec-export"
                  type="number"
                  step="0.1"
                  min="0"
                  max="50"
                  value={specsForm.tariffExportPerKwh}
                  onChange={(e) => setSpecsForm((f) => ({ ...f, tariffExportPerKwh: e.target.value }))}
                  required
                />
              </div>
            </div>
            <button type="submit" className="submit-button profile-submit-btn" disabled={saving.specs}>
              <Save size={16} />
              <span>{saving.specs ? 'Applying...' : 'Apply Specs to My Twin'}</span>
            </button>
          </form>
        </section>

        <section className="card profile-password-card">
          <div className="card-heading-row">
            <Lock size={18} className="accent-orange-icon" />
            <h3 className="form-title" style={{ margin: 0 }}>Change Password</h3>
          </div>
          <form className="profile-form" onSubmit={handlePasswordSubmit}>
            {passwordStatus.msg && (
              <div className={passwordStatus.type === 'success' ? 'inline-success' : 'inline-error'}>
                {passwordStatus.msg}
              </div>
            )}
            <div className="form-group">
              <label htmlFor="pw-current">Current Password</label>
              <input
                id="pw-current"
                type="password"
                autoComplete="current-password"
                value={passwordForm.currentPassword}
                onChange={(e) => setPasswordForm((f) => ({ ...f, currentPassword: e.target.value }))}
                required
              />
            </div>
            <div className="form-row-2">
              <div className="form-group">
                <label htmlFor="pw-new">New Password</label>
                <input
                  id="pw-new"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  value={passwordForm.newPassword}
                  onChange={(e) => setPasswordForm((f) => ({ ...f, newPassword: e.target.value }))}
                  placeholder="Min 8 chars, letter + number"
                  required
                />
              </div>
              <div className="form-group">
                <label htmlFor="pw-confirm">Confirm New Password</label>
                <input
                  id="pw-confirm"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  value={passwordForm.confirmPassword}
                  onChange={(e) => setPasswordForm((f) => ({ ...f, confirmPassword: e.target.value }))}
                  required
                />
              </div>
            </div>
            <button type="submit" className="submit-button profile-submit-btn" disabled={saving.password}>
              <Lock size={16} />
              <span>{saving.password ? 'Updating...' : 'Update Password'}</span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
