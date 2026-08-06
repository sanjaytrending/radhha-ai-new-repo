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
  { id: 1, title: 'Hotel Information', desc: 'Basic hotel details and admin credentials' },
  { id: 2, title: 'Room Setup', desc: 'Room categories and base pricing' },
  { id: 3, title: 'Branding & AI', desc: 'AI assistant persona and primary color' },
  { id: 4, title: 'WhatsApp', desc: 'Connect Meta WhatsApp Business API' },
  { id: 5, title: 'Knowledge Base', desc: 'Upload menus, policies, and hotel FAQs' },
  { id: 6, title: 'Staff Accounts', desc: 'Invite team members and set permissions' },
  { id: 7, title: 'Review & Launch', desc: 'Final confirmation and system activation' },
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
    ai_persona_name: 'Nexus Concierge',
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

  return (
    <div style={{ minHeight: '100vh', background: '#F9FAFB', fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif" }}>
      {/* Enterprise Top Navigation */}
      <header style={{ background: '#FFFFFF', borderBottom: '1px solid #E5E7EB', padding: '0 32px', height: 64, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none' }}>
          <div style={{ width: 32, height: 32, borderRadius: 8, background: '#f97316', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="#ffffff" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" /></svg>
          </div>
          <span style={{ fontWeight: 800, fontSize: 18, color: '#111827', letterSpacing: '-0.4px' }}>
            Hospitality<span style={{ color: '#f97316' }}>OS</span>
          </span>
        </Link>
        <div style={{ fontSize: 13, color: '#6B7280' }}>
          Already registered? <Link href="/login" style={{ color: '#f97316', fontWeight: 600, textDecoration: 'none' }}>Sign in</Link>
        </div>
      </header>

      <main style={{ maxWidth: 1040, margin: '0 auto', padding: '40px 24px' }}>
        {/* Wizard Title Section */}
        <div style={{ textAlign: 'center', marginBottom: 36 }}>
          <h1 style={{ fontSize: 36, fontWeight: 800, color: '#111827', letterSpacing: '-0.8px', marginBottom: 8 }}>
            Setup Your Hotel
          </h1>
          <p style={{ color: '#6B7280', fontSize: 15, fontWeight: 400 }}>
            Complete these steps before launching your Hospitality OS.
          </p>
        </div>

        {/* Enterprise Numbered Stepper (Stripe / Vercel / Linear Style) */}
        <nav aria-label="Progress" style={{ marginBottom: 40, padding: '0 8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', position: 'relative' }}>
            {STEPS.map((s, idx) => {
              const isCompleted = step > s.id;
              const isActive = step === s.id;
              const isUpcoming = step < s.id;

              return (
                <React.Fragment key={s.id}>
                  {/* Step Item */}
                  <div
                    onClick={() => isCompleted && setStep(s.id)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      cursor: isCompleted ? 'pointer' : 'default',
                      flex: '0 0 auto',
                      zIndex: 2,
                      userSelect: 'none',
                    }}
                  >
                    {/* Circle Numbered Indicator */}
                    <div
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: '50%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 14,
                        fontWeight: 700,
                        transition: 'all 200ms ease-in-out',
                        background: isCompleted ? '#f97316' : isActive ? '#FFFFFF' : '#FFFFFF',
                        border: isCompleted
                          ? 'none'
                          : isActive
                          ? '2.5px solid #f97316'
                          : '1.5px solid #E5E7EB',
                        color: isCompleted ? '#FFFFFF' : isActive ? '#f97316' : '#9CA3AF',
                        boxShadow: isActive ? '0 2px 10px rgba(249, 115, 22, 0.25)' : 'none',
                      }}
                    >
                      {isCompleted ? (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      ) : (
                        s.id
                      )}
                    </div>

                    {/* Step Title Label */}
                    <span
                      style={{
                        marginTop: 8,
                        fontSize: 12,
                        fontWeight: isActive ? 700 : isCompleted ? 600 : 500,
                        color: isActive ? '#111827' : isCompleted ? '#374151' : '#9CA3AF',
                        whiteSpace: 'nowrap',
                        transition: 'color 200ms ease-in-out',
                      }}
                    >
                      {s.title}
                    </span>
                  </div>

                  {/* Connector Line between Steps */}
                  {idx < STEPS.length - 1 && (
                    <div
                      style={{
                        flex: 1,
                        height: 2,
                        background: step > idx + 1 ? '#f97316' : '#E5E7EB',
                        margin: '18px 8px 0 8px',
                        transition: 'background-color 200ms ease-in-out',
                        zIndex: 1,
                      }}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </nav>

        {/* Main Form Container Card */}
        <div style={{ background: '#FFFFFF', border: '1px solid #E5E7EB', borderRadius: 16, boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.05)', padding: 36, marginBottom: 28 }}>
          {/* Form Step Header */}
          <div style={{ borderBottom: '1px solid #F3F4F6', paddingBottom: 20, marginBottom: 28, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.6px', color: '#f97316', background: '#FFF7ED', border: '1px solid #FFEDD5', padding: '2px 8px', borderRadius: 4 }}>
                  Step {step} of 7
                </span>
                <h2 style={{ fontSize: 20, fontWeight: 700, color: '#111827', margin: 0 }}>
                  {STEPS[step - 1].title}
                </h2>
              </div>
              <p style={{ fontSize: 13, color: '#6B7280', margin: 0 }}>
                {STEPS[step - 1].desc}
              </p>
            </div>
          </div>

          {/* ── Step 1: Hotel Info ──────────────────────────────────────── */}
          {step === 1 && (
            <div style={{ display: 'grid', gap: 24 }}>
              <div style={{ display: 'grid', gap: 20, gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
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

              <div style={{ borderTop: '1px solid #F3F4F6', paddingTop: 24, marginTop: 8 }}>
                <h3 style={{ fontSize: 15, fontWeight: 700, color: '#111827', marginBottom: 16 }}>Admin Account Credentials</h3>
                <div style={{ display: 'grid', gap: 20, gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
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
            <div style={{ display: 'grid', gap: 20 }}>
              <p style={{ fontSize: 14, color: '#6B7280', margin: 0 }}>
                Define your room categories. You can add individual room numbers from the dashboard later.
              </p>
              {data.room_types.map((rt, i) => (
                <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr auto auto auto', gap: 16, alignItems: 'end', background: '#F9FAFB', borderRadius: 10, padding: 16, border: '1px solid #E5E7EB' }}>
                  <Field label={`Room Type ${i + 1}`} error={errors[`room_type_${i}_name`]}>
                    <input type="text" value={rt.name} onChange={e => updateRoomType(i, 'name', e.target.value)} placeholder="e.g. Deluxe Room" />
                  </Field>
                  <Field label="Capacity" hint="Persons">
                    <input type="number" value={rt.capacity} min={1} max={20} onChange={e => updateRoomType(i, 'capacity', parseInt(e.target.value))} style={{ width: 90 }} />
                  </Field>
                  <Field label="Base Price/Night" hint="₹" error={errors[`room_type_${i}_price`]}>
                    <input type="number" value={rt.base_price} min={1} onChange={e => updateRoomType(i, 'base_price', parseFloat(e.target.value))} style={{ width: 130 }} placeholder="2500" />
                  </Field>
                  {data.room_types.length > 1 && (
                    <button onClick={() => removeRoomType(i)} style={{ background: '#FEE2E2', border: 'none', borderRadius: 6, width: 36, height: 38, cursor: 'pointer', color: '#EF4444', fontSize: 18, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>×</button>
                  )}
                </div>
              ))}
              <button onClick={addRoomType} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 18px', borderRadius: 8, border: '1px dashed #f97316', background: '#FFF7ED', color: '#f97316', fontWeight: 600, fontSize: 13, cursor: 'pointer', width: 'fit-content' }}>
                + Add Room Category
              </button>
            </div>
          )}

          {/* ── Step 3: Branding & AI ───────────────────────────────────── */}
          {step === 3 && (
            <div style={{ display: 'grid', gap: 20 }}>
              <div style={{ display: 'grid', gap: 20, gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
                <Field label="AI Assistant Persona Name" hint="Displayed to guests in AI chat conversations">
                  <input type="text" value={data.ai_persona_name} onChange={e => update('ai_persona_name', e.target.value)} placeholder="e.g. Nexus Concierge, Aria, Nova" />
                </Field>
                <Field label="Brand Accent Color" hint="Primary theme color for widget">
                  <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                    <input type="color" value={data.primary_color} onChange={e => update('primary_color', e.target.value)} style={{ width: 48, height: 40, borderRadius: 6, border: '1px solid #E5E7EB', cursor: 'pointer' }} />
                    <input type="text" value={data.primary_color} onChange={e => update('primary_color', e.target.value)} placeholder="#f97316" style={{ flex: 1 }} />
                  </div>
                </Field>
              </div>
              <Field label="AI Welcome Greeting" hint="Initial greeting message sent when guest opens chat">
                <textarea
                  value={data.welcome_message}
                  onChange={e => update('welcome_message', e.target.value)}
                  rows={3}
                  placeholder="Hello! Welcome to our hotel. How can I assist you today?"
                  style={{ resize: 'vertical' }}
                />
              </Field>

              {/* Clean Enterprise Preview Box */}
              <div style={{ background: '#F9FAFB', borderRadius: 10, padding: 20, border: '1px solid #E5E7EB' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#6B7280', marginBottom: 12, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  Widget Preview
                </div>
                <div style={{ background: data.primary_color, color: '#FFFFFF', borderRadius: 8, padding: '10px 14px', fontWeight: 700, fontSize: 14, marginBottom: 8 }}>
                  {data.ai_persona_name || 'AI Assistant'} — {data.hotel_name || 'Your Hotel'}
                </div>
                <div style={{ background: '#111827', color: '#FFFFFF', borderRadius: 8, borderTopLeftRadius: 2, padding: '10px 14px', fontSize: 13, maxWidth: '85%' }}>
                  {data.welcome_message || 'Hello! Welcome to our hotel. How can I assist you today?'}
                </div>
              </div>
            </div>
          )}

          {/* ── Step 4: WhatsApp ────────────────────────────────────────── */}
          {step === 4 && (
            <div style={{ display: 'grid', gap: 20 }}>
              <div style={{ background: '#F0FDF4', border: '1px solid #BBF7D0', borderRadius: 10, padding: 16 }}>
                <div style={{ fontWeight: 700, color: '#166534', fontSize: 14, marginBottom: 6 }}>Prerequisites for WhatsApp Business API</div>
                <ol style={{ fontSize: 13, color: '#15803D', paddingLeft: 20, margin: 0, lineHeight: 1.8 }}>
                  <li>Create a Meta Business Manager account at <a href="https://business.facebook.com" target="_blank" rel="noreferrer" style={{ color: '#166534', fontWeight: 600 }}>business.facebook.com</a></li>
                  <li>Configure WhatsApp product in Meta Developer Console</li>
                  <li>Copy your <strong>Phone Number ID</strong> and <strong>WABA ID</strong></li>
                </ol>
              </div>
              <div style={{ display: 'grid', gap: 16 }}>
                <Field label="Phone Number ID" hint="Meta Developer Console → WhatsApp → API Setup">
                  <input type="text" value={data.whatsapp_phone_number_id} onChange={e => update('whatsapp_phone_number_id', e.target.value)} placeholder="e.g. 123456789012345" />
                </Field>
                <Field label="WhatsApp Business Account ID (WABA ID)">
                  <input type="text" value={data.whatsapp_waba_id} onChange={e => update('whatsapp_waba_id', e.target.value)} placeholder="e.g. 987654321098765" />
                </Field>
                <Field label="Webhook Verify Token" hint="Security secret token configured in Meta webhook setup">
                  <input type="text" value={data.whatsapp_verify_token} onChange={e => update('whatsapp_verify_token', e.target.value)} placeholder="e.g. my-secure-token-123" />
                </Field>
                <div style={{ background: '#FEFCE8', border: '1px solid #FEF08A', borderRadius: 8, padding: 12, fontSize: 13, color: '#854D0E' }}>
                  ℹ️ You can skip WhatsApp setup for now and connect API credentials later from <strong>Dashboard → Settings</strong>.
                </div>
              </div>
            </div>
          )}

          {/* ── Step 5: Knowledge Base ──────────────────────────────────── */}
          {step === 5 && (
            <div style={{ display: 'grid', gap: 20 }}>
              <p style={{ fontSize: 14, color: '#6B7280', margin: 0 }}>
                Upload PDFs, TXT, or Markdown documents (menus, FAQs, house rules) to train your AI Concierge.
              </p>
              <div
                style={{ border: '2px dashed #D1D5DB', borderRadius: 12, padding: 36, textAlign: 'center', background: '#FAFAFA', cursor: 'pointer' }}
                onDragOver={e => e.preventDefault()}
                onDrop={e => {
                  e.preventDefault();
                  const allowed = ['application/pdf', 'text/plain', 'text/markdown'];
                  const files = Array.from(e.dataTransfer.files).filter(f => allowed.includes(f.type) || f.name.endsWith('.md') || f.name.endsWith('.txt') || f.name.endsWith('.pdf'));
                  update('knowledge_files', [...data.knowledge_files, ...files]);
                }}
                onClick={() => document.getElementById('kb-file-input')?.click()}
              >
                <div style={{ fontSize: 14, fontWeight: 700, color: '#111827', marginBottom: 4 }}>
                  Drag & drop PDF, TXT, or Markdown files here
                </div>
                <div style={{ fontSize: 13, color: '#6B7280', marginBottom: 16 }}>Or click to select files from your computer</div>
                <div style={{ display: 'inline-block', background: '#111827', color: '#FFFFFF', padding: '9px 18px', borderRadius: 6, fontSize: 13, fontWeight: 600 }}>
                  Browse Files
                </div>
                <input
                  id="kb-file-input"
                  type="file"
                  multiple accept=".pdf,.txt,.md"
                  style={{ display: 'none' }}
                  onChange={e => {
                    const files = Array.from(e.target.files || []);
                    update('knowledge_files', [...data.knowledge_files, ...files]);
                  }}
                />
              </div>

              {data.knowledge_files.length > 0 && (
                <div style={{ display: 'grid', gap: 8 }}>
                  {data.knowledge_files.map((f, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', background: '#F9FAFB', borderRadius: 8, border: '1px solid #E5E7EB' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#111827' }}>
                        <span style={{ fontWeight: 600 }}>{f.name}</span>
                        <span style={{ color: '#6B7280', fontSize: 12 }}>({(f.size / 1024).toFixed(1)} KB)</span>
                      </div>
                      <button onClick={() => update('knowledge_files', data.knowledge_files.filter((_, j) => j !== i))} style={{ background: 'none', border: 'none', color: '#EF4444', fontSize: 18, cursor: 'pointer' }}>×</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── Step 6: Staff Accounts ──────────────────────────────────── */}
          {step === 6 && (
            <div style={{ display: 'grid', gap: 16 }}>
              <p style={{ fontSize: 14, color: '#6B7280', margin: 0 }}>
                Invite hotel staff members. Your primary admin account is already configured.
              </p>
              {data.staff.length === 0 && (
                <div style={{ background: '#F9FAFB', border: '1px solid #E5E7EB', borderRadius: 10, padding: 20, textAlign: 'center' }}>
                  <div style={{ fontWeight: 600, color: '#4B5563', fontSize: 14, marginBottom: 4 }}>No additional staff members added yet</div>
                  <p style={{ fontSize: 13, color: '#9CA3AF', margin: 0 }}>You can skip this step and invite staff later from Settings.</p>
                </div>
              )}
              {data.staff.map((st, i) => (
                <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto auto', gap: 12, alignItems: 'end', background: '#F9FAFB', borderRadius: 10, padding: 16, border: '1px solid #E5E7EB' }}>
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
                  <button onClick={() => removeStaff(i)} style={{ background: '#FEE2E2', border: 'none', borderRadius: 6, width: 36, height: 38, cursor: 'pointer', color: '#EF4444', fontSize: 18, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>×</button>
                </div>
              ))}
              <button onClick={addStaff} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 18px', borderRadius: 8, border: '1px dashed #f97316', background: '#FFF7ED', color: '#f97316', fontWeight: 600, fontSize: 13, cursor: 'pointer', width: 'fit-content' }}>
                + Add Team Member
              </button>
            </div>
          )}

          {/* ── Step 7: Review & Launch ─────────────────────────────────── */}
          {step === 7 && (
            <div style={{ display: 'grid', gap: 20 }}>
              {submitError && (
                <div style={{ background: '#FEE2E2', border: '1px solid #FCA5A5', borderRadius: 8, padding: 14, color: '#DC2626', fontSize: 14 }}>
                  ⚠️ {submitError}
                </div>
              )}
              <div style={{ background: '#F9FAFB', border: '1px solid #E5E7EB', borderRadius: 12, padding: 20 }}>
                <h3 style={{ fontSize: 16, fontWeight: 700, color: '#111827', marginBottom: 16 }}>{data.hotel_name || 'Your Hotel'} Configuration Summary</h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16, fontSize: 13 }}>
                  {[
                    { label: 'Primary Admin', value: `${data.admin_name} (${data.admin_email})` },
                    { label: 'Hotel Address', value: data.hotel_address || '—' },
                    { label: 'Room Categories', value: `${data.room_types.length} type(s)` },
                    { label: 'AI Concierge Name', value: data.ai_persona_name },
                    { label: 'WhatsApp Status', value: data.whatsapp_phone_number_id ? 'Connected' : 'Pending Setup' },
                    { label: 'Knowledge Files', value: `${data.knowledge_files.length} file(s)` },
                    { label: 'Staff Invited', value: `${data.staff.length} member(s)` },
                  ].map((row, i) => (
                    <div key={i}>
                      <div style={{ color: '#6B7280', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: 10, marginBottom: 4 }}>{row.label}</div>
                      <div style={{ color: '#111827', fontWeight: 600 }}>{row.value}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ display: 'grid', gap: 10 }}>
                {[
                  { label: 'Hotel details & admin credentials', done: !!data.hotel_name },
                  { label: 'Room categories & pricing', done: data.room_types.length > 0 },
                  { label: 'AI concierge persona', done: !!data.ai_persona_name },
                  { label: 'WhatsApp API connection', done: !!data.whatsapp_phone_number_id, optional: true },
                  { label: 'Knowledge base documents', done: data.knowledge_files.length > 0, optional: true },
                  { label: 'Admin account activation', done: !!data.admin_email },
                ].map((item, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14 }}>
                    <span style={{ color: item.done ? '#16A34A' : '#9CA3AF', fontSize: 16, fontWeight: 700 }}>
                      {item.done ? '✓' : '○'}
                    </span>
                    <span style={{ color: item.done ? '#111827' : '#6B7280' }}>{item.label}</span>
                    {item.optional && !item.done && <span style={{ fontSize: 11, color: '#D97706', background: '#FEF3C7', padding: '2px 8px', borderRadius: 4, fontWeight: 600 }}>Optional</span>}
                  </div>
                ))}
              </div>

              <div style={{ background: '#F0FDF4', border: '1px solid #BBF7D0', borderRadius: 10, padding: 16, fontSize: 14, color: '#166534' }}>
                Click <strong>Launch Hotel</strong> to activate your enterprise Hospitality OS workspace and enter the dashboard immediately.
              </div>
            </div>
          )}
        </div>

        {/* Navigation Control Buttons */}
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
          {step > 1 ? (
            <button onClick={handleBack} style={{ padding: '12px 24px', borderRadius: 8, border: '1px solid #D1D5DB', background: '#FFFFFF', color: '#374151', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
              ← Back
            </button>
          ) : <div />}

          {step < 7 ? (
            <button onClick={handleNext} style={{ padding: '12px 32px', borderRadius: 8, border: 'none', background: '#f97316', color: '#FFFFFF', fontSize: 14, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, boxShadow: '0 2px 8px rgba(249,115,22,0.25)' }}>
              Continue →
            </button>
          ) : (
            <button onClick={handleSubmit} disabled={loading} style={{ padding: '12px 32px', borderRadius: 8, border: 'none', background: loading ? '#9CA3AF' : '#f97316', color: '#FFFFFF', fontSize: 14, fontWeight: 700, cursor: loading ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', gap: 8, boxShadow: '0 2px 8px rgba(249,115,22,0.25)' }}>
              {loading ? (
                <>
                  <svg style={{ animation: 'spin 1s linear infinite' }} width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                  Launching...
                </>
              ) : 'Launch Hotel'}
            </button>
          )}
        </div>
      </main>

      <style>{`
        input, textarea, select {
          width: 100%;
          padding: 10px 14px;
          border: 1px solid #D1D5DB;
          border-radius: 6px;
          font-size: 14px;
          color: #111827;
          background: #FFFFFF;
          outline: none;
          box-sizing: border-box;
          font-family: inherit;
          transition: border-color 200ms, box-shadow 200ms;
        }
        input:focus, textarea:focus, select:focus {
          border-color: #f97316;
          box-shadow: 0 0 0 3px rgba(249, 115, 22, 0.15);
        }
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
}

// ── Field Component ────────────────────────────────────────────────────────
function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <label style={{ fontSize: 12, fontWeight: 700, color: '#374151', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{label}</label>
      {children}
      {hint && <span style={{ fontSize: 11, color: '#6B7280' }}>{hint}</span>}
      {error && <span style={{ fontSize: 12, color: '#EF4444', fontWeight: 600 }}>{error}</span>}
    </div>
  );
}
