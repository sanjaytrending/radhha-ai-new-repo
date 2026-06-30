'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { signIn } from 'next-auth/react';

// ── Types ──────────────────────────────────────────────────────────────────
interface OnboardingData {
  // Step 1
  hotel_name: string;
  hotel_address: string;
  hotel_phone: string;
  hotel_email: string;
  // Step 2
  room_types: { name: string; capacity: number; base_price: number }[];
  // Step 3
  primary_color: string;
  ai_persona_name: string;
  welcome_message: string;
  // Step 4
  whatsapp_phone_number_id: string;
  whatsapp_waba_id: string;
  whatsapp_verify_token: string;
  // Step 5
  knowledge_files: File[];
  // Step 6
  staff: { name: string; email: string; role: string }[];
  // Account
  admin_name: string;
  admin_email: string;
  admin_password: string;
}

const STEPS = [
  { id: 1, title: 'Hotel Info', icon: '🏨', desc: 'Basic hotel details' },
  { id: 2, title: 'Room Setup', icon: '🛏️', desc: 'Room types and pricing' },
  { id: 3, title: 'Branding & AI', icon: '✨', desc: 'Persona & colors' },
  { id: 4, title: 'WhatsApp', icon: '💬', desc: 'Connect WhatsApp' },
  { id: 5, title: 'Knowledge Base', icon: '📚', desc: 'Upload documents' },
  { id: 6, title: 'Staff Accounts', icon: '👥', desc: 'Invite team members' },
  { id: 7, title: 'Review & Launch', icon: '🚀', desc: 'Final confirmation' },
];

const ROLE_OPTIONS = ['Hotel Admin', 'Manager', 'Receptionist', 'Staff'];

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState('');

  const [data, setData] = useState<OnboardingData>({
    hotel_name: '',
    hotel_address: '',
    hotel_phone: '',
    hotel_email: '',
    room_types: [{ name: 'Standard Room', capacity: 2, base_price: 2500 }],
    primary_color: '#f97316',
    ai_persona_name: 'Radha',
    welcome_message: 'Hello! Welcome to our hotel. How can I assist you today?',
    whatsapp_phone_number_id: '',
    whatsapp_waba_id: '',
    whatsapp_verify_token: '',
    knowledge_files: [],
    staff: [],
    admin_name: '',
    admin_email: '',
    admin_password: '',
  });

  const update = (field: keyof OnboardingData, value: any) => {
    setData(prev => ({ ...prev, [field]: value }));
    setErrors(prev => { const e = { ...prev }; delete e[field]; return e; });
  };

  // Validation per step
  const validateStep = (s: number): boolean => {
    const newErrors: Record<string, string> = {};
    if (s === 1) {
      if (!data.hotel_name.trim()) newErrors.hotel_name = 'Hotel name is required';
      if (!data.admin_name.trim()) newErrors.admin_name = 'Your name is required';
      if (!data.admin_email.trim()) newErrors.admin_email = 'Email is required';
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.admin_email)) newErrors.admin_email = 'Enter a valid email';
      if (!data.admin_password || data.admin_password.length < 8) newErrors.admin_password = 'Password must be at least 8 characters';
    }
    if (s === 2) {
      data.room_types.forEach((rt, i) => {
        if (!rt.name.trim()) newErrors[`room_type_${i}_name`] = 'Room type name is required';
        if (rt.base_price <= 0) newErrors[`room_type_${i}_price`] = 'Price must be > 0';
      });
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleNext = () => {
    if (!validateStep(step)) return;
    setStep(s => Math.min(7, s + 1));
  };

  const handleBack = () => setStep(s => Math.max(1, s - 1));

  const handleSubmit = async () => {
    setLoading(true);
    setSubmitError('');
    try {
      const formData = new FormData();
      formData.append('onboarding_data', JSON.stringify({
        hotel_name: data.hotel_name,
        hotel_address: data.hotel_address,
        hotel_phone: data.hotel_phone,
        hotel_email: data.hotel_email,
        room_types: data.room_types,
        primary_color: data.primary_color,
        ai_persona_name: data.ai_persona_name,
        welcome_message: data.welcome_message,
        whatsapp_phone_number_id: data.whatsapp_phone_number_id,
        whatsapp_waba_id: data.whatsapp_waba_id,
        whatsapp_verify_token: data.whatsapp_verify_token,
        staff: data.staff,
        admin_name: data.admin_name,
        admin_email: data.admin_email,
        admin_password: data.admin_password,
      }));
      data.knowledge_files.forEach(f => formData.append('knowledge_files', f));

      const res = await fetch('/api/onboarding', { method: 'POST', body: formData });
      const result = await res.json();

      if (!res.ok) throw new Error(result.error || 'Onboarding failed');

      // Automatically log the user in using the credentials they just created
      const loginRes = await signIn('credentials', {
        redirect: false,
        email: data.admin_email,
        password: data.admin_password,
      });

      if (loginRes?.error) {
        // Fallback to manual login if auto sign-in has any issue
        router.push('/login?onboarding=complete');
      } else {
        window.location.href = '/dashboard';
      }
    } catch (err: any) {
      setSubmitError(err.message || 'An error occurred. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // ── Room type helpers ────────────────────────────────────────────────────
  const addRoomType = () => update('room_types', [...data.room_types, { name: '', capacity: 2, base_price: 2000 }]);
  const updateRoomType = (i: number, field: string, value: any) => {
    const rt = [...data.room_types];
    (rt[i] as any)[field] = value;
    update('room_types', rt);
  };
  const removeRoomType = (i: number) => {
    if (data.room_types.length <= 1) return;
    update('room_types', data.room_types.filter((_, idx) => idx !== i));
  };

  // ── Staff helpers ────────────────────────────────────────────────────────
  const addStaff = () => update('staff', [...data.staff, { name: '', email: '', role: 'Receptionist' }]);
  const updateStaff = (i: number, field: string, value: any) => {
    const st = [...data.staff];
    (st[i] as any)[field] = value;
    update('staff', st);
  };
  const removeStaff = (i: number) => update('staff', data.staff.filter((_, idx) => idx !== i));

  const progressPct = ((step - 1) / (STEPS.length - 1)) * 100;

  return (
    <div className="min-h-screen bg-[#f8fafc]" style={{ fontFamily: "'Inter', -apple-system, sans-serif" }}>
      {/* ── Top Nav ─────────────────────────────────────────────────── */}
      <div className="bg-brand-navy-900 border-b border-brand-navy-800 px-4 sm:px-6 h-16 flex items-center justify-between sticky top-0 z-50">
        <Link href="/" className="flex items-center gap-2.5 no-underline">
          <div className="w-8 h-8 rounded-lg bg-brand-orange-500 flex items-center justify-center">
            <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="#fff" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" /></svg>
          </div>
          <span className="font-extrabold text-lg text-white tracking-tight">Radha AI</span>
        </Link>
        <div className="text-[13px] text-gray-400">
          Already have an account? <Link href="/login" className="text-brand-orange-500 font-semibold no-underline hover:text-brand-orange-400 transition-colors">Sign in</Link>
        </div>
      </div>

      {/* ── Hero Banner ─────────────────────────────────────────────── */}
      <div className="bg-brand-navy-900 pb-16 pt-8 sm:pt-10 relative overflow-hidden">
        <div className="absolute inset-0 opacity-[0.04]" style={{ backgroundImage: 'radial-gradient(circle at 25% 0%, #f97316 0%, transparent 50%), radial-gradient(circle at 75% 100%, #f97316 0%, transparent 50%)' }} />

        <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center relative z-10">
          <h1 className="text-xl sm:text-3xl font-extrabold text-white tracking-tight mb-2">
            Set up your hotel
          </h1>
          <p className="text-xs sm:text-sm text-gray-400 max-w-md mx-auto">
            Complete these steps to get your AI hotel assistant live
          </p>

          {/* Progress bar */}
          <div className="mt-6 max-w-sm mx-auto">
            <div className="flex justify-between text-[10px] sm:text-[11px] font-bold mb-2">
              <span className="text-brand-orange-500">Step {step} of {STEPS.length}</span>
              <span className="text-gray-500">{Math.round(progressPct)}% Complete</span>
            </div>
            <div className="h-2 bg-brand-navy-800 rounded-full overflow-hidden">
              <div className="h-full bg-gradient-to-r from-brand-orange-500 to-brand-orange-600 rounded-full transition-all duration-500 ease-out" style={{ width: `${Math.max(progressPct, 4)}%` }} />
            </div>
          </div>
        </div>
      </div>

      {/* ── Main Content ────────────────────────────────────────────── */}
      <div className="max-w-4xl mx-auto px-4 sm:px-6 -mt-8 pb-12 relative z-10">

        {/* Step Indicators */}
        <div className="flex gap-1.5 sm:gap-2 mb-6 overflow-x-auto pb-2 scrollbar-hide">
          {STEPS.map((s) => {
            const isActive = step === s.id;
            const isCompleted = step > s.id;
            return (
              <button
                key={s.id}
                onClick={() => isCompleted && setStep(s.id)}
                className={`flex-1 min-w-[68px] sm:min-w-[85px] px-2 py-2.5 sm:py-3 rounded-xl sm:rounded-2xl border transition-all duration-200 flex flex-col items-center gap-1.5 ${
                  isActive
                    ? 'bg-brand-navy-900 border-brand-orange-500 shadow-lg shadow-brand-navy-900/30'
                    : isCompleted
                    ? 'bg-white border-brand-orange-200 shadow-md cursor-pointer hover:shadow-lg hover:border-brand-orange-300'
                    : 'bg-white border-gray-100 shadow-sm cursor-default'
                }`}
              >
                <div className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-xs sm:text-sm font-extrabold ${
                  isActive
                    ? 'bg-brand-orange-500 text-white'
                    : isCompleted
                    ? 'bg-brand-orange-100 text-brand-orange-600'
                    : 'bg-gray-100 text-gray-400'
                }`}>
                  {isCompleted ? (
                    <svg className="w-3.5 h-3.5 sm:w-4 sm:h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                  ) : (
                    s.id
                  )}
                </div>
                <div className={`text-[8px] sm:text-[10px] font-bold whitespace-nowrap leading-tight ${
                  isActive ? 'text-white' : isCompleted ? 'text-brand-orange-600' : 'text-gray-400'
                }`}>
                  {s.title}
                </div>
              </button>
            );
          })}
        </div>

        {/* Main Form Card */}
        <div className="bg-white rounded-2xl sm:rounded-3xl shadow-xl shadow-gray-200/50 border border-gray-100 overflow-hidden">
          {/* Card Header */}
          <div className="px-6 sm:px-8 pt-5 sm:pt-6 pb-4 sm:pb-5 border-b border-gray-100 bg-gradient-to-r from-gray-50/80 to-white flex items-center gap-3.5">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-brand-navy-900 flex items-center justify-center shrink-0">
              <span className="text-brand-orange-500 text-lg sm:text-xl font-black">{step}</span>
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-brand-navy-900 tracking-tight">{STEPS[step - 1].title}</h2>
              <p className="text-xs sm:text-[13px] text-gray-400">{STEPS[step - 1].desc}</p>
            </div>
          </div>

          {/* Card Body */}
          <div className="px-6 sm:px-8 py-6 sm:py-8 animate-[fadeIn_0.3s_ease-out]">

            {/* ── Step 1: Hotel Info ──────────────────────────────────────── */}
            {step === 1 && (
              <div className="space-y-6">
                <div className="grid gap-5 grid-cols-1 sm:grid-cols-2">
                  <Field label="Hotel Name *" error={errors.hotel_name}>
                    <input type="text" value={data.hotel_name} onChange={e => update('hotel_name', e.target.value)} placeholder="e.g. The Grand Luxury Hotel" />
                  </Field>
                  <Field label="Hotel Address">
                    <input type="text" value={data.hotel_address} onChange={e => update('hotel_address', e.target.value)} placeholder="123 Main Street, City, State" />
                  </Field>
                  <Field label="Hotel Phone">
                    <input type="tel" value={data.hotel_phone} onChange={e => update('hotel_phone', e.target.value)} placeholder="+91 98765 43210" />
                  </Field>
                  <Field label="Hotel Email">
                    <input type="email" value={data.hotel_email} onChange={e => update('hotel_email', e.target.value)} placeholder="info@yourhotel.com" />
                  </Field>
                </div>

                <div className="border-t border-gray-100 pt-6">
                  <h3 className="text-sm font-extrabold text-brand-navy-900 mb-4 flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-brand-orange-50 flex items-center justify-center">
                      <svg className="w-3.5 h-3.5 text-brand-orange-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>
                    </span>
                    Your Admin Account
                  </h3>
                  <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
                    <Field label="Your Name *" error={errors.admin_name}>
                      <input type="text" value={data.admin_name} onChange={e => update('admin_name', e.target.value)} placeholder="Priya Sharma" />
                    </Field>
                    <Field label="Email Address *" error={errors.admin_email}>
                      <input type="email" value={data.admin_email} onChange={e => update('admin_email', e.target.value)} placeholder="admin@yourhotel.com" />
                    </Field>
                    <Field label="Password *" error={errors.admin_password} hint="Minimum 8 characters">
                      <input type="password" value={data.admin_password} onChange={e => update('admin_password', e.target.value)} placeholder="••••••••••" />
                    </Field>
                  </div>
                </div>
              </div>
            )}

            {/* ── Step 2: Room Setup ──────────────────────────────────────── */}
            {step === 2 && (
              <div className="space-y-4">
                <p className="text-sm text-gray-500 mb-2">
                  Define your room categories. You can add individual rooms later from the dashboard.
                </p>
                {data.room_types.map((rt, i) => (
                  <div key={i} className="grid grid-cols-1 sm:grid-cols-[1fr_90px_130px_40px] gap-3 items-end bg-gray-50 rounded-xl p-4 border border-gray-100">
                    <Field label={`Room Type ${i + 1}`} error={errors[`room_type_${i}_name`]}>
                      <input type="text" value={rt.name} onChange={e => updateRoomType(i, 'name', e.target.value)} placeholder="e.g. Deluxe Room" />
                    </Field>
                    <Field label="Capacity" hint="Persons">
                      <input type="number" value={rt.capacity} min={1} max={20} onChange={e => updateRoomType(i, 'capacity', parseInt(e.target.value))} />
                    </Field>
                    <Field label="Price/Night" hint="₹" error={errors[`room_type_${i}_price`]}>
                      <input type="number" value={rt.base_price} min={1} onChange={e => updateRoomType(i, 'base_price', parseFloat(e.target.value))} placeholder="2500" />
                    </Field>
                    {data.room_types.length > 1 && (
                      <button onClick={() => removeRoomType(i)} className="w-9 h-9 rounded-lg bg-red-50 border border-red-100 text-red-500 text-lg flex items-center justify-center cursor-pointer hover:bg-red-100 transition-colors self-end">×</button>
                    )}
                  </div>
                ))}
                <button onClick={addRoomType} className="flex items-center gap-2 px-5 py-3 rounded-xl border-2 border-dashed border-brand-orange-200 bg-brand-orange-50/50 text-brand-orange-600 font-semibold text-sm cursor-pointer hover:bg-brand-orange-50 hover:border-brand-orange-300 transition-all w-fit">
                  + Add Room Type
                </button>
              </div>
            )}

            {/* ── Step 3: Branding & AI ───────────────────────────────────── */}
            {step === 3 && (
              <div className="space-y-5">
                <div className="grid gap-5 grid-cols-1 sm:grid-cols-2">
                  <Field label="AI Assistant Name" hint="Guests will see this name in chat">
                    <input type="text" value={data.ai_persona_name} onChange={e => update('ai_persona_name', e.target.value)} placeholder="e.g. Radha, Aria, Nova" />
                  </Field>
                  <Field label="Brand Color" hint="Used in the chat widget">
                    <div className="flex gap-3 items-center">
                      <input type="color" value={data.primary_color} onChange={e => update('primary_color', e.target.value)} className="!w-12 !h-10 !p-0.5 !rounded-lg cursor-pointer" />
                      <input type="text" value={data.primary_color} onChange={e => update('primary_color', e.target.value)} placeholder="#f97316" className="flex-1" />
                    </div>
                  </Field>
                </div>
                <Field label="AI Welcome Message" hint="First message guests see when they start a chat">
                  <textarea
                    value={data.welcome_message}
                    onChange={e => update('welcome_message', e.target.value)}
                    rows={4}
                    placeholder="Hello! Welcome to our hotel. How can I assist you today?"
                    className="resize-y"
                  />
                </Field>
                {/* Live Preview */}
                <div className="bg-brand-navy-900 rounded-2xl p-5 border border-brand-navy-800">
                  <div className="text-[10px] font-bold text-brand-orange-500 uppercase tracking-[0.15em] mb-3">Live Preview</div>
                  <div className="rounded-xl overflow-hidden" style={{ backgroundColor: data.primary_color }}>
                    <div className="px-4 py-3 flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center text-white text-xs font-bold">{(data.ai_persona_name || 'A')[0]}</div>
                      <div>
                        <div className="text-white text-sm font-bold">{data.ai_persona_name || 'AI Assistant'}</div>
                        <div className="text-white/70 text-[10px]">{data.hotel_name || 'Your Hotel'}</div>
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 bg-brand-navy-800 rounded-xl rounded-tl-sm px-4 py-3 text-sm text-gray-300 max-w-[85%]">
                    {data.welcome_message || 'Hello! Welcome to our hotel. How can I assist you today?'}
                  </div>
                </div>
              </div>
            )}

            {/* ── Step 4: WhatsApp ────────────────────────────────────────── */}
            {step === 4 && (
              <div className="space-y-5">
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
                  <div className="font-bold text-emerald-800 mb-2 text-sm">📋 Before you start</div>
                  <ol className="text-[13px] text-emerald-700 pl-5 space-y-1.5 list-decimal">
                    <li>Create a WhatsApp Business account at <a href="https://business.facebook.com" target="_blank" rel="noreferrer" className="text-emerald-800 underline">business.facebook.com</a></li>
                    <li>Set up a WhatsApp Business App in Meta Developer Console</li>
                    <li>Add a phone number and get your <strong>Phone Number ID</strong></li>
                    <li>Copy your <strong>WhatsApp Business Account (WABA) ID</strong></li>
                    <li>Set a <strong>Verify Token</strong> (any secure random string)</li>
                  </ol>
                </div>
                <div className="space-y-4">
                  <Field label="Phone Number ID" hint="From Meta Developer Console → WhatsApp → API Setup">
                    <input type="text" value={data.whatsapp_phone_number_id} onChange={e => update('whatsapp_phone_number_id', e.target.value)} placeholder="e.g. 123456789012345" />
                  </Field>
                  <Field label="WhatsApp Business Account ID (WABA ID)">
                    <input type="text" value={data.whatsapp_waba_id} onChange={e => update('whatsapp_waba_id', e.target.value)} placeholder="e.g. 987654321098765" />
                  </Field>
                  <Field label="Webhook Verify Token" hint="A random secret you define — must match Meta webhook configuration">
                    <input type="text" value={data.whatsapp_verify_token} onChange={e => update('whatsapp_verify_token', e.target.value)} placeholder="e.g. my-secure-token-123" />
                  </Field>
                  <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-[13px] text-amber-800">
                    ⚠️ <strong>Skip this step for now</strong> if you don&apos;t have WhatsApp credentials yet. You can complete WhatsApp setup later from the Settings page.
                  </div>
                </div>
              </div>
            )}

            {/* ── Step 5: Knowledge Base ──────────────────────────────────── */}
            {step === 5 && (
              <div className="space-y-5">
                <p className="text-sm text-gray-500">
                  Upload documents that the AI will use to answer guest questions — room service menus, hotel policies, FAQs, local guides, SOPs, etc.
                </p>
                <div
                  className="border-2 border-dashed border-brand-orange-200 rounded-2xl p-8 sm:p-10 text-center bg-brand-orange-50/30 cursor-pointer hover:border-brand-orange-400 hover:bg-brand-orange-50/50 transition-all group"
                  onDragOver={e => e.preventDefault()}
                  onDrop={e => {
                    e.preventDefault();
                    const allowed = ['application/pdf', 'text/plain', 'text/markdown'];
                    const files = Array.from(e.dataTransfer.files).filter(f => allowed.includes(f.type) || f.name.endsWith('.md') || f.name.endsWith('.txt') || f.name.endsWith('.pdf'));
                    update('knowledge_files', [...data.knowledge_files, ...files]);
                  }}
                  onClick={() => document.getElementById('kb-file-input')?.click()}
                >
                  <div className="w-14 h-14 rounded-2xl bg-brand-orange-100 flex items-center justify-center text-2xl mx-auto mb-4 group-hover:scale-110 transition-transform">📄</div>
                  <div className="font-bold text-brand-navy-900 mb-1.5 text-sm sm:text-base">Drag &amp; drop PDF, TXT, or Markdown files here</div>
                  <div className="text-xs sm:text-[13px] text-gray-500 mb-5">Or click to browse from your computer</div>
                  <div className="inline-flex items-center gap-2 bg-brand-navy-900 text-white px-5 py-2.5 rounded-xl text-sm font-semibold shadow-md hover:bg-brand-navy-800 transition-colors">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                    Browse Files
                  </div>
                  <input
                    id="kb-file-input"
                    type="file"
                    multiple accept=".pdf,.txt,.md"
                    className="hidden"
                    onChange={e => {
                      const files = Array.from(e.target.files || []);
                      update('knowledge_files', [...data.knowledge_files, ...files]);
                    }}
                  />
                </div>

                {data.knowledge_files.length > 0 && (
                  <div className="space-y-2">
                    {data.knowledge_files.map((f, i) => (
                      <div key={i} className="flex items-center justify-between px-4 py-3 bg-gray-50 rounded-xl border border-gray-100">
                        <div className="flex items-center gap-2.5 text-sm text-brand-navy-900 min-w-0">
                          <span className="shrink-0">📄</span>
                          <span className="font-semibold truncate">{f.name}</span>
                          <span className="text-gray-400 text-xs shrink-0">({(f.size / 1024).toFixed(1)} KB)</span>
                        </div>
                        <button onClick={() => update('knowledge_files', data.knowledge_files.filter((_, j) => j !== i))} className="bg-transparent border-none text-red-400 text-lg cursor-pointer hover:text-red-600 transition-colors shrink-0 ml-2">×</button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="text-xs text-gray-400">
                  💡 You can also upload documents later from <strong className="text-gray-500">Dashboard → Settings → Knowledge Base</strong>. We recommend uploading your room service menu first.
                </div>
              </div>
            )}

            {/* ── Step 6: Staff Accounts ──────────────────────────────────── */}
            {step === 6 && (
              <div className="space-y-4">
                <p className="text-sm text-gray-500">
                  Invite your team members. They&apos;ll receive an email with login instructions. Your admin account is already created.
                </p>
                {data.staff.length === 0 && (
                  <div className="bg-gray-50 border border-gray-100 rounded-2xl p-8 text-center">
                    <div className="w-12 h-12 rounded-2xl bg-gray-100 flex items-center justify-center text-2xl mx-auto mb-3">👤</div>
                    <div className="font-semibold text-gray-500 mb-2 text-sm">No staff added yet</div>
                    <p className="text-xs text-gray-400">You can skip this step and add team members later from Settings.</p>
                  </div>
                )}
                {data.staff.map((st, i) => (
                  <div key={i} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_140px_40px] gap-3 items-end bg-gray-50 rounded-xl p-4 border border-gray-100">
                    <Field label="Name">
                      <input type="text" value={st.name} onChange={e => updateStaff(i, 'name', e.target.value)} placeholder="Rahul Sharma" />
                    </Field>
                    <Field label="Email">
                      <input type="email" value={st.email} onChange={e => updateStaff(i, 'email', e.target.value)} placeholder="rahul@yourhotel.com" />
                    </Field>
                    <Field label="Role">
                      <select value={st.role} onChange={e => updateStaff(i, 'role', e.target.value)}>
                        {ROLE_OPTIONS.map(r => <option key={r}>{r}</option>)}
                      </select>
                    </Field>
                    <button onClick={() => removeStaff(i)} className="w-9 h-9 rounded-lg bg-red-50 border border-red-100 text-red-500 text-lg flex items-center justify-center cursor-pointer hover:bg-red-100 transition-colors self-end shrink-0">×</button>
                  </div>
                ))}
                <button onClick={addStaff} className="flex items-center gap-2 px-5 py-3 rounded-xl border-2 border-dashed border-brand-orange-200 bg-brand-orange-50/50 text-brand-orange-600 font-semibold text-sm cursor-pointer hover:bg-brand-orange-50 hover:border-brand-orange-300 transition-all w-fit">
                  + Add Team Member
                </button>
              </div>
            )}

            {/* ── Step 7: Review & Launch ─────────────────────────────────── */}
            {step === 7 && (
              <div className="space-y-6">
                {submitError && (
                  <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-red-600 text-sm font-medium">
                    ⚠️ {submitError}
                  </div>
                )}
                <div className="bg-brand-navy-900 rounded-2xl p-5 sm:p-6 text-white">
                  <h3 className="text-lg font-extrabold mb-4 flex items-center gap-2">
                    🏨 {data.hotel_name || 'Your Hotel'}
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 text-[13px]">
                    {[
                      { label: 'Admin', value: `${data.admin_name}` },
                      { label: 'Email', value: data.admin_email },
                      { label: 'Room Types', value: `${data.room_types.length} type(s)` },
                      { label: 'AI Persona', value: data.ai_persona_name },
                      { label: 'WhatsApp', value: data.whatsapp_phone_number_id ? '✅ Connected' : '⏭️ Skipped' },
                      { label: 'Knowledge Files', value: `${data.knowledge_files.length} file(s)` },
                      { label: 'Staff Invited', value: `${data.staff.length} member(s)` },
                    ].map((row, i) => (
                      <div key={i}>
                        <div className="text-gray-500 font-semibold uppercase tracking-wider text-[9px] mb-1">{row.label}</div>
                        <div className="text-white font-semibold text-sm truncate">{row.value}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  {[
                    { label: 'Hotel information saved', done: !!data.hotel_name },
                    { label: 'Room types configured', done: data.room_types.length > 0 },
                    { label: 'AI persona set', done: !!data.ai_persona_name },
                    { label: 'WhatsApp connected', done: !!data.whatsapp_phone_number_id, optional: true },
                    { label: 'Knowledge base uploaded', done: data.knowledge_files.length > 0, optional: true },
                    { label: 'Admin account ready', done: !!data.admin_email },
                  ].map((item, i) => (
                    <div key={i} className="flex items-center gap-3 text-sm">
                      <span className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${item.done ? 'bg-emerald-500' : item.optional ? 'bg-amber-100' : 'bg-gray-100'}`}>
                        {item.done && <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>}
                      </span>
                      <span className={item.done ? 'text-brand-navy-900 font-medium' : 'text-gray-400'}>{item.label}</span>
                      {item.optional && !item.done && <span className="text-[10px] text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full font-semibold border border-amber-100">Optional</span>}
                    </div>
                  ))}
                </div>

                <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-emerald-700 text-sm">
                  🎉 By clicking <strong>Launch Hotel</strong>, your Radha AI dashboard will be activated and you can sign in immediately.
                </div>
              </div>
            )}
          </div>

          {/* Card Footer — Navigation Buttons */}
          <div className="px-6 sm:px-8 py-4 sm:py-5 border-t border-gray-100 bg-gray-50/50 flex justify-between gap-3">
            {step > 1 ? (
              <button onClick={handleBack} className="px-5 sm:px-7 py-2.5 sm:py-3 rounded-xl border border-gray-200 bg-white text-gray-600 text-sm font-semibold cursor-pointer hover:bg-gray-50 hover:border-gray-300 transition-all flex items-center gap-2">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
                Back
              </button>
            ) : <div />}

            {step < 7 ? (
              <button onClick={handleNext} className="px-6 sm:px-8 py-2.5 sm:py-3 rounded-xl border-none bg-brand-navy-900 text-white text-sm font-bold cursor-pointer hover:bg-brand-navy-800 transition-all flex items-center gap-2 shadow-lg shadow-brand-navy-900/20">
                Continue
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
              </button>
            ) : (
              <button onClick={handleSubmit} disabled={loading} className={`px-6 sm:px-8 py-2.5 sm:py-3 rounded-xl border-none text-white text-sm font-bold flex items-center gap-2 shadow-lg transition-all ${loading ? 'bg-gray-400 cursor-not-allowed' : 'bg-brand-orange-500 hover:bg-brand-orange-600 cursor-pointer shadow-brand-orange-500/25'}`}>
                {loading ? (
                  <>
                    <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                    Launching...
                  </>
                ) : (
                  <>
                    🚀 Launch Hotel
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      <style>{`
        input, textarea, select {
          width: 100%;
          padding: 10px 14px;
          border: 1px solid #e2e8f0;
          border-radius: 10px;
          font-size: 14px;
          color: #0f172a;
          background: #fff;
          outline: none;
          box-sizing: border-box;
          font-family: inherit;
          transition: border-color 0.2s, box-shadow 0.2s;
        }
        input:focus, textarea:focus, select:focus {
          border-color: #f97316;
          box-shadow: 0 0 0 3px rgba(249,115,22,0.1);
        }
        input::placeholder, textarea::placeholder {
          color: #94a3b8;
        }
      `}</style>
    </div>
  );
}

// ── Field Component ────────────────────────────────────────────────────────
function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">{label}</label>
      {children}
      {hint && <span className="text-[11px] text-gray-400">{hint}</span>}
      {error && <span className="text-[11px] text-red-500 font-semibold">{error}</span>}
    </div>
  );
}
