import React, { useEffect, useRef, useState } from 'react';
import { apiRequest } from '../../api/client';

const GIS_SCRIPT_ID = 'google-identity-services-script';
const GIS_SRC = 'https://accounts.google.com/gsi/client';

function loadGoogleScript() {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.id) {
      resolve(window.google);
      return;
    }
    const existing = document.getElementById(GIS_SCRIPT_ID);
    if (existing) {
      existing.addEventListener('load', () => resolve(window.google), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Sign-In')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.id = GIS_SCRIPT_ID;
    script.src = GIS_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(window.google);
    script.onerror = () => reject(new Error('Failed to load Google Sign-In'));
    document.head.appendChild(script);
  });
}

export default function GoogleSignInButton({ onCredential, onError, disabled = false, text = 'continue_with' }) {
  const buttonRef = useRef(null);
  const [clientId, setClientId] = useState(() => (process.env.REACT_APP_GOOGLE_CLIENT_ID || '').trim());
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (clientId) return undefined;
    let active = true;
    apiRequest('/api/auth/google/config', { token: null })
      .then((res) => {
        if (active && res?.enabled && res?.clientId) {
          setClientId(res.clientId);
        }
      })
      .catch(() => {
        // Silently ignore when backend is unreachable or Google Sign-In is disabled
      });
    return () => {
      active = false;
    };
  }, [clientId]);

  useEffect(() => {
    if (!clientId || !buttonRef.current) return undefined;
    let active = true;

    loadGoogleScript()
      .then((google) => {
        if (!active || !buttonRef.current || !google?.accounts?.id) return;
        google.accounts.id.initialize({
          client_id: clientId,
          callback: (response) => {
            if (response?.credential) {
              onCredential?.(response.credential);
            } else {
              onError?.('Google sign-in did not return a credential.');
            }
          },
          auto_select: false,
          cancel_on_tap_outside: true,
        });

        buttonRef.current.innerHTML = '';
        google.accounts.id.renderButton(buttonRef.current, {
          theme: 'outline',
          size: 'large',
          type: 'standard',
          shape: 'rectangular',
          text,
          width: Math.min(340, buttonRef.current.parentElement?.offsetWidth || 320),
          logo_alignment: 'left',
        });
        setReady(true);
      })
      .catch(() => {
        if (active) setReady(false);
      });

    return () => {
      active = false;
    };
  }, [clientId, onCredential, onError, text]);

  if (!clientId) return null;

  return (
    <div className={`google-btn-wrap ${disabled ? 'is-disabled' : ''} ${ready ? 'is-ready' : ''}`}>
      <div ref={buttonRef} className="google-btn-mount" />
    </div>
  );
}
