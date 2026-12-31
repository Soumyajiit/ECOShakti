import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Sun, Mail, Lock, ShieldCheck, Zap } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import GoogleSignInButton from '../components/Auth/GoogleSignInButton';

export default function LoginPage() {
  const [inputs, setInputs] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { login, loginWithGoogle } = useAuth();
  const navigate = useNavigate();

  const handleGoogleCredential = async (credential) => {
    setSubmitting(true);
    setError('');
    try {
      await loginWithGoogle(credential);
      navigate('/');
    } catch (err) {
      setError(err.message || 'Google sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const onChange = (e) => {
    setInputs((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    if (error) setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await login({ email: inputs.email, password: inputs.password });
      navigate('/');
    } catch (err) {
      setError(err.message || 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async () => {
    setSubmitting(true);
    setError('');
    try {
      await login({ email: 'demo@ecoshakti.local', password: 'EcoDemo2026!' });
      navigate('/');
    } catch (err) {
      setError(err.message || 'Demo login failed. Ensure backend server is running.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-container">
      <div className="auth-card">
        <div className="auth-header">
          <div className="auth-logo-badge">
            <Sun size={26} />
          </div>
          <div>
            <h1 className="auth-title">ECOSHAKTI</h1>
            <p className="auth-tagline">Smart Microgrid Telemetry & Control</p>
          </div>
        </div>

        <p className="auth-subtitle">Sign in to access live solar, BESS, and grid telemetry.</p>

        {error && <div className="error-message" role="alert">{error}</div>}

        <form className="auth-form" onSubmit={handleSubmit}>
          <div className="input-group">
            <Mail className="input-icon" size={16} />
            <input
              type="email"
              name="email"
              value={inputs.email}
              onChange={onChange}
              className="auth-input"
              placeholder="Email Address"
              autoComplete="email"
              required
            />
          </div>
          <div className="input-group">
            <Lock className="input-icon" size={16} />
            <input
              type="password"
              name="password"
              value={inputs.password}
              onChange={onChange}
              className="auth-input"
              placeholder="Password"
              autoComplete="current-password"
              required
            />
          </div>
          <button type="submit" className="auth-button" disabled={submitting}>
            {submitting ? 'Signing in...' : 'Log In'}
          </button>
        </form>

        <div className="auth-divider"><span>or continue with</span></div>

        <GoogleSignInButton
          onCredential={handleGoogleCredential}
          onError={(msg) => setError(msg)}
          disabled={submitting}
          text="continue_with"
        />

        <button
          type="button"
          className="demo-login-button"
          onClick={handleDemoLogin}
          disabled={submitting}
        >
          <Zap size={16} />
          Demo Operator Login
        </button>

        <div className="auth-security-note">
          <ShieldCheck size={14} />
          <span>JWT-authenticated session · Rate-limited · Local/Mongo persistence</span>
        </div>

        <p className="auth-link">
          Need an operator account? <Link to="/register">Sign Up</Link>
        </p>
      </div>
    </div>
  );
}
