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
    <div style={{ minHeight: '100vh', background: '#f8f8fc', fontFamily: "'Inter', -apple-system, sans-serif" }}>
      {/* Top Nav */}
      <div style={{ background: '#fff', borderBottom: '1px solid #e5e5f0', padding: '0 24px', height: 60, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none' }}>
          <div style={{ width: 30, height: 30, borderRadius: 8, background: 'linear-gradient(135deg, #f97316, #ea580c)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="#fff" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" /></svg>
          </div>
          <span style={{ fontWeight: 800, fontSize: 18, color: '#1a1a2e', letterSpacing: '-0.5px', display: 'flex', alignItems: 'baseline', gap: 4 }}><span style={{ color: '#f97316' }}>JJ</span><span>Nexus</span></span>
        </Link>
        <div style={{ fontSize: 13, color: '#6b6b88' }}>
          Already have an account? <Link href="/login" style={{ color: '#ea580c', fontWeight: 600, textDecoration: 'none' }}>Sign in</Link>
        </div>
      </div>

      <div style={{ maxWidth: 960, margin: '0 auto', padding: '40px 24px' }}>
        {/* Progress Header */}
        <div style={{ textAlign: 'center', marginBottom: 40 }}>
          <h1 style={{ fontSize: 28, fontWeight: 900, color: '#1a1a2e', letterSpacing: '-0.5px', marginBottom: 8 }}>Set up your hotel</h1>
          <p style={{ color: '#6b6b88', fontSize: 15 }}>Complete these steps to get your AI hotel assistant live</p>
        </div>

        {/* Step Indicators */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 40, overflowX: 'auto', padding: '4px 0' }}>
          {STEPS.map((s) => (
            <button
              key={s.id}
              onClick={() => step > s.id && setStep(s.id)}
              style={{
                flex: 1, minWidth: 80, padding: '10px 8px',
                borderRadius: 12, border: 'none', cursor: step > s.id ? 'pointer' : 'default',
                background: step === s.id ? 'linear-gradient(135deg, #f97316, #ea580c)' : step > s.id ? '#ffedd5' : '#fff',
                boxShadow: step === s.id ? '0 4px 16px rgba(249,115,22,0.2)' : '0 1px 4px rgba(0,0,0,0.06)',
                transition: 'all 0.2s',
              }}
            >
              <div style={{ fontSize: 20, marginBottom: 4 }}>{step > s.id ? '✓' : s.icon}</div>
              <div style={{ fontSize: 11, fontWeight: 700, color: step === s.id ? '#fff' : step > s.id ? '#ea580c' : '#9898b0', whiteSpace: 'nowrap' }}>{s.title}</div>
            </button>
          ))}
        </div>

        {/* Main Form Card */}
        <div style={{ background: '#fff', borderRadius: 20, boxShadow: '0 4px 24px rgba(0,0,0,0.08)', padding: 40, marginBottom: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 32 }}>
            <div style={{ width: 48, height: 48, borderRadius: 14, background: 'linear-gradient(135deg, #f97316, #ea580c)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24 }}>
              {STEPS[step - 1].icon}
            </div>
            <div>
              <h2 style={{ fontSize: 20, fontWeight: 800, color: '#1a1a2e', marginBottom: 2 }}>{STEPS[step - 1].title}</h2>
              <p style={{ fontSize: 13, color: '#6b6b88' }}>{STEPS[step - 1].desc}</p>
            </div>
          </div>

          {/* ── Step 1: Hotel Info ──────────────────────────────────────── */}
          {step === 1 && (
            <div style={{ display: 'grid', gap: 20 }}>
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

              <div style={{ borderTop: '1px solid #f0f0f8', paddingTop: 24, marginTop: 4 }}>
                <h3 style={{ fontSize: 15, fontWeight: 700, color: '#1a1a2e', marginBottom: 16 }}>Your Admin Account</h3>
                <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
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
            <div style={{ display: 'grid', gap: 16 }}>
              <p style={{ fontSize: 14, color: '#6b6b88', marginBottom: 8 }}>
                Define your room categories. You can add individual rooms later from the dashboard.
              </p>
              {data.room_types.map((rt, i) => (
                <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr auto auto auto', gap: 12, alignItems: 'end', background: '#f8f8fc', borderRadius: 12, padding: 16, border: '1px solid #e5e5f0' }}>
                  <Field label={`Room Type ${i + 1}`} error={errors[`room_type_${i}_name`]}>
                    <input type="text" value={rt.name} onChange={e => updateRoomType(i, 'name', e.target.value)} placeholder="e.g. Deluxe Room" />
                  </Field>
                  <Field label="Capacity" hint="Persons">
                    <input type="number" value={rt.capacity} min={1} max={20} onChange={e => updateRoomType(i, 'capacity', parseInt(e.target.value))} style={{ width: 80 }} />
                  </Field>
                  <Field label="Base Price/Night" hint="₹" error={errors[`room_type_${i}_price`]}>
                    <input type="number" value={rt.base_price} min={1} onChange={e => updateRoomType(i, 'base_price', parseFloat(e.target.value))} style={{ width: 120 }} placeholder="2500" />
                  </Field>
                  {data.room_types.length > 1 && (
                    <button onClick={() => removeRoomType(i)} style={{ background: '#fee2e2', border: 'none', borderRadius: 8, width: 36, height: 36, cursor: 'pointer', color: '#ef4444', fontSize: 18, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>×</button>
                  )}
                </div>
              ))}
              <button onClick={addRoomType} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 20px', borderRadius: 10, border: '2px dashed #ffedd5', background: '#fff8f6', color: '#ea580c', fontWeight: 600, fontSize: 14, cursor: 'pointer', width: 'fit-content' }}>
                + Add Room Type
              </button>
            </div>
          )}

          {/* ── Step 3: Branding & AI ───────────────────────────────────── */}
          {step === 3 && (
            <div style={{ display: 'grid', gap: 20 }}>
              <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
                <Field label="AI Assistant Name" hint="Guests will see this name in chat">
                  <input type="text" value={data.ai_persona_name} onChange={e => update('ai_persona_name', e.target.value)} placeholder="e.g. Nexus Concierge, Aria, Nova" />
                </Field>
                <Field label="Brand Color" hint="Used in the chat widget">
                  <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                    <input type="color" value={data.primary_color} onChange={e => update('primary_color', e.target.value)} style={{ width: 48, height: 40, borderRadius: 8, border: '1px solid #e5e5f0', cursor: 'pointer' }} />
                    <input type="text" value={data.primary_color} onChange={e => update('primary_color', e.target.value)} placeholder="#f97316" style={{ flex: 1 }} />
                  </div>
                </Field>
              </div>
              <Field label="AI Welcome Message" hint="First message guests see when they start a chat">
                <textarea
                  value={data.welcome_message}
                  onChange={e => update('welcome_message', e.target.value)}
                  rows={4}
                  placeholder="Hello! Welcome to our hotel. How can I assist you today?"
                  style={{ resize: 'vertical' }}
                />
              </Field>
              <div style={{ background: '#fff8f6', borderRadius: 12, padding: 20, border: '1px solid #ffedd5' }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#ea580c', marginBottom: 12, textTransform: 'uppercase', letterSpacing: 1 }}>Preview</div>
                <div style={{ background: data.primary_color, color: '#fff', borderRadius: 12, padding: '12px 16px', fontWeight: 700, fontSize: 15, marginBottom: 8 }}>
                  {data.ai_persona_name || 'AI Assistant'} — {data.hotel_name || 'Your Hotel'}
                </div>
                <div style={{ background: '#1a1a2e', color: '#fff', borderRadius: 12, borderTopLeftRadius: 2, padding: '10px 14px', fontSize: 14, width: 'fit-content', maxWidth: '80%' }}>
                  {data.welcome_message || 'Hello! Welcome to our hotel. How can I assist you today?'}
                </div>
              </div>
            </div>
          )}

          {/* ── Step 4: WhatsApp ────────────────────────────────────────── */}
          {step === 4 && (
            <div style={{ display: 'grid', gap: 20 }}>
              <div style={{ background: '#f0fff4', border: '1px solid #86efac', borderRadius: 12, padding: 16 }}>
                <div style={{ fontWeight: 700, color: '#15803d', marginBottom: 8 }}>📋 Before you start</div>
                <ol style={{ fontSize: 14, color: '#166534', paddingLeft: 20, lineHeight: 2 }}>
                  <li>Create a WhatsApp Business account at <a href="https://business.facebook.com" target="_blank" rel="noreferrer" style={{ color: '#166534' }}>business.facebook.com</a></li>
                  <li>Set up a WhatsApp Business App in Meta Developer Console</li>
                  <li>Add a phone number and get your <strong>Phone Number ID</strong></li>
                  <li>Copy your <strong>WhatsApp Business Account (WABA) ID</strong></li>
                  <li>Set a <strong>Verify Token</strong> (any secure random string)</li>
                </ol>
              </div>
              <div style={{ display: 'grid', gap: 16 }}>
                <Field label="Phone Number ID" hint="From Meta Developer Console → WhatsApp → API Setup">
                  <input type="text" value={data.whatsapp_phone_number_id} onChange={e => update('whatsapp_phone_number_id', e.target.value)} placeholder="e.g. 123456789012345" />
                </Field>
                <Field label="WhatsApp Business Account ID (WABA ID)">
                  <input type="text" value={data.whatsapp_waba_id} onChange={e => update('whatsapp_waba_id', e.target.value)} placeholder="e.g. 987654321098765" />
                </Field>
                <Field label="Webhook Verify Token" hint="A random secret you define — must match Meta webhook configuration">
                  <input type="text" value={data.whatsapp_verify_token} onChange={e => update('whatsapp_verify_token', e.target.value)} placeholder="e.g. my-secure-token-123" />
                </Field>
                <div style={{ background: '#fefce8', border: '1px solid #fde047', borderRadius: 10, padding: 14, fontSize: 13, color: '#854d0e' }}>
                  ⚠️ <strong>Skip this step for now</strong> if you don&apos;t have WhatsApp credentials yet. You can complete WhatsApp setup later from the Settings page.
                </div>
              </div>
            </div>
          )}

          {/* ── Step 5: Knowledge Base ──────────────────────────────────── */}
          {step === 5 && (
            <div style={{ display: 'grid', gap: 20 }}>
              <p style={{ fontSize: 14, color: '#6b6b88' }}>
                Upload documents that the AI will use to answer guest questions — room service menus, hotel policies, FAQs, local guides, SOPs, etc.
              </p>
              <div
                style={{ border: '2px dashed #c7d2fe', borderRadius: 16, padding: 40, textAlign: 'center', background: '#f8f8ff', cursor: 'pointer' }}
                onDragOver={e => e.preventDefault()}
                onDrop={e => {
                  e.preventDefault();
                  const allowed = ['application/pdf', 'text/plain', 'text/markdown'];
                  const files = Array.from(e.dataTransfer.files).filter(f => allowed.includes(f.type) || f.name.endsWith('.md') || f.name.endsWith('.txt') || f.name.endsWith('.pdf'));
                  update('knowledge_files', [...data.knowledge_files, ...files]);
                }}
                onClick={() => document.getElementById('kb-file-input')?.click()}
              >
                <div style={{ fontSize: 48, marginBottom: 16 }}>📄</div>
                <div style={{ fontWeight: 700, color: '#1a1a2e', marginBottom: 8 }}>Drag & drop PDF, TXT, or Markdown files here</div>
                <div style={{ fontSize: 13, color: '#6b6b88', marginBottom: 16 }}>Or click to browse from your computer</div>
                <div style={{ display: 'inline-block', background: '#ea580c', color: '#fff', padding: '10px 20px', borderRadius: 8, fontSize: 14, fontWeight: 600 }}>Browse Files</div>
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
                    <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', background: '#f0f0ff', borderRadius: 10, border: '1px solid #c7d2fe' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: '#1a1a2e' }}>
                        <span>📄</span>
                        <span style={{ fontWeight: 600 }}>{f.name}</span>
                        <span style={{ color: '#6b6b88', fontSize: 12 }}>({(f.size / 1024).toFixed(1)} KB)</span>
                      </div>
                      <button onClick={() => update('knowledge_files', data.knowledge_files.filter((_, j) => j !== i))} style={{ background: 'none', border: 'none', color: '#ef4444', fontSize: 18, cursor: 'pointer' }}>×</button>
                    </div>
                  ))}
                </div>
              )}

              <div style={{ fontSize: 13, color: '#9898b0' }}>
                💡 You can also upload documents later from <strong>Dashboard → Settings → Knowledge Base</strong>. We recommend uploading your room service menu first.
              </div>
            </div>
          )}

          {/* ── Step 6: Staff Accounts ──────────────────────────────────── */}
          {step === 6 && (
            <div style={{ display: 'grid', gap: 16 }}>
              <p style={{ fontSize: 14, color: '#6b6b88' }}>
                Invite your team members. They&apos;ll receive an email with login instructions. Your admin account is already created.
              </p>
              {data.staff.length === 0 && (
                <div style={{ background: '#f8f8fc', border: '1px solid #e5e5f0', borderRadius: 12, padding: 24, textAlign: 'center' }}>
                  <div style={{ fontSize: 32, marginBottom: 8 }}>👤</div>
                  <div style={{ fontWeight: 600, color: '#6b6b88', marginBottom: 12 }}>No staff added yet</div>
                  <p style={{ fontSize: 13, color: '#9898b0' }}>You can skip this step and add team members later from Settings.</p>
                </div>
              )}
              {data.staff.map((st, i) => (
                <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto auto', gap: 12, alignItems: 'end', background: '#f8f8fc', borderRadius: 12, padding: 16, border: '1px solid #e5e5f0' }}>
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
                  <button onClick={() => removeStaff(i)} style={{ background: '#fee2e2', border: 'none', borderRadius: 8, width: 36, height: 36, cursor: 'pointer', color: '#ef4444', fontSize: 18, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>×</button>
                </div>
              ))}
              <button onClick={addStaff} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 20px', borderRadius: 10, border: '2px dashed #ffedd5', background: '#fff8f6', color: '#ea580c', fontWeight: 600, fontSize: 14, cursor: 'pointer', width: 'fit-content' }}>
                + Add Team Member
              </button>
            </div>
          )}

          {/* ── Step 7: Review & Launch ─────────────────────────────────── */}
          {step === 7 && (
            <div style={{ display: 'grid', gap: 20 }}>
              {submitError && (
                <div style={{ background: '#fee2e2', border: '1px solid #fca5a5', borderRadius: 10, padding: 14, color: '#dc2626', fontSize: 14 }}>
                  ⚠️ {submitError}
                </div>
              )}
              <div style={{ background: 'linear-gradient(135deg, rgba(99,102,241,0.08), rgba(139,92,246,0.08))', border: '1px solid rgba(99,102,241,0.2)', borderRadius: 16, padding: 24 }}>
                <h3 style={{ fontSize: 16, fontWeight: 800, color: '#1a1a2e', marginBottom: 16 }}>🏨 {data.hotel_name || 'Your Hotel'}</h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16, fontSize: 13 }}>
                  {[
                    { label: 'Admin', value: `${data.admin_name} (${data.admin_email})` },
                    { label: 'Hotel Address', value: data.hotel_address || '—' },
                    { label: 'Room Types', value: `${data.room_types.length} type(s)` },
                    { label: 'AI Persona', value: data.ai_persona_name },
                    { label: 'WhatsApp', value: data.whatsapp_phone_number_id ? '✅ Connected' : '⏭️ Skipped' },
                    { label: 'Knowledge Files', value: `${data.knowledge_files.length} file(s)` },
                    { label: 'Staff Invited', value: `${data.staff.length} member(s)` },
                  ].map((row, i) => (
                    <div key={i}>
                      <div style={{ color: '#6b6b88', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: 10, marginBottom: 4 }}>{row.label}</div>
                      <div style={{ color: '#1a1a2e', fontWeight: 600 }}>{row.value}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ display: 'grid', gap: 12 }}>
                {[
                  { label: 'Hotel information saved', done: !!data.hotel_name },
                  { label: 'Room types configured', done: data.room_types.length > 0 },
                  { label: 'AI persona set', done: !!data.ai_persona_name },
                  { label: 'WhatsApp connected', done: !!data.whatsapp_phone_number_id, optional: true },
                  { label: 'Knowledge base uploaded', done: data.knowledge_files.length > 0, optional: true },
                  { label: 'Admin account ready', done: !!data.admin_email },
                ].map((item, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14 }}>
                    <span style={{ color: item.done ? '#22c55e' : item.optional ? '#f59e0b' : '#d1d5db', fontSize: 18 }}>
                      {item.done ? '✓' : item.optional ? '○' : '○'}
                    </span>
                    <span style={{ color: item.done ? '#1a1a2e' : '#9898b0' }}>{item.label}</span>
                    {item.optional && !item.done && <span style={{ fontSize: 11, color: '#f59e0b', background: '#fef3c7', padding: '2px 8px', borderRadius: 100, fontWeight: 600 }}>Optional</span>}
                  </div>
                ))}
              </div>

              <div style={{ background: '#f0fff4', border: '1px solid #86efac', borderRadius: 12, padding: 16, fontSize: 14, color: '#15803d' }}>
                🎉 By clicking <strong>Launch Hotel</strong>, your JJ Nexus dashboard will be activated and you can sign in immediately.
              </div>
            </div>
          )}
        </div>

        {/* Navigation Buttons */}
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
          {step > 1 ? (
            <button onClick={handleBack} style={{ padding: '13px 28px', borderRadius: 10, border: '1px solid #e5e5f0', background: '#fff', color: '#4a4a6a', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
              ← Back
            </button>
          ) : <div />}

          {step < 7 ? (
            <button onClick={handleNext} style={{ padding: '13px 36px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #f97316, #ea580c)', color: '#fff', fontSize: 14, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, boxShadow: '0 4px 16px rgba(249,115,22,0.2)' }}>
              Continue →
            </button>
          ) : (
            <button onClick={handleSubmit} disabled={loading} style={{ padding: '13px 36px', borderRadius: 10, border: 'none', background: loading ? '#a5b4fc' : 'linear-gradient(135deg, #6366f1, #8b5cf6)', color: '#fff', fontSize: 14, fontWeight: 700, cursor: loading ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', gap: 8, boxShadow: '0 4px 16px rgba(99,102,241,0.3)' }}>
              {loading ? (
                <>
                  <svg style={{ animation: 'spin 1s linear infinite' }} width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                  Launching...
                </>
              ) : '🚀 Launch Hotel'}
            </button>
          )}
        </div>
      </div>

      <style>{`
        input, textarea, select {
          width: 100%;
          padding: 10px 14px;
          border: 1px solid #e5e5f0;
          border-radius: 8px;
          font-size: 14px;
          color: #1a1a2e;
          background: #fff;
          outline: none;
          box-sizing: border-box;
          font-family: inherit;
          transition: border-color 0.2s;
        }
        input:focus, textarea:focus, select:focus {
          border-color: #f97316;
          box-shadow: 0 0 0 3px rgba(249,115,22,0.1);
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
      <label style={{ fontSize: 12, fontWeight: 700, color: '#4a4a6a', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{label}</label>
      {children}
      {hint && <span style={{ fontSize: 11, color: '#9898b0' }}>{hint}</span>}
      {error && <span style={{ fontSize: 12, color: '#ef4444', fontWeight: 600 }}>{error}</span>}
    </div>
  );
}
