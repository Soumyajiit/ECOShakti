import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Sun, User, Mail, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import GoogleSignInButton from '../components/Auth/GoogleSignInButton';

export default function RegisterPage() {
  const [inputs, setInputs] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { register, loginWithGoogle } = useAuth();
  const navigate = useNavigate();

  const handleGoogleCredential = async (credential) => {
    setSubmitting(true);
    setError('');
    try {
      await loginWithGoogle(credential);
      navigate('/');
    } catch (err) {
      setError(err.message || 'Google sign-up failed.');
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
    if (inputs.password.length < 8 || !/[A-Za-z]/.test(inputs.password) || !/\d/.test(inputs.password)) {
      setError('Password must be at least 8 characters and include both letters and numbers.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      await register({
        name: inputs.name.trim(),
        email: inputs.email.trim(),
        password: inputs.password,
      });
      navigate('/');
    } catch (err) {
      setError(err.message || 'Registration failed. Please try again.');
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

        <p className="auth-subtitle">Create an operator account to monitor and control your microgrid.</p>

        {error && <div className="error-message" role="alert">{error}</div>}

        <form className="auth-form" onSubmit={handleSubmit}>
          <div className="input-group">
            <User className="input-icon" size={16} />
            <input
              type="text"
              name="name"
              value={inputs.name}
              onChange={onChange}
              className="auth-input"
              placeholder="Full Name"
              minLength={2}
              maxLength={60}
              required
            />
          </div>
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
              placeholder="Password (min 8 chars, letters + numbers)"
              autoComplete="new-password"
              minLength={8}
              required
            />
          </div>
          <button type="submit" className="auth-button" disabled={submitting}>
            {submitting ? 'Creating Account...' : 'Create Account'}
          </button>
        </form>

        <div className="auth-divider"><span>or sign up quickly</span></div>

        <GoogleSignInButton
          onCredential={handleGoogleCredential}
          onError={(msg) => setError(msg)}
          disabled={submitting}
          text="signup_with"
        />

        <div className="auth-security-note">
          <ShieldCheck size={14} />
          <span>Bcrypt-hashed credentials · Pre-seeded smart load profile</span>
        </div>

        <p className="auth-link">
          Already have an account? <Link to="/login">Log In</Link>
        </p>
      </div>
    </div>
  );
}
