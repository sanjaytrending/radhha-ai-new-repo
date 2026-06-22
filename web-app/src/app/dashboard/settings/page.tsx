'use client';

import React, { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';

interface UserSessionData {
  id: string;
  device_name: string;
  location: string;
  ip_address: string;
  last_active: string;
  created_at: string;
  is_current: boolean;
}

export default function SettingsPage() {
  const { data: session } = useSession();
  const [activeTab, setActiveTab] = useState<'profile' | 'security' | 'sessions'>('profile');
  
  // Profile settings
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('');

  // Security password settings
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passError, setPassError] = useState('');
  const [passSuccess, setPassSuccess] = useState('');
  const [passLoading, setPassLoading] = useState('');

  // Security MFA settings
  const [mfaEnabled, setMfaEnabled] = useState(false);
  const [mfaLoading, setMfaLoading] = useState(false);
  const [mfaError, setMfaError] = useState('');
  const [mfaSetupData, setMfaSetupData] = useState<{
    secret: string;
    qr_code_url: string;
    backup_codes: string[];
  } | null>(null);
  const [totpVerifyToken, setTotpVerifyToken] = useState('');
  const [confirmPasswordMfa, setConfirmPasswordMfa] = useState('');
  
  // Sessions settings
  const [userSessions, setUserSessions] = useState<UserSessionData[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState('');

  // Load user data & sessions
  useEffect(() => {
    if (session?.user) {
      setName(session.user.name || 'Radha AI User');
      setEmail(session.user.email || '');
      setRole((session.user as any).role || 'Staff');
    }
    fetchMfaStatus();
    fetchActiveSessions();
  }, [session]);

  async function fetchMfaStatus() {
    try {
      const res = await fetch('/api/auth/mfa/setup');
      if (res.ok) {
        const data = await res.json();
        setMfaEnabled(data.mfa_enabled);
      }
    } catch (err) {
      console.error('MFA status fetch failed:', err);
    }
  }

  async function fetchActiveSessions() {
    setSessionsLoading(true);
    setSessionsError('');
    try {
      const res = await fetch('/api/auth/session/revoke');
      const data = await res.json();
      if (res.ok) {
        setUserSessions(data.sessions || []);
      } else {
        setSessionsError(data.error || 'Failed to load sessions.');
      }
    } catch (err) {
      setSessionsError('Failed to fetch active sessions.');
    } finally {
      setSessionsLoading(false);
    }
  }

  // Handle Password Change
  async function handlePasswordChange(e: React.FormEvent) {
    e.preventDefault();
    setPassError('');
    setPassSuccess('');

    if (newPassword.length < 8) {
      setPassError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPassError('New passwords do not match.');
      return;
    }

    setPassLoading('updating');
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update password.');
      }

      setPassSuccess('Password updated successfully.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      setPassError(err.message || 'Password update failed.');
    } finally {
      setPassLoading('');
    }
  }

  // Setup MFA (Initiate)
  async function handleMfaSetupInit() {
    setMfaError('');
    setMfaSetupData(null);
    try {
      const res = await fetch('/api/auth/mfa/setup', { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setMfaSetupData(data);
      } else {
        setMfaError(data.error || 'Failed to initialize MFA setup.');
      }
    } catch (err) {
      setMfaError('Failed to start MFA setup.');
    }
  }

  // Confirm and Enable MFA
  async function handleMfaConfirm(e: React.FormEvent) {
    e.preventDefault();
    setMfaError('');
    if (!totpVerifyToken) return;

    try {
      const res = await fetch('/api/auth/mfa/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          totp_token: totpVerifyToken,
          backup_codes: mfaSetupData?.backup_codes || [],
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setMfaEnabled(true);
        setMfaSetupData(null);
        setTotpVerifyToken('');
      } else {
        setMfaError(data.error || 'MFA validation failed.');
      }
    } catch (err) {
      setMfaError('Failed to verify MFA code.');
    }
  }

  // Disable MFA
  async function handleMfaDisable(e: React.FormEvent) {
    e.preventDefault();
    setMfaError('');
    if (!confirmPasswordMfa || !totpVerifyToken) {
      setMfaError('Password and verification code are required to disable MFA.');
      return;
    }

    try {
      const res = await fetch('/api/auth/mfa/disable', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password: confirmPasswordMfa,
          totp_token: totpVerifyToken,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setMfaEnabled(false);
        setConfirmPasswordMfa('');
        setTotpVerifyToken('');
      } else {
        setMfaError(data.error || 'Failed to disable MFA.');
      }
    } catch (err) {
      setMfaError('Failed to disable Two-Factor Authentication.');
    }
  }

  // Revoke Session
  async function handleRevokeSession(sessionId: string) {
    try {
      const res = await fetch('/api/auth/session/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetSessionId: sessionId }),
      });
      if (res.ok) {
        fetchActiveSessions();
      }
    } catch (err) {
      console.error('Failed to revoke session:', err);
    }
  }

  // Revoke All Sessions
  async function handleRevokeAllSessions() {
    if (!confirm('Are you sure you want to log out all other devices?')) return;
    try {
      const res = await fetch('/api/auth/session/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revokeAll: true }),
      });
      if (res.ok) {
        fetchActiveSessions();
      }
    } catch (err) {
      console.error('Failed to revoke all sessions:', err);
    }
  }

  return (
    <div style={{
      padding: '40px', background: '#0a0a0f', minHeight: '100vh', color: '#e4e4ef',
      fontFamily: "'Inter', -apple-system, sans-serif"
    }}>
      <div style={{ maxWidth: '800px', margin: '0 auto' }}>
        <h1 style={{ fontSize: '28px', fontWeight: 'bold', marginBottom: '24px', background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
          Account Settings
        </h1>

        {/* Tab navigation */}
        <div style={{ display: 'flex', borderBottom: '1px solid #1e1e2e', marginBottom: '32px' }}>
          <button onClick={() => setActiveTab('profile')} style={{ padding: '12px 24px', background: 'none', border: 'none', borderBottom: activeTab === 'profile' ? '2px solid #6366f1' : '2px solid transparent', color: activeTab === 'profile' ? '#6366f1' : '#8a8a9a', fontWeight: '600', cursor: 'pointer' }}>Profile</button>
          <button onClick={() => setActiveTab('security')} style={{ padding: '12px 24px', background: 'none', border: 'none', borderBottom: activeTab === 'security' ? '2px solid #6366f1' : '2px solid transparent', color: activeTab === 'security' ? '#6366f1' : '#8a8a9a', fontWeight: '600', cursor: 'pointer' }}>Security</button>
          <button onClick={() => setActiveTab('sessions')} style={{ padding: '12px 24px', background: 'none', border: 'none', borderBottom: activeTab === 'sessions' ? '2px solid #6366f1' : '2px solid transparent', color: activeTab === 'sessions' ? '#6366f1' : '#8a8a9a', fontWeight: '600', cursor: 'pointer' }}>Active Sessions</button>
        </div>

        {/* PROFILE TAB */}
        {activeTab === 'profile' && (
          <div style={{ background: '#13131a', border: '1px solid #1e1e2e', borderRadius: '12px', padding: '32px' }}>
            <h2 style={{ fontSize: '20px', fontWeight: '600', marginBottom: '20px' }}>Profile Information</h2>
            <div style={{ display: 'grid', gap: '20px' }}>
              <div>
                <label style={{ display: 'block', color: '#8a8a9a', fontSize: '12px', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '6px' }}>Name</label>
                <div style={{ padding: '12px', background: '#0a0a0f', border: '1px solid #2a2a3a', borderRadius: '8px', color: '#e4e4ef' }}>{name}</div>
              </div>
              <div>
                <label style={{ display: 'block', color: '#8a8a9a', fontSize: '12px', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '6px' }}>Email</label>
                <div style={{ padding: '12px', background: '#0a0a0f', border: '1px solid #2a2a3a', borderRadius: '8px', color: '#e4e4ef' }}>{email}</div>
              </div>
              <div>
                <label style={{ display: 'block', color: '#8a8a9a', fontSize: '12px', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '6px' }}>Assigned Role</label>
                <div style={{ padding: '12px 16px', background: 'rgba(99, 102, 241, 0.1)', border: '1px solid rgba(99, 102, 241, 0.3)', borderRadius: '20px', color: '#818cf8', display: 'inline-block', fontSize: '13px', fontWeight: '600' }}>{role}</div>
              </div>
            </div>
          </div>
        )}

        {/* SECURITY TAB */}
        {activeTab === 'security' && (
          <div style={{ display: 'grid', gap: '32px' }}>
            {/* Password Change Form */}
            <div style={{ background: '#13131a', border: '1px solid #1e1e2e', borderRadius: '12px', padding: '32px' }}>
              <h2 style={{ fontSize: '20px', fontWeight: '600', marginBottom: '20px' }}>Update Password</h2>
              {passSuccess && <div style={{ background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.3)', color: '#34d399', padding: '10px 14px', borderRadius: '8px', fontSize: '13px', marginBottom: '20px' }}>{passSuccess}</div>}
              {passError && <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', color: '#f87171', padding: '10px 14px', borderRadius: '8px', fontSize: '13px', marginBottom: '20px' }}>{passError}</div>}
              
              <form onSubmit={handlePasswordChange}>
                <div style={{ display: 'grid', gap: '16px', marginBottom: '24px' }}>
                  <div>
                    <label style={{ display: 'block', color: '#8a8a9a', fontSize: '12px', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '6px' }}>Current Password</label>
                    <input type="password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} required placeholder="••••••••" style={{ width: '100%', padding: '11px 14px', background: '#0a0a0f', border: '1px solid #2a2a3a', borderRadius: '8px', color: '#e4e4ef', boxSizing: 'border-box' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', color: '#8a8a9a', fontSize: '12px', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '6px' }}>New Password</label>
                    <input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} required placeholder="••••••••" style={{ width: '100%', padding: '11px 14px', background: '#0a0a0f', border: '1px solid #2a2a3a', borderRadius: '8px', color: '#e4e4ef', boxSizing: 'border-box' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', color: '#8a8a9a', fontSize: '12px', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '6px' }}>Confirm New Password</label>
                    <input type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required placeholder="••••••••" style={{ width: '100%', padding: '11px 14px', background: '#0a0a0f', border: '1px solid #2a2a3a', borderRadius: '8px', color: '#e4e4ef', boxSizing: 'border-box' }} />
                  </div>
                </div>
                <button type="submit" disabled={!!passLoading} style={{ padding: '12px 24px', background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', border: 'none', borderRadius: '8px', color: '#fff', fontWeight: '600', cursor: 'pointer' }}>
                  {passLoading ? 'Updating…' : 'Update Password'}
                </button>
              </form>
            </div>

            {/* MFA Setup/Disable */}
            <div style={{ background: '#13131a', border: '1px solid #1e1e2e', borderRadius: '12px', padding: '32px' }}>
              <h2 style={{ fontSize: '20px', fontWeight: '600', marginBottom: '8px' }}>Two-Factor Authentication (2FA)</h2>
              <p style={{ color: '#8a8a9a', fontSize: '14px', marginBottom: '24px' }}>Two-factor authentication adds an extra layer of security to your account by requiring an authenticator code at sign in.</p>

              {mfaError && <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', color: '#f87171', padding: '10px 14px', borderRadius: '8px', fontSize: '13px', marginBottom: '20px' }}>{mfaError}</div>}

              {mfaEnabled ? (
                /* MFA Enabled view -> allow disabling */
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#10b981', fontWeight: '600', marginBottom: '20px', fontSize: '15px' }}>
                    <span style={{ height: '8px', width: '8px', borderRadius: '50%', background: '#10b981' }} />
                    MFA is currently enabled on your account
                  </div>
                  
                  <form onSubmit={handleMfaDisable} style={{ borderTop: '1px solid #1e1e2e', paddingTop: '20px' }}>
                    <h3 style={{ fontSize: '15px', fontWeight: '600', marginBottom: '12px' }}>Disable Two-Factor Authentication</h3>
                    <div style={{ display: 'grid', gap: '16px', maxWidth: '360px', marginBottom: '20px' }}>
                      <div>
                        <label style={{ display: 'block', color: '#8a8a9a', fontSize: '12px', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '6px' }}>Current Password</label>
                        <input type="password" value={confirmPasswordMfa} onChange={e => setConfirmPasswordMfa(e.target.value)} required placeholder="••••••••" style={{ width: '100%', padding: '11px 14px', background: '#0a0a0f', border: '1px solid #2a2a3a', borderRadius: '8px', color: '#e4e4ef', boxSizing: 'border-box' }} />
                      </div>
                      <div>
                        <label style={{ display: 'block', color: '#8a8a9a', fontSize: '12px', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '6px' }}>6-Digit TOTP Code</label>
                        <input type="text" value={totpVerifyToken} onChange={e => setTotpVerifyToken(e.target.value.replace(/\D/g, ''))} maxLength={6} required placeholder="000000" style={{ width: '100%', padding: '11px 14px', background: '#0a0a0f', border: '1px solid #2a2a3a', borderRadius: '8px', color: '#e4e4ef', boxSizing: 'border-box', letterSpacing: '2px' }} />
                      </div>
                    </div>
                    <button type="submit" style={{ padding: '12px 24px', background: '#ef4444', border: 'none', borderRadius: '8px', color: '#fff', fontWeight: '600', cursor: 'pointer' }}>Disable MFA</button>
                  </form>
                </div>
              ) : (
                /* MFA Disabled view -> allow setup */
                <div>
                  {!mfaSetupData ? (
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#ef4444', fontWeight: '600', marginBottom: '20px', fontSize: '15px' }}>
                        <span style={{ height: '8px', width: '8px', borderRadius: '50%', background: '#ef4444' }} />
                        MFA is currently disabled
                      </div>
                      <button onClick={handleMfaSetupInit} style={{ padding: '12px 24px', background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', border: 'none', borderRadius: '8px', color: '#fff', fontWeight: '600', cursor: 'pointer' }}>Enable MFA</button>
                    </div>
                  ) : (
                    /* MFA setup qr screen */
                    <div style={{ borderTop: '1px solid #1e1e2e', paddingTop: '20px' }}>
                      <h3 style={{ fontSize: '16px', fontWeight: '600', marginBottom: '16px' }}>Setup Two-Factor Authentication</h3>
                      
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '24px', marginBottom: '24px' }}>
                        <div style={{ background: '#fff', padding: '10px', borderRadius: '8px', display: 'inline-block' }}>
                          <img src={mfaSetupData.qr_code_url} alt="MFA QR Code" style={{ display: 'block', width: '180px', height: '180px' }} />
                        </div>
                        <div style={{ flex: 1, minWidth: '240px' }}>
                          <p style={{ fontSize: '14px', marginBottom: '12px', color: '#c4c4df' }}>
                            1. Scan the QR code with your authenticator app (Google Authenticator, Duo, or Bitwarden).
                          </p>
                          <p style={{ fontSize: '14px', color: '#8a8a9a', marginBottom: '16px' }}>
                            Manual key: <code style={{ color: '#818cf8', padding: '2px 6px', background: '#0a0a0f', borderRadius: '4px' }}>{mfaSetupData.secret}</code>
                          </p>
                          
                          <div style={{ border: '1px dashed #2a2a3a', borderRadius: '8px', padding: '12px', background: 'rgba(234, 179, 8, 0.05)' }}>
                            <div style={{ fontSize: '12px', color: '#eab308', fontWeight: '600', marginBottom: '6px' }}>BACKUP RECOVERY CODES</div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px', fontSize: '11px', fontFamily: 'monospace' }}>
                              {mfaSetupData.backup_codes.map((code, idx) => <span key={idx} style={{ color: '#e4e4ef' }}>{code}</span>)}
                            </div>
                            <div style={{ fontSize: '10px', color: '#8a8a9a', marginTop: '8px' }}>Store these codes in a safe place. They will allow you to access your account if you lose your MFA device.</div>
                          </div>
                        </div>
                      </div>

                      <form onSubmit={handleMfaConfirm} style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', maxWidth: '360px' }}>
                        <div style={{ flex: 1 }}>
                          <label style={{ display: 'block', color: '#8a8a9a', fontSize: '12px', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '6px' }}>Verification Code</label>
                          <input type="text" value={totpVerifyToken} onChange={e => setTotpVerifyToken(e.target.value.replace(/\D/g, ''))} maxLength={6} required placeholder="000000" style={{ width: '100%', padding: '11px 14px', background: '#0a0a0f', border: '1px solid #2a2a3a', borderRadius: '8px', color: '#e4e4ef', boxSizing: 'border-box', letterSpacing: '4px', textAlign: 'center' }} />
                        </div>
                        <button type="submit" style={{ padding: '12px 24px', background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', border: 'none', borderRadius: '8px', color: '#fff', fontWeight: '600', cursor: 'pointer', height: '42px' }}>Verify & Enable</button>
                      </form>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* SESSIONS TAB */}
        {activeTab === 'sessions' && (
          <div style={{ background: '#13131a', border: '1px solid #1e1e2e', borderRadius: '12px', padding: '32px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
              <h2 style={{ fontSize: '20px', fontWeight: '600' }}>Active Sessions</h2>
              {userSessions.length > 1 && (
                <button onClick={handleRevokeAllSessions} style={{ padding: '8px 16px', background: 'none', border: '1px solid #ef4444', borderRadius: '8px', color: '#ef4444', fontSize: '13px', fontWeight: '600', cursor: 'pointer' }}>
                  Log Out All Other Devices
                </button>
              )}
            </div>

            {sessionsError && <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', color: '#f87171', padding: '10px 14px', borderRadius: '8px', fontSize: '13px', marginBottom: '20px' }}>{sessionsError}</div>}

            {sessionsLoading ? (
              <div style={{ color: '#8a8a9a', fontSize: '14px' }}>Loading sessions...</div>
            ) : userSessions.length === 0 ? (
              <div style={{ color: '#8a8a9a', fontSize: '14px' }}>No active sessions found.</div>
            ) : (
              <div style={{ display: 'grid', gap: '16px' }}>
                {userSessions.map((s) => (
                  <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px', background: '#0a0a0f', border: '1px solid #2a2a3a', borderRadius: '8px' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: '600', fontSize: '14px', color: '#e4e4ef' }}>
                        {s.device_name}
                        {s.is_current && (
                          <span style={{ fontSize: '11px', color: '#10b981', background: 'rgba(16,185,129,0.1)', padding: '2px 8px', borderRadius: '12px' }}>Current Session</span>
                        )}
                      </div>
                      <div style={{ fontSize: '12px', color: '#8a8a9a', marginTop: '4px' }}>
                        IP: {s.ip_address} | Location: {s.location}
                      </div>
                      <div style={{ fontSize: '11px', color: '#6b6b80', marginTop: '2px' }}>
                        Last Active: {new Date(s.last_active).toLocaleString()}
                      </div>
                    </div>
                    {!s.is_current && (
                      <button onClick={() => handleRevokeSession(s.id)} style={{ padding: '6px 12px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: '6px', color: '#f87171', fontSize: '12px', fontWeight: '600', cursor: 'pointer' }}>
                        Revoke
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
