'use client';

import React, { useState } from 'react';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage('');
    setError('');

    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });

      if (!res.ok) {
        throw new Error('Something went wrong. Please try again.');
      }

      setMessage('If that email is registered, we have sent a password reset link.');
    } catch (err: any) {
      setError(err.message || 'Failed to request password reset.');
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
            Recover your account password
          </p>
        </div>

        {message && (
          <div style={{
            background: 'rgba(249,115,22,0.05)', border: '1px solid rgba(249,115,22,0.25)',
            borderRadius: 8, padding: '10px 14px', color: '#ea580c',
            fontSize: 13, marginBottom: 20,
          }}>{message}</div>
        )}

        {error && (
          <div style={{
            background: 'rgba(239,68,68,0.05)', border: '1px solid rgba(239,68,68,0.2)',
            borderRadius: 8, padding: '10px 14px', color: '#dc2626',
            fontSize: 13, marginBottom: 20,
          }}>{error}</div>
        )}

        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: 24 }}>
            <label style={{ display: 'block', color: '#475569', fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 }}>Email Address</label>
            <input
              type="email" value={email} onChange={e => setEmail(e.target.value)}
              required autoFocus placeholder="admin@hotel.com"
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
            {loading ? 'Sending Link…' : 'Send Reset Link'}
          </button>

          <div style={{ textAlign: 'center' }}>
            <a href="/login" style={{ color: '#f97316', fontSize: 13, textDecoration: 'none', fontWeight: 600 }}>
              Back to Sign In
            </a>
          </div>
        </form>
      </div>
    </div>
  );
}
