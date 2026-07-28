'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

function ResetPasswordContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token');

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  
  // Strength states
  const [strength, setStrength] = useState({ score: 0, label: 'Very Weak', color: '#ef4444' });

  useEffect(() => {
    evaluatePasswordStrength(newPassword);
  }, [newPassword]);

  function evaluatePasswordStrength(password: string) {
    if (!password) {
      setStrength({ score: 0, label: 'Very Weak', color: '#ef4444' });
      return;
    }

    let score = 0;
    if (password.length >= 8) score++;
    if (/[A-Z]/.test(password)) score++;
    if (/[a-z]/.test(password)) score++;
    if (/[0-9]/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;

    let label = 'Very Weak';
    let color = '#ef4444'; // Red

    if (score === 2) {
      label = 'Weak';
      color = '#f97316'; // Orange
    } else if (score === 3) {
      label = 'Medium';
      color = '#eab308'; // Yellow
    } else if (score === 4) {
      label = 'Strong';
      color = '#10b981'; // Green
    } else if (score === 5) {
      label = 'Very Strong';
      color = '#06b6d4'; // Cyan
    }

    setStrength({ score, label, color });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!token) {
      setError('Reset token is missing from the URL.');
      return;
    }

    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);

    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, new_password: newPassword }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to reset password.');
      }

      setSuccess('Your password has been reset successfully. Redirecting...');
      setTimeout(() => {
        router.push('/login');
      }, 3000);
    } catch (err: any) {
      setError(err.message || 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{
      minHeight: '100vh', background: '#f8fafc',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontFamily: "'Inter', -apple-system, sans-serif",
    }}>
      <div style={{
        width: '100%', maxWidth: 420, padding: 40,
        background: '#ffffff', border: '1px solid #e2e8f0',
        borderRadius: 16, boxShadow: '0 20px 40px rgba(0,0,0,0.04), 0 1px 3px rgba(0,0,0,0.02)',
      }}>
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <div style={{
            fontSize: 28, fontWeight: 800, letterSpacing: '-0.5px',
            background: 'linear-gradient(135deg, #f97316, #ea580c)',
            WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
          }}>JJ Nexus</div>
          <p style={{ color: '#475569', fontSize: 14, marginTop: 8 }}>
            Set a new secure password
          </p>
        </div>

        {success && (
          <div style={{
            background: 'rgba(16,185,129,0.05)', border: '1px solid rgba(16,185,129,0.2)',
            borderRadius: 8, padding: '10px 14px', color: '#059669',
            fontSize: 13, marginBottom: 20,
          }}>{success}</div>
        )}

        {error && (
          <div style={{
            background: 'rgba(239,68,68,0.05)', border: '1px solid rgba(239,68,68,0.2)',
            borderRadius: 8, padding: '10px 14px', color: '#dc2626',
            fontSize: 13, marginBottom: 20,
          }}>{error}</div>
        )}

        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'block', color: '#475569', fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 }}>New Password</label>
            <input
              type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)}
              required autoFocus placeholder="••••••••"
              style={{
                width: '100%', padding: '11px 14px', background: '#f8fafc',
                border: '1px solid #cbd5e1', borderRadius: 8, color: '#0f172a',
                fontSize: 14, outline: 'none', boxSizing: 'border-box',
              }}
            />
            {newPassword && (
              <div style={{ marginTop: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#475569', marginBottom: 4 }}>
                  <span>Strength: <strong>{strength.label}</strong></span>
                </div>
                <div style={{ height: 4, background: '#e2e8f0', borderRadius: 2, overflow: 'hidden' }}>
                  <div style={{
                    height: '100%',
                    width: `${(strength.score / 5) * 100}%`,
                    background: strength.color,
                    transition: 'width 0.3s, background-color 0.3s',
                  }} />
                </div>
              </div>
            )}
          </div>

          <div style={{ marginBottom: 24 }}>
            <label style={{ display: 'block', color: '#475569', fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 }}>Confirm New Password</label>
            <input
              type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)}
              required placeholder="••••••••"
              style={{
                width: '100%', padding: '11px 14px', background: '#f8fafc',
                border: '1px solid #cbd5e1', borderRadius: 8, color: '#0f172a',
                fontSize: 14, outline: 'none', boxSizing: 'border-box',
              }}
            />
          </div>

          <button
            type="submit" disabled={loading}
            style={{
              width: '100%', padding: '12px', borderRadius: 8, border: 'none',
              background: loading ? 'rgba(249,115,22,0.4)' : 'linear-gradient(135deg, #f97316, #ea580c)',
              color: '#fff', fontSize: 15, fontWeight: 600, cursor: loading ? 'not-allowed' : 'pointer',
              transition: 'opacity 0.2s', marginBottom: 16,
            }}
          >
            {loading ? 'Resetting Password…' : 'Reset Password'}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={
      <div style={{
        minHeight: '100vh', background: '#f8fafc',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontFamily: "'Inter', -apple-system, sans-serif",
      }}>
        <div style={{ color: '#475569', fontSize: 16 }}>Loading...</div>
      </div>
    }>
      <ResetPasswordContent />
    </Suspense>
  );
}
