'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import Image from 'next/image';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  User, Building, Shield, Activity, Save, Loader2, 
  Smartphone, LogOut, CheckCircle2, AlertTriangle, Key,
  Cpu, Clock, RefreshCw, DollarSign, Hash, Layers, ListOrdered
} from 'lucide-react';
import { csrfFetch } from '@/lib/security/csrf-client';

interface UserSessionData {
  id: string;
  device_name: string;
  location: string;
  ip_address: string;
  last_active: string;
  created_at: string;
  is_current: boolean;
}

interface AIHealthData {
  activeProvider: string;
  providerPriority: string[];
  responseTime: number;
  lastSuccess: string | null;
  lastFailure: string | null;
  dailyRequests: number;
  dailyTokens: number;
  dailyCost: number;
  errorRate: number;
  fallbackCount: number;
}

export default function SettingsPage() {
  const { data: session } = useSession();
  const [activeTab, setActiveTab] = useState<'profile' | 'hotel' | 'security' | 'sessions' | 'ai-health'>('profile');
  
  const hotelId = (session?.user as any)?.hotel_id;
  const userRole = (session?.user as any)?.role || 'Staff';

  // AI Health state
  const [aiHealthData, setAiHealthData] = useState<AIHealthData | null>(null);
  const [aiHealthLoading, setAiHealthLoading] = useState(false);
  const [aiHealthRefreshing, setAiHealthRefreshing] = useState(false);

  async function fetchAIHealth() {
    try {
      setAiHealthRefreshing(true);
      const res = await fetch('/api/dashboard/ai-health');
      const json = await res.json();
      if (json.success) {
        setAiHealthData(json.data);
      }
    } catch (err) {
      console.error('Failed to load AI health data:', err);
    } finally {
      setAiHealthLoading(false);
      setAiHealthRefreshing(false);
    }
  }

  useEffect(() => {
    if (activeTab === 'ai-health') {
      fetchAIHealth();
    }
  }, [activeTab]);

  const formatCost = (usd: number) => {
    const inr = usd * 83;
    if (inr < 0.01) return `₹${inr.toFixed(4)}`;
    return `₹${inr.toFixed(2)}`;
  };

  const getProviderLogoColor = (provider: string) => {
    switch (provider.toLowerCase()) {
      case 'groq': return 'text-orange-400 bg-orange-950/30 border-orange-900/50';
      case 'gemini': return 'text-blue-400 bg-blue-950/30 border-blue-900/50';
      case 'openai': return 'text-emerald-400 bg-emerald-950/30 border-emerald-900/50';
      case 'grok': case 'xai': return 'text-purple-400 bg-purple-950/30 border-purple-900/50';
      default: return 'text-zinc-400 bg-zinc-950/30 border-zinc-900/50';
    }
  };

  // Profile settings
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('');

  // Hotel settings
  const [hotelName, setHotelName] = useState('');
  const [hotelAddress, setHotelAddress] = useState('');
  const [hotelPhone, setHotelPhone] = useState('');
  const [hotelEmail, setHotelEmail] = useState('');
  const [aiPersonaName, setAiPersonaName] = useState('JJ Nexus Concierge');
  const [welcomeMessage, setWelcomeMessage] = useState('');
  const [primaryColor, setPrimaryColor] = useState('#f97316');
  const [aiProvider, setAiProvider] = useState('xai');
  const [aiModel, setAiModel] = useState('grok-2-1212');
  const [providerPriority, setProviderPriority] = useState<string[]>(['groq', 'gemini', 'openai', 'grok']);
  
  const [hotelLoading, setHotelLoading] = useState(false);
  const [hotelSaveLoading, setHotelSaveLoading] = useState(false);
  const [hotelSuccess, setHotelSuccess] = useState('');
  const [hotelError, setHotelError] = useState('');

  // Security password settings
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passError, setPassError] = useState('');
  const [passSuccess, setPassSuccess] = useState('');
  const [passLoading, setPassLoading] = useState('');

  // Security MFA settings
  const [mfaEnabled, setMfaEnabled] = useState(false);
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
      setName(session.user.name || 'JJ Nexus User');
      setEmail(session.user.email || '');
      setRole((session.user as any).role || 'Staff');
    }
    fetchMfaStatus();
    fetchActiveSessions();
  }, [session]);

  const fetchHotelSettings = useCallback(async () => {
    if (!hotelId) return;
    setHotelLoading(true);
    setHotelError('');
    try {
      const res = await csrfFetch(`/api/settings?hotel_id=${hotelId}`);
      const data = await res.json();
      if (data.success && data.hotel) {
        setHotelName(data.hotel.name || '');
        setHotelAddress(data.hotel.address || '');
        
        const settings = data.hotel.settings || {};
        setHotelPhone(settings.hotel_phone || '');
        setHotelEmail(settings.hotel_email || '');
        setAiPersonaName(settings.ai_persona_name || 'JJ Nexus Concierge');
        setWelcomeMessage(settings.welcome_message || '');
        setPrimaryColor(settings.primary_color || '#f97316');
        setProviderPriority(settings.provider_priority || ['groq', 'gemini', 'openai', 'grok']);
        
        const modelConfig = data.hotel.model_config || {};
        setAiProvider(modelConfig.provider || 'xai');
        setAiModel(modelConfig.model || 'grok-2-1212');
      } else {
        setHotelError(data.error || 'Failed to fetch hotel settings');
      }
    } catch {
      setHotelError('Failed to fetch hotel settings');
    } finally {
      setHotelLoading(false);
    }
  }, [hotelId]);

  useEffect(() => {
    if (activeTab === 'hotel') {
      fetchHotelSettings();
    }
  }, [activeTab, fetchHotelSettings]);

  async function fetchMfaStatus() {
    try {
      const res = await csrfFetch('/api/auth/mfa/setup');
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
      const res = await csrfFetch('/api/auth/session/revoke');
      const data = await res.json();
      if (res.ok) {
        setUserSessions(data.sessions || []);
      } else {
        setSessionsError(data.error || 'Failed to load sessions.');
      }
    } catch {
      setSessionsError('Failed to fetch active sessions.');
    } finally {
      setSessionsLoading(false);
    }
  }

  // Handle Save Hotel Settings
  async function handleSaveHotelSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!hotelId) return;
    setHotelSaveLoading(true);
    setHotelSuccess('');
    setHotelError('');
    try {
      const res = await csrfFetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotel_id: hotelId,
          name: hotelName,
          address: hotelAddress,
          settings: {
            hotel_phone: hotelPhone,
            hotel_email: hotelEmail,
            ai_persona_name: aiPersonaName,
            welcome_message: welcomeMessage,
            primary_color: primaryColor,
            provider_priority: providerPriority,
          },
          model_config: {
            provider: aiProvider,
            model: aiModel,
          }
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setHotelSuccess('Hotel settings updated successfully.');
      } else {
        setHotelError(data.error || 'Failed to update settings.');
      }
    } catch {
      setHotelError('Failed to update hotel settings.');
    } finally {
      setHotelSaveLoading(false);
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
      const res = await csrfFetch('/api/auth/change-password', {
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
      const res = await csrfFetch('/api/auth/mfa/setup', { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setMfaSetupData(data);
      } else {
        setMfaError(data.error || 'Failed to initialize MFA setup.');
      }
    } catch {
      setMfaError('Failed to start MFA setup.');
    }
  }

  // Confirm and Enable MFA
  async function handleMfaConfirm(e: React.FormEvent) {
    e.preventDefault();
    setMfaError('');
    if (!totpVerifyToken) return;

    try {
      const res = await csrfFetch('/api/auth/mfa/confirm', {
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
    } catch {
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
      const res = await csrfFetch('/api/auth/mfa/disable', {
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
    } catch {
      setMfaError('Failed to disable Two-Factor Authentication.');
    }
  }

  // Revoke Session
  async function handleRevokeSession(sessionId: string) {
    try {
      const res = await csrfFetch('/api/auth/session/revoke', {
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
      const res = await csrfFetch('/api/auth/session/revoke', {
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

  const modelOptions: Record<string, string[]> = {
    gemini: ['gemini-2.0-flash', 'gemini-2.0-pro', 'gemini-1.5-flash', 'gemini-1.5-pro'],
    openai: ['gpt-4o', 'gpt-4o-mini', 'gpt-3.5-turbo'],
    xai: ['grok-2-1212', 'grok-beta'],
    groq: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'],
    grok: ['grok-2-1212', 'grok-beta'],
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Settings</h1>
        <p className="text-xs text-neutral-500 mt-0.5">Manage your personal profile, security configuration, active sessions, and hotel preferences.</p>
      </div>

      {/* Tab navigation */}
      <div className="flex border-b border-neutral-200 dark:border-neutral-800 space-x-1 overflow-x-auto">
        <button
          onClick={() => setActiveTab('profile')}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 whitespace-nowrap transition-colors ${
            activeTab === 'profile'
              ? 'border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400'
              : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
          }`}
        >
          <User className="h-4 w-4" />
          Profile
        </button>
        {['Super Admin', 'Hotel Admin', 'Manager'].includes(userRole) && (
          <button
            onClick={() => setActiveTab('hotel')}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 whitespace-nowrap transition-colors ${
              activeTab === 'hotel'
                ? 'border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400'
                : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            <Building className="h-4 w-4" />
            Hotel Settings
          </button>
        )}
        <button
          onClick={() => setActiveTab('security')}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 whitespace-nowrap transition-colors ${
            activeTab === 'security'
              ? 'border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400'
              : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
          }`}
        >
          <Shield className="h-4 w-4" />
          Security & 2FA
        </button>
        <button
          onClick={() => setActiveTab('sessions')}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 whitespace-nowrap transition-colors ${
            activeTab === 'sessions'
              ? 'border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400'
              : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
          }`}
        >
          <Activity className="h-4 w-4" />
          Active Sessions
        </button>
        {['Super Admin', 'Hotel Admin', 'Manager'].includes(userRole) && (
          <button
            onClick={() => setActiveTab('ai-health')}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 whitespace-nowrap transition-colors ${
              activeTab === 'ai-health'
                ? 'border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400'
                : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            <Cpu className="h-4 w-4" />
            AI Health
          </button>
        )}
      </div>

      {/* PROFILE TAB */}
      {activeTab === 'profile' && (
        <div className="bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 space-y-6">
          <div>
            <h2 className="text-base font-bold text-neutral-900 dark:text-white">Profile Information</h2>
            <p className="text-xs text-neutral-500 mt-0.5">Your personal user account details assignment.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 block">Name</label>
              <div className="w-full bg-neutral-50 dark:bg-neutral-900/50 border border-neutral-100 dark:border-neutral-900 rounded-lg px-3 py-2 text-sm text-neutral-800 dark:text-neutral-200 font-medium">
                {name}
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 block">Email Address</label>
              <div className="w-full bg-neutral-50 dark:bg-neutral-900/50 border border-neutral-100 dark:border-neutral-900 rounded-lg px-3 py-2 text-sm text-neutral-800 dark:text-neutral-200 font-medium">
                {email}
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 block">Assigned Role</label>
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 border border-indigo-100 px-3 py-1 text-xs font-bold text-indigo-700 dark:bg-indigo-950/30 dark:border-indigo-900/50 dark:text-indigo-300">
                  {role}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* HOTEL SETTINGS TAB */}
      {activeTab === 'hotel' && (
        <div className="bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 space-y-6">
          <div>
            <h2 className="text-base font-bold text-neutral-900 dark:text-white">Hotel Configuration</h2>
            <p className="text-xs text-neutral-500 mt-0.5">Modify hotel branding, contact settings, and concierge preferences.</p>
          </div>

          {hotelLoading ? (
            <div className="flex h-32 items-center justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-neutral-400" />
            </div>
          ) : (
            <form onSubmit={handleSaveHotelSettings} className="space-y-6">
              {hotelSuccess && (
                <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-300 rounded-lg px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4" />
                  {hotelSuccess}
                </div>
              )}
              {hotelError && (
                <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 rounded-lg px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4" />
                  {hotelError}
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 block">Hotel Name</label>
                  <input
                    type="text"
                    value={hotelName}
                    onChange={e => setHotelName(e.target.value)}
                    required
                    className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 block">Address</label>
                  <input
                    type="text"
                    value={hotelAddress}
                    onChange={e => setHotelAddress(e.target.value)}
                    className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 block">Contact Phone</label>
                  <input
                    type="tel"
                    value={hotelPhone}
                    onChange={e => setHotelPhone(e.target.value)}
                    className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 block">Contact Email</label>
                  <input
                    type="email"
                    value={hotelEmail}
                    onChange={e => setHotelEmail(e.target.value)}
                    className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                  />
                </div>
              </div>

              <div className="border-t border-neutral-100 dark:border-neutral-900 pt-5 space-y-4">
                <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Concierge Settings</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 block">AI Persona Name</label>
                    <input
                      type="text"
                      value={aiPersonaName}
                      onChange={e => setAiPersonaName(e.target.value)}
                      className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 block">Brand Color</label>
                    <div className="flex gap-2">
                      <input
                        type="color"
                        value={primaryColor}
                        onChange={e => setPrimaryColor(e.target.value)}
                        className="h-9 w-12 cursor-pointer rounded-lg border border-neutral-200 dark:border-neutral-800 bg-transparent"
                      />
                      <input
                        type="text"
                        value={primaryColor}
                        onChange={e => setPrimaryColor(e.target.value)}
                        className="flex-1 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                      />
                    </div>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 block">AI Welcome Message</label>
                  <textarea
                    value={welcomeMessage}
                    onChange={e => setWelcomeMessage(e.target.value)}
                    rows={3}
                    className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                  />
                </div>
              </div>

              <div className="border-t border-neutral-100 dark:border-neutral-900 pt-5 space-y-4">
                <h3 className="text-sm font-bold text-neutral-900 dark:text-white">LLM Provider Configuration</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 block">Default AI Provider</label>
                    <select
                      value={aiProvider}
                      onChange={e => {
                        const prov = e.target.value;
                        setAiProvider(prov);
                        setAiModel(modelOptions[prov][0]);
                      }}
                      className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                    >
                      <option value="groq">Groq LPU</option>
                      <option value="gemini">Google Gemini</option>
                      <option value="openai">OpenAI GPT</option>
                      <option value="xai">xAI Grok</option>
                      <option value="grok">Grok (xAI)</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 block">Model Selection</label>
                    <select
                      value={aiModel}
                      onChange={e => setAiModel(e.target.value)}
                      className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                    >
                      {modelOptions[aiProvider]?.map(model => (
                        <option key={model} value={model}>{model}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* AI Priority Order Selection */}
                <div className="space-y-2 border-t border-neutral-100 dark:border-neutral-900 pt-4">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 block">AI Provider Priority Fallback Chain</label>
                  <p className="text-[11px] text-neutral-500">Configure the order in which AI providers will be queried. If the primary provider fails, JJ Nexus will automatically fall back to the next active provider in the sequence without interruption.</p>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-1">
                    {[0, 1, 2, 3].map((index) => (
                      <div key={index} className="space-y-1">
                        <span className="text-[10px] text-neutral-400 font-mono">Priority {index + 1}</span>
                        <select
                          value={providerPriority[index] || ''}
                          onChange={(e) => {
                            const newPriority = [...providerPriority];
                            newPriority[index] = e.target.value;
                            setProviderPriority(newPriority);
                          }}
                          className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg px-2.5 py-1.5 text-xs text-neutral-900 dark:text-neutral-100 focus:outline-none"
                        >
                          <option value="groq">Groq LPU</option>
                          <option value="gemini">Google Gemini</option>
                          <option value="openai">OpenAI GPT</option>
                          <option value="grok">Grok (xAI)</option>
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={hotelSaveLoading}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 text-xs font-bold transition-colors disabled:opacity-50"
                >
                  {hotelSaveLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  Save Hotel Configuration
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* SECURITY TAB */}
      {activeTab === 'security' && (
        <div className="space-y-6">
          {/* Password Change Form */}
          <div className="bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 space-y-6">
            <div>
              <h2 className="text-base font-bold text-neutral-900 dark:text-white">Update Password</h2>
              <p className="text-xs text-neutral-500 mt-0.5">Ensure your account uses a secure password hold.</p>
            </div>
            
            {passSuccess && (
              <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-300 rounded-lg px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4" />
                {passSuccess}
              </div>
            )}
            {passError && (
              <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 rounded-lg px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2">
                <AlertTriangle className="h-4 w-4" />
                {passError}
              </div>
            )}
            
            <form onSubmit={handlePasswordChange} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 block">Current Password</label>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={e => setCurrentPassword(e.target.value)}
                    required
                    placeholder="••••••••"
                    className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 block">New Password</label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    required
                    placeholder="••••••••"
                    className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 block">Confirm New Password</label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    required
                    placeholder="••••••••"
                    className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={!!passLoading}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold transition-colors disabled:opacity-50"
                >
                  {passLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Key className="h-3.5 w-3.5" />}
                  Update Password
                </button>
              </div>
            </form>
          </div>

          {/* MFA Setup/Disable */}
          <div className="bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 space-y-6">
            <div>
              <h2 className="text-base font-bold text-neutral-900 dark:text-white">Two-Factor Authentication (2FA)</h2>
              <p className="text-xs text-neutral-500 mt-0.5">Two-factor authentication adds an extra layer of security to your account by requiring an authenticator code at sign in.</p>
            </div>

            {mfaError && (
              <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 rounded-lg px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2">
                <AlertTriangle className="h-4 w-4" />
                {mfaError}
              </div>
            )}

            {mfaEnabled ? (
              /* MFA Enabled view -> allow disabling */
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-semibold text-sm">
                  <CheckCircle2 className="h-4.5 w-4.5 text-emerald-500" />
                  MFA is currently enabled on your account
                </div>
                
                <form onSubmit={handleMfaDisable} className="border-t border-neutral-100 dark:border-neutral-900 pt-5 space-y-4">
                  <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Disable Two-Factor Authentication</h3>
                  <div className="grid gap-4 sm:grid-cols-2 max-w-md">
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 block">Current Password</label>
                      <input
                        type="password"
                        value={confirmPasswordMfa}
                        onChange={e => setConfirmPasswordMfa(e.target.value)}
                        required
                        placeholder="••••••••"
                        className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 block">6-Digit TOTP Code</label>
                      <input
                        type="text"
                        value={totpVerifyToken}
                        onChange={e => setTotpVerifyToken(e.target.value.replace(/\D/g, ''))}
                        maxLength={6}
                        required
                        placeholder="000000"
                        className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/50 text-center font-mono letter-spacing-2"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="rounded-lg bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-xs font-bold transition-colors"
                  >
                    Disable MFA
                  </button>
                </form>
              </div>
            ) : (
              /* MFA Disabled view -> allow setup */
              <div className="space-y-4">
                {!mfaSetupData ? (
                  <div className="space-y-4">
                    <div className="flex items-center gap-2 text-red-600 dark:text-red-400 font-semibold text-sm">
                      <AlertTriangle className="h-4.5 w-4.5 text-red-500" />
                      MFA is currently disabled
                    </div>
                    <button
                      onClick={handleMfaSetupInit}
                      className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold transition-colors"
                    >
                      Enable MFA
                    </button>
                  </div>
                ) : (
                  /* MFA setup qr screen */
                  <div className="border-t border-neutral-100 dark:border-neutral-900 pt-5 space-y-6">
                    <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Setup Two-Factor Authentication</h3>
                    
                    <div className="flex flex-col md:flex-row gap-6">
                      <div className="bg-white p-3 rounded-lg border border-neutral-200 inline-block self-start">
                        <Image 
                          src={mfaSetupData.qr_code_url} 
                          alt="MFA QR Code" 
                          width={176} 
                          height={176} 
                          className="block"
                          unoptimized={true}
                        />
                      </div>
                      <div className="flex-1 space-y-4">
                        <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                          1. Scan the QR code with your authenticator app (Google Authenticator, Duo, or Bitwarden).
                        </p>
                        <p className="text-xs text-neutral-500">
                          Manual key: <code className="text-indigo-600 dark:text-indigo-400 bg-neutral-50 dark:bg-neutral-900 px-1.5 py-0.5 rounded font-mono font-bold text-[11px]">{mfaSetupData.secret}</code>
                        </p>
                        
                        <div className="border border-amber-200 dark:border-amber-900/50 rounded-lg p-4 bg-amber-50/50 dark:bg-amber-950/10 space-y-2">
                          <div className="text-[10px] text-amber-800 dark:text-amber-400 font-bold uppercase tracking-wider">BACKUP RECOVERY CODES</div>
                          <div className="grid grid-cols-2 gap-2 text-xs font-mono font-bold">
                            {mfaSetupData.backup_codes.map((code, idx) => (
                              <span key={idx} className="text-neutral-700 dark:text-neutral-300">{code}</span>
                            ))}
                          </div>
                          <div className="text-[10px] text-neutral-400 mt-2">Store these codes in a safe place. They will allow you to access your account if you lose your MFA device.</div>
                        </div>
                      </div>
                    </div>

                    <form onSubmit={handleMfaConfirm} className="flex gap-3 items-end max-w-sm">
                      <div className="flex-1 space-y-1.5">
                        <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 block">Verification Code</label>
                        <input
                          type="text"
                          value={totpVerifyToken}
                          onChange={e => setTotpVerifyToken(e.target.value.replace(/\D/g, ''))}
                          maxLength={6}
                          required
                          placeholder="000000"
                          className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/50 text-center font-mono letter-spacing-4"
                        />
                      </div>
                      <button
                        type="submit"
                        className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold transition-colors h-9"
                      >
                        Verify & Enable
                      </button>
                    </form>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* AI HEALTH TAB */}
      {activeTab === 'ai-health' && (
        <div className="space-y-8">
          <div className="bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 space-y-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-neutral-200 dark:border-neutral-800 pb-5">
              <div>
                <h2 className="text-base font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                  <Activity className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
                  AI Operations & Health
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">Real-time status monitoring, response durations, LLM token logging, and fallback analytics.</p>
              </div>
              <button
                onClick={fetchAIHealth}
                disabled={aiHealthRefreshing}
                className="self-start sm:self-center flex items-center gap-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 hover:bg-neutral-50 dark:hover:bg-neutral-900 px-3.5 py-2 text-xs font-semibold text-neutral-700 dark:text-neutral-300 transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${aiHealthRefreshing ? 'animate-spin' : ''}`} />
                {aiHealthRefreshing ? 'Refreshing...' : 'Live Refresh'}
              </button>
            </div>

            {aiHealthLoading ? (
              <div className="flex h-[30vh] items-center justify-center">
                <RefreshCw className="h-8 w-8 animate-spin text-neutral-300" />
              </div>
            ) : aiHealthData ? (
              <div className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <motion.div whileHover={{ y: -2 }} className="bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">Active LLM Provider</span>
                      <Cpu className="h-4.5 w-4.5 text-neutral-400" />
                    </div>
                    <div className="flex items-baseline gap-3">
                      <span className="text-2xl font-black tracking-tight text-neutral-900 dark:text-white capitalize">{aiHealthData.activeProvider}</span>
                      <span className="text-[10px] bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 px-2 py-0.5 rounded font-mono border border-neutral-200 dark:border-neutral-700">Primary</span>
                    </div>
                    <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 flex items-center gap-2 text-xs text-neutral-400">
                      <span className="text-[10px] text-neutral-500 font-semibold uppercase">Fallback order:</span>
                      <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
                        {aiHealthData.providerPriority.map((prov, i) => (
                          <span key={prov} className={`text-[9px] px-1.5 py-0.5 rounded font-bold uppercase border ${getProviderLogoColor(prov)}`}>{prov}</span>
                        ))}
                      </div>
                    </div>
                  </motion.div>

                  <motion.div whileHover={{ y: -2 }} className="bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">Avg Response Time</span>
                      <Clock className="h-4.5 w-4.5 text-neutral-400" />
                    </div>
                    <div className="flex items-baseline gap-2">
                      <span className="text-2xl font-black tracking-tight text-neutral-900 dark:text-white font-mono">
                        {aiHealthData.responseTime > 0 ? `${(aiHealthData.responseTime / 1000).toFixed(2)}s` : 'N/A'}
                      </span>
                      <span className="text-xs text-neutral-500 font-mono">({aiHealthData.responseTime}ms)</span>
                    </div>
                  </motion.div>

                  <motion.div whileHover={{ y: -2 }} className="bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">Error Rate (24h)</span>
                      <AlertTriangle className={`h-4.5 w-4.5 ${aiHealthData.errorRate > 5 ? 'text-rose-500' : 'text-neutral-400'}`} />
                    </div>
                    <div className="flex items-baseline gap-2">
                      <span className={`text-2xl font-black tracking-tight font-mono ${aiHealthData.errorRate > 5 ? 'text-rose-600 dark:text-rose-400' : 'text-neutral-900 dark:text-white'}`}>
                        {aiHealthData.errorRate}%
                      </span>
                    </div>
                    <div className="w-full bg-neutral-200 dark:bg-neutral-800 rounded-full h-1.5">
                      <div className={`h-1.5 rounded-full ${aiHealthData.errorRate > 10 ? 'bg-rose-500' : aiHealthData.errorRate > 2 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                        style={{ width: `${Math.max(2, Math.min(100, aiHealthData.errorRate))}%` }} />
                    </div>
                  </motion.div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 space-y-4">
                    <h3 className="text-sm font-bold text-neutral-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                      <Layers className="h-4 w-4 text-indigo-500" />
                      Usage & Token Telemetry (24h)
                    </h3>
                    <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
                      <div className="flex items-center justify-between py-3">
                        <span className="text-xs text-neutral-500 flex items-center gap-1.5"><Hash className="h-3.5 w-3.5" /> Total API Requests</span>
                        <span className="text-sm font-bold font-mono text-neutral-900 dark:text-white">{aiHealthData.dailyRequests}</span>
                      </div>
                      <div className="flex items-center justify-between py-3">
                        <span className="text-xs text-neutral-500 flex items-center gap-1.5"><ListOrdered className="h-3.5 w-3.5" /> Total Tokens Consumed</span>
                        <span className="text-sm font-bold font-mono text-neutral-900 dark:text-white">{aiHealthData.dailyTokens.toLocaleString()}</span>
                      </div>
                      <div className="flex items-center justify-between py-3">
                        <span className="text-xs text-neutral-500 flex items-center gap-1.5"><DollarSign className="h-3.5 w-3.5" /> Total Cost (Estimated)</span>
                        <span className="text-sm font-bold font-mono text-emerald-600 dark:text-emerald-400">{formatCost(aiHealthData.dailyCost)}</span>
                      </div>
                      <div className="flex items-center justify-between py-3">
                        <span className="text-xs text-neutral-500 flex items-center gap-1.5"><RefreshCw className="h-3.5 w-3.5" /> Fallback Triggers</span>
                        <span className={`text-sm font-bold font-mono ${aiHealthData.fallbackCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-neutral-900 dark:text-white'}`}>{aiHealthData.fallbackCount}</span>
                      </div>
                    </div>
                  </div>

                  <div className="bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 space-y-4">
                    <h3 className="text-sm font-bold text-neutral-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                      Service Health & Timeline
                    </h3>
                    <div className="space-y-4">
                      <div className="flex items-start gap-3 bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg p-3">
                        <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5" />
                        <div>
                          <span className="text-[10px] font-bold text-neutral-500 uppercase block">Last Successful API Call</span>
                          <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200 block mt-0.5">
                            {aiHealthData.lastSuccess ? new Date(aiHealthData.lastSuccess).toLocaleString() : 'No successful API calls logged in the last 24h'}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-start gap-3 bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg p-3">
                        <AlertTriangle className={`h-5 w-5 shrink-0 mt-0.5 ${aiHealthData.lastFailure ? 'text-rose-500 animate-pulse' : 'text-neutral-400'}`} />
                        <div>
                          <span className="text-[10px] font-bold text-neutral-500 uppercase block">Last System Failure</span>
                          <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200 block mt-0.5">
                            {aiHealthData.lastFailure ? new Date(aiHealthData.lastFailure).toLocaleString() : 'No system failures logged in the last 24h'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-12 text-center text-xs text-neutral-500">Unable to load AI health data.</div>
            )}
          </div>
        </div>
      )}

      {/* SESSIONS TAB */}
      {activeTab === 'sessions' && (
        <div className="bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 space-y-6">
          <div className="flex justify-between items-center border-b border-neutral-100 dark:border-neutral-900 pb-4">
            <div>
              <h2 className="text-base font-bold text-neutral-900 dark:text-white">Active Sessions</h2>
              <p className="text-xs text-neutral-500 mt-0.5">Manage and revoke other active devices signed in to this account.</p>
            </div>
            {userSessions.length > 1 && (
              <button
                onClick={handleRevokeAllSessions}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-950 hover:bg-red-50 dark:hover:bg-red-950/20 text-red-600 px-3 py-1.5 text-xs font-bold transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out All Other Devices
              </button>
            )}
          </div>

          {sessionsError && (
            <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 rounded-lg px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" />
              {sessionsError}
            </div>
          )}

          {sessionsLoading ? (
            <div className="flex h-32 items-center justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-neutral-400" />
            </div>
          ) : userSessions.length === 0 ? (
            <p className="text-xs text-neutral-500">No active sessions found.</p>
          ) : (
            <div className="divide-y divide-neutral-100 dark:divide-neutral-900">
              {userSessions.map((s) => (
                <div key={s.id} className="flex justify-between items-center py-4 first:pt-0 last:pb-0">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-sm font-semibold text-neutral-900 dark:text-white">
                      <Smartphone className="h-4 w-4 text-neutral-400" />
                      {s.device_name}
                      {s.is_current && (
                        <span className="rounded-full bg-emerald-50 border border-emerald-100 px-2 py-0.5 text-[9px] font-bold text-emerald-700 dark:bg-emerald-950/30 dark:border-emerald-900/50 dark:text-emerald-300">
                          Current Session
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-neutral-400 font-mono">
                      IP: {s.ip_address} | Location: {s.location || 'Unknown Location'}
                    </div>
                    <div className="text-[10px] text-neutral-400 font-mono">
                      Last Active: {new Date(s.last_active).toLocaleString()}
                    </div>
                  </div>
                  {!s.is_current && (
                    <button
                      onClick={() => handleRevokeSession(s.id)}
                      className="rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900 text-neutral-700 dark:text-neutral-300 dark:hover:text-white px-3 py-1.5 text-xs font-semibold transition-colors"
                    >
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
  );
}
