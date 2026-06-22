'use client';

import React, { useState, useEffect } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';

export default function MfaChallengePage() {
  const router = useRouter();
  const [mfaToken, setMfaToken] = useState('');
  const [isBackup, setIsBackup] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');

    const token = mfaToken.trim();
    if (!token) {
      setError(isBackup ? 'Backup code is required.' : 'MFA code is required.');
      setLoading(false);
      return;
    }

    const result = await signIn('credentials', {
      redirect: false,
      mfaToken: token,
    });

    setLoading(false);

    if (!result) {
      setError('MFA validation failed.');
      return;
    }

    if (result.error) {
      setError(result.error);
    } else if (result.ok) {
      router.push('/dashboard');
    }
  }

  return (
    <div style={{
      minHeight: '100vh', background: '#0a0a0f',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontFamily: "'Inter', -apple-system, sans-serif",
    }}>
      <div style={{
        width: '100%', maxWidth: 420, padding: 40,
        background: '#13131a', border: '1px solid #1e1e2e',
        borderRadius: 16, boxShadow: '0 25px 60px rgba(0,0,0,0.6)',
      }}>
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <div style={{
            fontSize: 28, fontWeight: 800, letterSpacing: '-0.5px',
            background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
            WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
          }}>Radha AI</div>
          <p style={{ color: '#6b6b80', fontSize: 14, marginTop: 8 }}>
            {isBackup ? 'Enter a single-use backup code' : 'Two-Factor Authentication Required'}
          </p>
        </div>

        {error && (
          <div style={{
            background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)',
            borderRadius: 8, padding: '10px 14px', color: '#f87171',
            fontSize: 13, marginBottom: 20,
          }}>{error}</div>
        )}

        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: 24 }}>
            <label style={{ display: 'block', color: '#8a8a9a', fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 }}>
              {isBackup ? 'Backup Code (8 characters)' : '6-Digit Code'}
            </label>
            <input
              type="text" value={mfaToken}
              onChange={e => setMfaToken(isBackup ? e.target.value : e.target.value.replace(/\D/g, '').substring(0, 6))}
              placeholder={isBackup ? 'XXXXXXXX' : '000000'}
              maxLength={isBackup ? 8 : 6}
              autoFocus
              style={{
                width: '100%', padding: '12px', background: '#0a0a0f',
                border: '1px solid #2a2a3a', borderRadius: 8, color: '#e4e4ef',
                fontSize: isBackup ? 18 : 24, outline: 'none', textAlign: 'center',
                letterSpacing: isBackup ? 4 : 8, boxSizing: 'border-box',
              }}
            />
            <div style={{ textAlign: 'center', marginTop: 16 }}>
              <button
                type="button"
                onClick={() => {
                  setIsBackup(!isBackup);
                  setMfaToken('');
                  setError('');
                }}
                style={{
                  background: 'none', border: 'none', color: '#6366f1',
                  fontSize: 13, cursor: 'pointer', outline: 'none', padding: 0,
                }}
              >
                {isBackup ? 'Use authenticator code instead' : 'Use a backup code instead'}
              </button>
            </div>
          </div>

          <button
            type="submit" disabled={loading}
            style={{
              width: '100%', padding: '12px', borderRadius: 8, border: 'none',
              background: loading ? '#3a3a50' : 'linear-gradient(135deg, #6366f1, #8b5cf6)',
              color: '#fff', fontSize: 15, fontWeight: 600, cursor: loading ? 'not-allowed' : 'pointer',
              transition: 'opacity 0.2s', marginBottom: 16,
            }}
          >
            {loading ? 'Verifying…' : 'Verify & Sign In'}
          </button>
          
          <div style={{ textAlign: 'center' }}>
            <button
              type="button"
              onClick={() => {
                router.push('/login');
              }}
              style={{
                background: 'none', border: 'none', color: '#6b6b80',
                fontSize: 13, cursor: 'pointer', outline: 'none', padding: 0,
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
