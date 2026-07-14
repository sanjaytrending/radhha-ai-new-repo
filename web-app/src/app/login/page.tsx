'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [mfaToken, setMfaToken] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [step, setStep] = useState<'credentials' | 'mfa'>('credentials');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Detect portal type from query param
  const isSuperAdminPortal = searchParams.get('portal') === 'super-admin';

  useEffect(() => {
    const err = searchParams.get('error');
    if (err === 'MFA_REQUIRED') {
      setStep('mfa');
    } else if (err === 'SessionExpired') {
      setError('Your session has expired or was revoked. Please log in again.');
    } else if (err === 'suspended') {
      setError('Account Disabled: Your hotel account has been suspended.');
    } else if (err === 'archived') {
      setError('Account Disabled: Your hotel account has been archived.');
    } else if (err === 'CredentialsSignin') {
      setError('Invalid credentials.');
    } else if (err) {
      setError('Authentication failed. Please check your credentials.');
    }
  }, [searchParams]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      if (isSuperAdminPortal) {
        // ── Super Admin Login: direct call to /api/auth/super-admin/[...nextauth] ──
        // We can't use next-auth/react signIn() because it defaults to /api/auth basePath.
        // Instead, we fetch the CSRF token from the SA NextAuth instance and POST directly.
        const csrfRes = await fetch('/api/auth/super-admin/csrf');
        const csrfData = await csrfRes.json().catch(() => ({}));
        const csrfToken = csrfData.csrfToken || '';

        const result = await fetch('/api/auth/super-admin/callback/super-admin-credentials', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            email,
            password,
            csrfToken,
            json: 'true',
          }),
          redirect: 'follow',
        });

        const data = await result.json().catch(() => ({}));
        
        setLoading(false);
        if (data.error) {
          setError(data.error === 'CredentialsSignin' ? 'Invalid Super Admin credentials' : data.error);
        } else if (result.ok || data.url) {
          router.push('/super-admin');
        } else {
          setError('Authentication failed.');
        }
        return;
      }

      // ── Hotel Portal Login ──
      // 1. MFA Challenge check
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
        setStep('mfa');
        setLoading(false);
      } else {
        // 2. Direct next-auth credentials login
        const result = await signIn('hotel-credentials', {
          redirect: false,
          email,
          password,
          remember_me: rememberMe ? 'true' : 'false',
        });
        
        setLoading(false);
        if (result?.error) {
          if (result.error === 'CredentialsSignin') {
            setError('Incorrect Password');
          } else {
            setError(result.error);
          }
        } else if (result?.ok) {
          router.push('/dashboard');
        }
      }
    } catch (err: any) {
      setError('Database Unavailable');
      setLoading(false);
    }
  }

  function handleOAuthClick(provider: string) {
    setError(`${provider} Login unavailable in Local Development`);
  }

  return (
    <div className="min-h-screen bg-brand-navy-900 text-white flex flex-col justify-center py-12 sm:px-6 lg:px-8 relative overflow-hidden font-sans select-none antialiased">
      {/* Background Radial Glow */}
      <div className={`absolute top-[30%] left-[50%] -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] rounded-full ${isSuperAdminPortal ? 'bg-red-500/5' : 'bg-brand-orange-500/5'} blur-[120px] pointer-events-none`} />

      <div className="sm:mx-auto sm:w-full sm:max-w-md z-10">
        {/* Brand Logo */}
        <div className="flex justify-center items-center gap-3 mb-6">
          <div className={`w-11 h-11 rounded-2xl ${isSuperAdminPortal ? 'bg-gradient-to-br from-red-500 to-red-600 shadow-lg shadow-red-500/20' : 'bg-gradient-to-br from-brand-orange-500 to-brand-orange-600 shadow-lg shadow-brand-orange-500/20'} flex items-center justify-center`}>
            {isSuperAdminPortal ? (
              <svg width="22" height="22" fill="none" viewBox="0 0 24 24" stroke="#fff" strokeWidth="2.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
              </svg>
            ) : (
              <svg width="22" height="22" fill="none" viewBox="0 0 24 24" stroke="#fff" strokeWidth="2.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25s-7.5-4.108-7.5-11.25a7.5 7.5 0 1115 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 13.5a3 3 0 100-6 3 3 0 000 6z" />
              </svg>
            )}
          </div>
          <span className="font-extrabold text-2xl tracking-tight text-white flex items-center">
            Radha<span className={isSuperAdminPortal ? 'text-red-400 ml-0.5' : 'text-brand-orange-500 ml-0.5'}>AI</span>
          </span>
        </div>

        {/* Portal Indicator */}
        {isSuperAdminPortal && (
          <div className="flex justify-center mb-4">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-500/10 border border-red-500/20 text-red-400 text-xs font-bold uppercase tracking-wider">
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
              </svg>
              Super Admin Portal
            </span>
          </div>
        )}

        <h2 className="text-center text-3xl font-extrabold text-white tracking-tight">
          {step === 'mfa' ? 'Two-Factor Authentication' : isSuperAdminPortal ? 'Super Admin Access' : 'Welcome back'}
        </h2>
        <p className="mt-2 text-center text-sm text-gray-400">
          {step === 'mfa' ? 'Enter your 6-digit authenticator code' : isSuperAdminPortal ? 'Sign in to the platform control center' : 'Sign in to your hotel management dashboard'}
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-[440px] z-10 px-4 sm:px-0">
        {/* Glassmorphism Premium Card */}
        <div className={`${isSuperAdminPortal ? 'bg-brand-navy-800/40 backdrop-blur-md border-red-500/10' : 'bg-brand-navy-800/40 backdrop-blur-md border-brand-navy-600/30'} py-8 px-6 sm:px-10 border rounded-3xl shadow-2xl`}>
          
          {/* Descriptive Error Alert Banner */}
          {error && (
            <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-4 text-red-400 text-sm mb-6 flex items-start gap-3 animate-fadeIn">
              <svg className="w-5 h-5 shrink-0 mt-0.5 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
              <span className="font-medium leading-relaxed">{error}</span>
            </div>
          )}

          {step === 'credentials' && !isSuperAdminPortal && (
            <>
              {/* Premium Social Sign-In Buttons (Hotel Portal only) */}
              <div className="space-y-3.5 mb-6">
                <div>
                  <button
                    type="button"
                    onClick={() => handleOAuthClick('Google')}
                    className="w-full h-12 rounded-xl border border-brand-navy-600/40 bg-brand-navy-900/60 hover:bg-brand-navy-800/60 text-gray-300 hover:text-white font-medium text-sm transition-all duration-200 flex items-center justify-center gap-3 cursor-pointer"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24">
                      <path fill="#EA4335" d="M12 5.04c1.78 0 3.38.61 4.64 1.82l3.46-3.46C17.99 1.19 15.22 0 12 0 7.31 0 3.28 2.69 1.34 6.61l4.02 3.12C6.31 6.88 8.92 5.04 12 5.04z" />
                      <path fill="#4285F4" d="M23.49 12.27c0-.81-.07-1.59-.2-2.36H12v4.47h6.47c-.28 1.48-1.12 2.73-2.38 3.58v2.98h3.84c2.25-2.07 3.56-5.12 3.56-8.67z" />
                      <path fill="#FBBC05" d="M5.36 14.51c-.24-.72-.38-1.5-.38-2.31s.14-1.59.38-2.31L1.34 6.77C.48 8.49 0 10.42 0 12.5s.48 4.01 1.34 5.73l4.02-3.72z" />
                      <path fill="#34A853" d="M12 24c3.24 0 5.97-1.07 7.96-2.91l-3.84-2.98c-1.07.72-2.44 1.15-4.12 1.15-3.08 0-5.69-1.84-6.64-4.69L1.34 17.7C3.28 21.31 7.31 24 12 24z" />
                    </svg>
                    Continue with Google
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handleOAuthClick('GitHub')}
                  className="w-full h-12 rounded-xl border border-brand-navy-600/40 bg-brand-navy-900/60 hover:bg-brand-navy-800/60 text-gray-300 hover:text-white font-medium text-sm transition-all duration-200 flex items-center justify-center gap-3 cursor-pointer"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                    <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.477 2 12c0 4.42 2.865 8.166 6.839 9.489.5.092.682-.217.682-.482 0-.237-.008-.866-.013-1.7-2.782.603-3.369-1.34-3.369-1.34-.454-1.156-1.11-1.464-1.11-1.464-.908-.62.069-.608.069-.608 1.003.07 1.531 1.03 1.531 1.03.892 1.529 2.341 1.087 2.91.831.092-.646.35-1.086.636-1.336-2.22-.253-4.555-1.11-4.555-4.943 0-1.091.39-1.984 1.029-2.683-.103-.253-.446-1.27.098-2.647 0 0 .84-.269 2.75 1.025A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.294 2.747-1.025 2.747-1.025.546 1.377.203 2.394.1 2.647.64.699 1.028 1.592 1.028 2.683 0 3.842-2.339 4.687-4.566 4.935.359.309.678.919.678 1.852 0 1.336-.012 2.415-.012 2.743 0 .267.18.579.688.481C19.138 20.161 22 16.418 22 12c0-5.523-4.477-10-10-10z" />
                  </svg>
                  Continue with GitHub
                </button>
              </div>

              {/* Minimal Divider */}
              <div className="flex items-center my-6 gap-4">
                <div className="flex-1 h-[1px] bg-brand-navy-600/35" />
                <span className="text-xs text-gray-500 font-bold uppercase tracking-wider">or</span>
                <div className="flex-1 h-[1px] bg-brand-navy-600/35" />
              </div>
            </>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            {step === 'credentials' && (
              <>
                <div>
                  <label htmlFor="login-email" className="block text-xs font-bold uppercase tracking-wider text-gray-400 mb-2">
                    Email address
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    required
                    autoFocus
                    placeholder={isSuperAdminPortal ? 'Enter super admin email' : 'Enter your email address'}
                    className={`w-full bg-brand-navy-900/45 border ${isSuperAdminPortal ? 'border-red-500/20 focus:border-red-500 focus:ring-red-500' : 'border-brand-navy-600/60 focus:border-brand-orange-500 focus:ring-brand-orange-500'} rounded-xl py-3 px-4 text-white placeholder-gray-500 text-sm focus:outline-none focus:ring-1 transition-all duration-200`}
                  />
                </div>

                <div>
                  <div className="flex justify-between items-center mb-2">
                    <label htmlFor="login-password" className="block text-xs font-bold uppercase tracking-wider text-gray-400">
                      Password
                    </label>
                    {!isSuperAdminPortal && (
                      <Link
                        href="/forgot-password"
                        className="text-xs font-bold text-brand-orange-500 hover:text-brand-orange-600 transition-colors"
                      >
                        Forgot password?
                      </Link>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      required
                      placeholder="Enter your password"
                      className={`w-full bg-brand-navy-900/45 border ${isSuperAdminPortal ? 'border-red-500/20 focus:border-red-500 focus:ring-red-500' : 'border-brand-navy-600/60 focus:border-brand-orange-500 focus:ring-brand-orange-500'} rounded-xl py-3 pl-4 pr-10 text-white placeholder-gray-500 text-sm focus:outline-none focus:ring-1 transition-all duration-200`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 bg-transparent border-none cursor-pointer text-gray-500 hover:text-white transition-colors flex items-center p-1"
                    >
                      {showPassword ? (
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                          <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                          <line x1="1" y1="1" x2="23" y2="23" />
                          <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
                        </svg>
                      ) : (
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>

                {!isSuperAdminPortal && (
                  <div className="flex items-center gap-2.5 pt-1">
                    <input
                      id="login-remember"
                      type="checkbox"
                      checked={rememberMe}
                      onChange={e => setRememberMe(e.target.checked)}
                      className="w-4.5 h-4.5 rounded border-brand-navy-600 text-brand-orange-500 focus:ring-brand-orange-500 accent-brand-orange-500 cursor-pointer"
                    />
                    <label htmlFor="login-remember" className="text-xs font-semibold text-gray-400 cursor-pointer select-none">
                      Remember me for 30 days
                    </label>
                  </div>
                )}
              </>
            )}

            {step === 'mfa' && (
              <div>
                <label htmlFor="login-mfa" className="block text-xs font-bold uppercase tracking-wider text-gray-400 mb-3 text-center">
                  Authenticator Code
                </label>
                <input
                  id="login-mfa"
                  type="text"
                  value={mfaToken}
                  onChange={e => setMfaToken(e.target.value.replace(/\D/g, '').substring(0, 6))}
                  maxLength={6}
                  placeholder="000 000"
                  autoFocus
                  inputMode="numeric"
                  className="w-full bg-brand-navy-900/45 border border-brand-navy-600/60 rounded-xl py-4 text-center text-2xl font-bold tracking-[8px] text-white focus:outline-none focus:border-brand-orange-500 focus:ring-1 focus:ring-brand-orange-500 transition-all duration-200"
                />
                <div className="text-center mt-4">
                  <Link href="/mfa-backup" className="text-xs font-bold text-brand-orange-500 hover:text-brand-orange-600 transition-colors">
                    Use a backup code instead
                  </Link>
                </div>
              </div>
            )}

            <button
              id="login-submit"
              type="submit"
              disabled={loading}
              className={`w-full mt-2 py-3.5 px-6 rounded-xl font-bold text-sm ${isSuperAdminPortal ? 'bg-gradient-to-r from-red-500 to-red-600 hover:from-red-600 hover:to-red-700 shadow-lg shadow-red-500/10 hover:shadow-red-500/20' : 'bg-gradient-to-r from-brand-orange-500 to-brand-orange-600 hover:from-brand-orange-600 hover:to-brand-orange-700 shadow-lg shadow-brand-orange-500/10 hover:shadow-brand-orange-500/20'} text-white hover:-translate-y-0.5 transition-all duration-200 disabled:opacity-50 disabled:pointer-events-none disabled:-translate-y-0 flex items-center justify-center gap-2 cursor-pointer`}
            >
              {loading ? (
                <>
                  <svg className="animate-spin w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                  Signing in…
                </>
              ) : (
                <>
                  {step === 'mfa' ? 'Verify Code' : isSuperAdminPortal ? 'Access Control Center' : 'Continue'}
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                </>
              )}
            </button>
          </form>
        </div>

        {!isSuperAdminPortal && (
          <p className="text-center mt-6 text-sm text-gray-400">
            Don&apos;t have an account?{' '}
            <Link href="/onboarding" className="text-brand-orange-500 hover:text-brand-orange-600 font-bold transition-colors">
              Sign up
            </Link>
          </p>
        )}
        <p className="text-center mt-3 text-xs text-gray-500">
          <Link href="/" className="text-gray-500 hover:text-gray-300 transition-colors">
            ← Back to Radha AI
          </Link>
        </p>

        {/* Portal Switch Link */}
        <p className="text-center mt-4 text-xs text-gray-600">
          {isSuperAdminPortal ? (
            <Link href="/login" className="text-gray-500 hover:text-gray-300 transition-colors">
              Hotel Staff Login →
            </Link>
          ) : (
            <Link href="/login?portal=super-admin" className="text-gray-500 hover:text-gray-300 transition-colors">
              Super Admin Login →
            </Link>
          )}
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-brand-navy-900 flex items-center justify-center">
        <div className="text-gray-500 text-sm font-mono animate-pulse">Loading login credentials module...</div>
      </div>
    }>
      <LoginContent />
    </Suspense>
  );
}
