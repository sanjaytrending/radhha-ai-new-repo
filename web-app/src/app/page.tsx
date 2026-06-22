'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter, useSearchParams } from 'next/navigation';

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfaToken, setMfaToken] = useState('');
  const [step, setStep] = useState<'credentials' | 'mfa'>('credentials');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const err = searchParams.get('error');
    if (err === 'MFA_REQUIRED') setStep('mfa');
    else if (err) setError('Invalid email or password.');
  }, [searchParams]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const challengeRes = await fetch('/api/auth/mfa/challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      if (!challengeRes.ok) {
        const errData = await challengeRes.json().catch(() => ({}));
        setError(errData.error || 'Invalid credentials.');
        setLoading(false);
        return;
      }

      const challengeData = await challengeRes.json();
      if (challengeData.mfa_required) {
        // Securely redirect to MFA challenge page (HttpOnly cookie set)
        // No plaintext password or email is stored in sessionStorage!
        router.push('/mfa-challenge');
      } else {
        // Authenticate directly via NextAuth credentials since MFA is not active
        const result = await signIn('credentials', {
          redirect: false,
          email,
          password,
        });
        setLoading(false);
        if (result?.error) {
          setError(result.error);
        } else if (result?.ok) {
          router.push('/dashboard');
        }
      }
    } catch (err) {
      setError('An error occurred during authentication.');
      setLoading(false);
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
            {step === 'mfa' ? 'Enter your 6-digit authenticator code' : 'Sign in to your account'}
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
          {step === 'credentials' && (
            <>
              <div style={{ marginBottom: 16 }}>
                <label style={{ display: 'block', color: '#8a8a9a', fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 }}>Email</label>
                <input
                  id="login-email" type="email" value={email} onChange={e => setEmail(e.target.value)}
                  required autoFocus placeholder="admin@hotel.com"
                  style={{
                    width: '100%', padding: '11px 14px', background: '#0a0a0f',
                    border: '1px solid #2a2a3a', borderRadius: 8, color: '#e4e4ef',
                    fontSize: 14, outline: 'none', boxSizing: 'border-box',
                  }}
                />
              </div>
              <div style={{ marginBottom: 8 }}>
                <label style={{ display: 'block', color: '#8a8a9a', fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 }}>Password</label>
                <input
                  id="login-password" type="password" value={password}
                  onChange={e => setPassword(e.target.value)} required placeholder="••••••••"
                  style={{
                    width: '100%', padding: '11px 14px', background: '#0a0a0f',
                    border: '1px solid #2a2a3a', borderRadius: 8, color: '#e4e4ef',
                    fontSize: 14, outline: 'none', boxSizing: 'border-box',
                  }}
                />
              </div>
              <div style={{ textAlign: 'right', marginBottom: 24 }}>
                <a href="/forgot-password" style={{ color: '#6366f1', fontSize: 13, textDecoration: 'none' }}>
                  Forgot password?
                </a>
              </div>
            </>
          )}

          {step === 'mfa' && (
            <div style={{ marginBottom: 24 }}>
              <label style={{ display: 'block', color: '#8a8a9a', fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 }}>Authenticator Code</label>
              <input
                id="login-mfa" type="text" value={mfaToken}
                onChange={e => setMfaToken(e.target.value.replace(/\D/g, '').substring(0, 6))}
                maxLength={6} placeholder="000000" autoFocus inputMode="numeric"
                style={{
                  width: '100%', padding: '14px', background: '#0a0a0f',
                  border: '1px solid #2a2a3a', borderRadius: 8, color: '#e4e4ef',
                  fontSize: 24, outline: 'none', textAlign: 'center', letterSpacing: 8,
                  boxSizing: 'border-box',
                }}
              />
              <div style={{ textAlign: 'center', marginTop: 12 }}>
                <a href="/mfa-backup" style={{ color: '#6366f1', fontSize: 13, textDecoration: 'none' }}>
                  Use a backup code instead
                </a>
              </div>
            </div>
          )}

          <button
            id="login-submit" type="submit" disabled={loading}
            style={{
              width: '100%', padding: '12px', borderRadius: 8, border: 'none',
              background: loading ? '#3a3a50' : 'linear-gradient(135deg, #6366f1, #8b5cf6)',
              color: '#fff', fontSize: 15, fontWeight: 600, cursor: loading ? 'not-allowed' : 'pointer',
              transition: 'opacity 0.2s',
            }}
          >
            {loading ? 'Signing in…' : step === 'mfa' ? 'Verify' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={
      <div style={{
        minHeight: '100vh', background: '#0a0a0f',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontFamily: "'Inter', -apple-system, sans-serif",
      }}>
        <div style={{ color: '#6b6b80', fontSize: 16 }}>Loading...</div>
      </div>
    }>
      <LoginContent />
    </Suspense>
  );
}
