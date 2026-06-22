'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';

export default function LandingPage() {
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <div style={{ fontFamily: "'Inter', -apple-system, sans-serif", background: '#08080f', color: '#e4e4ef', minHeight: '100vh', overflowX: 'hidden' }}>

      {/* ── NAV ── */}
      <nav style={{
        position: 'fixed', top: 0, left: 0, right: 0, zIndex: 100,
        padding: '0 32px', height: '64px',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        background: scrolled ? 'rgba(8,8,15,0.92)' : 'transparent',
        backdropFilter: scrolled ? 'blur(20px)' : 'none',
        borderBottom: scrolled ? '1px solid rgba(255,255,255,0.06)' : 'none',
        transition: 'all 0.3s ease',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{
            width: 32, height: 32, borderRadius: 8,
            background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
            display: 'flex', alignItems: 'center', justifyContent: 'center'
          }}>
            <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="#fff" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" /></svg>
          </div>
          <span style={{ fontWeight: 800, fontSize: 20, letterSpacing: '-0.5px' }}>Radha AI</span>
        </div>

        {/* Desktop Nav */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 32, fontSize: 14, color: '#9898b0' }} className="desktop-nav">
          <a href="#features" style={{ color: '#9898b0', textDecoration: 'none', transition: 'color 0.2s' }} onMouseEnter={e => e.currentTarget.style.color='#fff'} onMouseLeave={e => e.currentTarget.style.color='#9898b0'}>Features</a>
          <a href="#how-it-works" style={{ color: '#9898b0', textDecoration: 'none', transition: 'color 0.2s' }} onMouseEnter={e => e.currentTarget.style.color='#fff'} onMouseLeave={e => e.currentTarget.style.color='#9898b0'}>How It Works</a>
          <a href="#pricing" style={{ color: '#9898b0', textDecoration: 'none', transition: 'color 0.2s' }} onMouseEnter={e => e.currentTarget.style.color='#fff'} onMouseLeave={e => e.currentTarget.style.color='#9898b0'}>Pricing</a>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Link href="/login" style={{
            padding: '8px 20px', borderRadius: 8,
            border: '1px solid rgba(255,255,255,0.12)',
            color: '#c4c4df', textDecoration: 'none', fontSize: 14, fontWeight: 500,
            transition: 'all 0.2s',
          }}
            onMouseEnter={(e: any) => { e.target.style.borderColor = 'rgba(255,255,255,0.3)'; e.target.style.color = '#fff'; }}
            onMouseLeave={(e: any) => { e.target.style.borderColor = 'rgba(255,255,255,0.12)'; e.target.style.color = '#c4c4df'; }}
          >Sign In</Link>
          <Link href="/onboarding" style={{
            padding: '8px 20px', borderRadius: 8,
            background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
            color: '#fff', textDecoration: 'none', fontSize: 14, fontWeight: 600,
            transition: 'opacity 0.2s',
          }}
            onMouseEnter={(e: any) => e.target.style.opacity = '0.88'}
            onMouseLeave={(e: any) => e.target.style.opacity = '1'}
          >Start Free Trial</Link>
        </div>
      </nav>

      {/* ── HERO ── */}
      <section style={{ paddingTop: 160, paddingBottom: 100, textAlign: 'center', position: 'relative', overflow: 'hidden' }}>
        {/* Glow blobs */}
        <div style={{ position: 'absolute', top: '10%', left: '20%', width: 600, height: 600, borderRadius: '50%', background: 'radial-gradient(circle, rgba(99,102,241,0.15) 0%, transparent 70%)', pointerEvents: 'none' }} />
        <div style={{ position: 'absolute', top: '20%', right: '15%', width: 400, height: 400, borderRadius: '50%', background: 'radial-gradient(circle, rgba(139,92,246,0.12) 0%, transparent 70%)', pointerEvents: 'none' }} />


        <h1 style={{ fontSize: 'clamp(40px, 6vw, 72px)', fontWeight: 900, lineHeight: 1.1, letterSpacing: '-2px', maxWidth: 900, margin: '0 auto 24px', padding: '0 24px' }}>
          Turn WhatsApp Into Your{' '}
          <span style={{ background: 'linear-gradient(135deg, #6366f1, #a78bfa, #ec4899)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
            24/7 Hotel Concierge
          </span>
        </h1>

        <p style={{ fontSize: 'clamp(16px, 2.5vw, 20px)', color: '#8a8aa8', maxWidth: 640, margin: '0 auto 48px', lineHeight: 1.7, padding: '0 24px' }}>
          Radha AI answers guest questions, manages bookings, and hands off to your staff — automatically. Zero missed inquiries, maximum occupancy.
        </p>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, justifyContent: 'center', padding: '0 24px' }}>
          <Link href="/onboarding" style={{
            display: 'inline-flex', alignItems: 'center', gap: 8,
            padding: '16px 36px', borderRadius: 12, fontSize: 16, fontWeight: 700,
            background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
            color: '#fff', textDecoration: 'none',
            boxShadow: '0 8px 32px rgba(99,102,241,0.4)',
            transition: 'transform 0.2s, box-shadow 0.2s',
          }}
            onMouseEnter={(e: any) => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = '0 12px 40px rgba(99,102,241,0.5)'; }}
            onMouseLeave={(e: any) => { e.currentTarget.style.transform = 'translateY(0)'; e.currentTarget.style.boxShadow = '0 8px 32px rgba(99,102,241,0.4)'; }}
          >
            Start Free Trial
            <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" /></svg>
          </Link>
          <a href="#how-it-works" style={{
            display: 'inline-flex', alignItems: 'center', gap: 8,
            padding: '16px 36px', borderRadius: 12, fontSize: 16, fontWeight: 600,
            border: '1px solid rgba(255,255,255,0.12)',
            color: '#c4c4df', textDecoration: 'none',
            transition: 'all 0.2s',
          }}
            onMouseEnter={(e: any) => { e.currentTarget.style.borderColor = 'rgba(255,255,255,0.3)'; e.currentTarget.style.color = '#fff'; }}
            onMouseLeave={(e: any) => { e.currentTarget.style.borderColor = 'rgba(255,255,255,0.12)'; e.currentTarget.style.color = '#c4c4df'; }}
          >
            See How It Works
          </a>
        </div>

        {/* Stats Row */}
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 48, marginTop: 72, padding: '0 24px' }}>
          {[
            { number: '80%', label: 'Queries resolved by AI' },
            { number: '< 2s', label: 'Average response time' },
            { number: '24/7', label: 'Always-on availability' },
            { number: '3 min', label: 'Setup time per hotel' },
          ].map((stat, i) => (
            <div key={i} style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 36, fontWeight: 900, background: 'linear-gradient(135deg, #6366f1, #a78bfa)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>{stat.number}</div>
              <div style={{ fontSize: 13, color: '#6b6b88', marginTop: 4 }}>{stat.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* ── DASHBOARD PREVIEW ── */}
      <section style={{ padding: '0 24px 80px', maxWidth: 1100, margin: '0 auto' }}>
        <div style={{
          borderRadius: 24, border: '1px solid rgba(255,255,255,0.08)',
          background: 'linear-gradient(180deg, rgba(99,102,241,0.06) 0%, rgba(8,8,15,0) 100%)',
          padding: 32,
          boxShadow: '0 40px 80px rgba(0,0,0,0.6), inset 0 1px 0 rgba(255,255,255,0.06)',
        }}>
          {/* Mock dashboard preview */}
          <div style={{ background: '#0d0d1a', borderRadius: 16, overflow: 'hidden', border: '1px solid rgba(255,255,255,0.06)' }}>
            {/* Top bar */}
            <div style={{ padding: '12px 20px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#ff5f57' }} />
              <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#febc2e' }} />
              <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#28c840' }} />
              <div style={{ flex: 1, display: 'flex', justifyContent: 'center' }}>
                <div style={{ background: 'rgba(255,255,255,0.06)', borderRadius: 6, padding: '4px 16px', fontSize: 11, color: '#6b6b88' }}>dashboard.radhaai.com</div>
              </div>
            </div>
            {/* Dashboard content preview */}
            <div style={{ display: 'grid', gridTemplateColumns: '200px 1fr', minHeight: 360 }}>
              {/* Sidebar */}
              <div style={{ borderRight: '1px solid rgba(255,255,255,0.06)', padding: '20px 12px' }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#6366f1', marginBottom: 16, padding: '0 8px' }}>Radha AI</div>
                {['Overview', 'Live Chats', 'Reservations', 'Guest CRM', 'Analytics', 'Settings'].map((item, i) => (
                  <div key={item} style={{
                    padding: '8px 10px', borderRadius: 8, marginBottom: 4, fontSize: 12,
                    background: i === 0 ? 'rgba(99,102,241,0.15)' : 'transparent',
                    color: i === 0 ? '#818cf8' : '#5a5a78',
                  }}>{item}</div>
                ))}
              </div>
              {/* Main content */}
              <div style={{ padding: 20 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 20 }}>
                  {[
                    { label: 'Occupancy', value: '82%', color: '#818cf8' },
                    { label: 'Revenue (30d)', value: '₹2,45,600', color: '#34d399' },
                    { label: 'Active Chats', value: '7', color: '#fb923c' },
                    { label: 'Bookings', value: '24', color: '#60a5fa' },
                  ].map((card, i) => (
                    <div key={i} style={{ background: 'rgba(255,255,255,0.04)', borderRadius: 10, padding: '12px 14px', border: '1px solid rgba(255,255,255,0.06)' }}>
                      <div style={{ fontSize: 10, color: '#5a5a78', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{card.label}</div>
                      <div style={{ fontSize: 18, fontWeight: 700, color: card.color, marginTop: 6 }}>{card.value}</div>
                    </div>
                  ))}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div style={{ background: 'rgba(255,255,255,0.04)', borderRadius: 10, padding: 16, border: '1px solid rgba(255,255,255,0.06)' }}>
                    <div style={{ fontSize: 10, color: '#5a5a78', marginBottom: 12 }}>RECENT CONVERSATIONS</div>
                    {['Rahul Sharma — "Room availability?"', 'Priya Mehta — "Late checkout possible?"', 'John D. — "Pool timings?"'].map((msg, i) => (
                      <div key={i} style={{ padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.04)', fontSize: 11, color: '#8a8aaa' }}>{msg}</div>
                    ))}
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.04)', borderRadius: 10, padding: 16, border: '1px solid rgba(255,255,255,0.06)' }}>
                    <div style={{ fontSize: 10, color: '#5a5a78', marginBottom: 12 }}>TODAY&apos;S CHECK-INS</div>
                    {['101 — Ananya Gupta', '205 — Mr. & Mrs. Patel', '312 — Conference Group'].map((b, i) => (
                      <div key={i} style={{ padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.04)', fontSize: 11, color: '#8a8aaa' }}>{b}</div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── FEATURES ── */}
      <section id="features" style={{ padding: '80px 24px', maxWidth: 1100, margin: '0 auto' }}>
        <div style={{ textAlign: 'center', marginBottom: 64 }}>
          <div style={{ fontSize: 13, color: '#6366f1', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 2, marginBottom: 16 }}>Features</div>
          <h2 style={{ fontSize: 'clamp(28px, 4vw, 48px)', fontWeight: 900, letterSpacing: '-1px', lineHeight: 1.2 }}>
            Everything your hotel needs,<br />nothing it doesn&apos;t
          </h2>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 24 }}>
          {[
            {
              icon: '💬', title: 'AI WhatsApp Concierge',
              desc: 'Guests get instant, accurate answers in their language. Room availability, amenities, policies — all handled automatically.',
              accent: '#6366f1',
            },
            {
              icon: '📅', title: 'Smart Booking Calendar',
              desc: 'Gantt-style room timeline with drag-create bookings, maintenance blocks, and real-time availability checks.',
              accent: '#8b5cf6',
            },
            {
              icon: '👥', title: 'Guest CRM',
              desc: 'Full guest history with stay timelines, conversation logs, and quick booking creation from any guest profile.',
              accent: '#ec4899',
            },
            {
              icon: '🤝', title: 'Human Takeover',
              desc: 'Staff can claim any conversation in one click. AI hands off gracefully with full context preserved.',
              accent: '#f59e0b',
            },
            {
              icon: '📊', title: 'Revenue Analytics',
              desc: 'ADR, RevPAR, occupancy heatmaps, AI deflection rates, and booking source breakdowns — all in one view.',
              accent: '#10b981',
            },
            {
              icon: '🔒', title: 'Enterprise Security',
              desc: 'MFA, session management, CSRF protection, multi-tenant data isolation, and end-to-end audit logs.',
              accent: '#3b82f6',
            },
          ].map((feature, i) => (
            <div key={i} style={{
              padding: '28px 28px 32px',
              borderRadius: 20,
              border: '1px solid rgba(255,255,255,0.07)',
              background: 'rgba(255,255,255,0.03)',
              transition: 'all 0.3s ease',
              cursor: 'default',
            }}
              onMouseEnter={(e: any) => {
                e.currentTarget.style.border = `1px solid ${feature.accent}40`;
                e.currentTarget.style.background = `${feature.accent}08`;
                e.currentTarget.style.transform = 'translateY(-4px)';
              }}
              onMouseLeave={(e: any) => {
                e.currentTarget.style.border = '1px solid rgba(255,255,255,0.07)';
                e.currentTarget.style.background = 'rgba(255,255,255,0.03)';
                e.currentTarget.style.transform = 'translateY(0)';
              }}
            >
              <div style={{ fontSize: 36, marginBottom: 16 }}>{feature.icon}</div>
              <h3 style={{ fontSize: 18, fontWeight: 700, marginBottom: 10, color: '#e4e4ef' }}>{feature.title}</h3>
              <p style={{ fontSize: 14, color: '#7a7a98', lineHeight: 1.7 }}>{feature.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── HOW IT WORKS ── */}
      <section id="how-it-works" style={{ padding: '80px 24px', background: 'rgba(99,102,241,0.04)', borderTop: '1px solid rgba(255,255,255,0.05)', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
        <div style={{ maxWidth: 800, margin: '0 auto', textAlign: 'center' }}>
          <div style={{ fontSize: 13, color: '#6366f1', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 2, marginBottom: 16 }}>How It Works</div>
          <h2 style={{ fontSize: 'clamp(28px, 4vw, 48px)', fontWeight: 900, letterSpacing: '-1px', marginBottom: 64, lineHeight: 1.2 }}>
            Live in 3 minutes, not 3 months
          </h2>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 40, textAlign: 'left' }}>
            {[
              { step: '01', title: 'Connect WhatsApp', desc: 'Link your WhatsApp Business number via the Meta Cloud API. No coding required.' },
              { step: '02', title: 'Upload Your Knowledge', desc: 'Upload your hotel menus, policies, and SOPs as PDFs. AI learns everything instantly.' },
              { step: '03', title: 'Go Live', desc: 'Your AI concierge starts responding to guests immediately. Your staff handles escalations.' },
            ].map((step, i) => (
              <div key={i} style={{ position: 'relative' }}>
                <div style={{ fontSize: 56, fontWeight: 900, color: 'rgba(99,102,241,0.12)', fontFamily: 'monospace', lineHeight: 1 }}>{step.step}</div>
                <h3 style={{ fontSize: 18, fontWeight: 700, margin: '12px 0 8px', color: '#e4e4ef' }}>{step.title}</h3>
                <p style={{ fontSize: 14, color: '#7a7a98', lineHeight: 1.7 }}>{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── TRUST / TESTIMONIALS ── */}
      <section style={{ padding: '80px 24px', maxWidth: 1100, margin: '0 auto' }}>
        <div style={{ textAlign: 'center', marginBottom: 48 }}>
          <h2 style={{ fontSize: 'clamp(24px, 3.5vw, 40px)', fontWeight: 900, letterSpacing: '-1px' }}>
            Trusted by forward-thinking hotels
          </h2>
          <p style={{ color: '#7a7a98', marginTop: 12, fontSize: 15 }}>Join hotels reducing staff workload while improving guest experience</p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 24 }}>
          {[
            { quote: 'Radha AI handles 80% of our WhatsApp inquiries automatically. Our front desk now focuses on in-person guests.', name: 'Vikram Sharma', role: 'GM, The Heritage Palace Hotel', stars: 5 },
            { quote: 'Setup took 15 minutes. Within the first week, we saw a 30% reduction in missed bookings.', name: 'Priya Mehta', role: 'Owner, Seaside Resort Goa', stars: 5 },
            { quote: 'The booking calendar is brilliant. I can see all room occupancy at a glance and create bookings directly.', name: 'Rahul Kapoor', role: 'Front Desk Manager', stars: 5 },
          ].map((testimonial, i) => (
            <div key={i} style={{ padding: '28px 28px 32px', borderRadius: 20, border: '1px solid rgba(255,255,255,0.07)', background: 'rgba(255,255,255,0.03)' }}>
              <div style={{ display: 'flex', gap: 4, marginBottom: 20 }}>
                {[...Array(testimonial.stars)].map((_, j) => (
                  <span key={j} style={{ color: '#f59e0b', fontSize: 16 }}>★</span>
                ))}
              </div>
              <p style={{ fontSize: 14, color: '#c4c4df', lineHeight: 1.7, marginBottom: 24, fontStyle: 'italic' }}>"{testimonial.quote}"</p>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14, color: '#e4e4ef' }}>{testimonial.name}</div>
                <div style={{ fontSize: 12, color: '#6b6b88', marginTop: 2 }}>{testimonial.role}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── PRICING ── */}
      <section id="pricing" style={{ padding: '80px 24px', background: 'rgba(99,102,241,0.04)', borderTop: '1px solid rgba(255,255,255,0.05)', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
        <div style={{ maxWidth: 1000, margin: '0 auto', textAlign: 'center' }}>
          <div style={{ fontSize: 13, color: '#6366f1', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 2, marginBottom: 16 }}>Pricing</div>
          <h2 style={{ fontSize: 'clamp(28px, 4vw, 48px)', fontWeight: 900, letterSpacing: '-1px', marginBottom: 16 }}>Simple, transparent pricing</h2>
          <p style={{ color: '#7a7a98', marginBottom: 56, fontSize: 15 }}>No setup fees. No long-term contracts. Cancel anytime.</p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 24 }}>
            {[
              { name: 'Starter', price: '₹4,999', period: '/month', desc: 'Perfect for small hotels and guesthouses', features: ['Up to 500 AI conversations/mo', '2 staff accounts', 'WhatsApp integration', 'Booking calendar', 'Basic analytics', 'Email support'], cta: 'Get Started', popular: false },
              { name: 'Professional', price: '₹12,999', period: '/month', desc: 'For growing hotels with higher volume', features: ['Unlimited AI conversations', '10 staff accounts', 'WhatsApp + webchat', 'Advanced booking calendar', 'Full analytics & reports', 'Knowledge base (50MB)', 'Priority support', 'Custom AI persona'], cta: 'Start Free Trial', popular: true },
              { name: 'Enterprise', price: 'Custom', period: '', desc: 'For hotel chains and large properties', features: ['Everything in Pro', 'Unlimited staff accounts', 'Multi-property support', 'Custom integrations', 'Dedicated account manager', 'SLA guarantee', 'On-site training'], cta: 'Contact Sales', popular: false },
            ].map((plan, i) => (
              <div key={i} style={{
                padding: '32px 28px',
                borderRadius: 24,
                border: plan.popular ? '2px solid #6366f1' : '1px solid rgba(255,255,255,0.07)',
                background: plan.popular ? 'rgba(99,102,241,0.08)' : 'rgba(255,255,255,0.03)',
                position: 'relative',
              }}>
                {plan.popular && (
                  <div style={{ position: 'absolute', top: -14, left: '50%', transform: 'translateX(-50%)', background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', color: '#fff', padding: '4px 16px', borderRadius: 100, fontSize: 12, fontWeight: 700 }}>
                    Most Popular
                  </div>
                )}
                <div style={{ fontSize: 15, fontWeight: 700, color: '#e4e4ef', marginBottom: 8 }}>{plan.name}</div>
                <div style={{ marginBottom: 8 }}>
                  <span style={{ fontSize: 40, fontWeight: 900, color: plan.popular ? '#818cf8' : '#e4e4ef' }}>{plan.price}</span>
                  <span style={{ fontSize: 14, color: '#7a7a98' }}>{plan.period}</span>
                </div>
                <div style={{ fontSize: 13, color: '#7a7a98', marginBottom: 28 }}>{plan.desc}</div>
                <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 28px', textAlign: 'left' }}>
                  {plan.features.map((f, j) => (
                    <li key={j} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#c4c4df', marginBottom: 10 }}>
                      <span style={{ color: '#6366f1', fontWeight: 700, flexShrink: 0 }}>✓</span>
                      {f}
                    </li>
                  ))}
                </ul>
                <Link href="/onboarding" style={{
                  display: 'block', width: '100%', padding: '12px 0', borderRadius: 10, fontSize: 14, fontWeight: 700, textAlign: 'center', textDecoration: 'none',
                  background: plan.popular ? 'linear-gradient(135deg, #6366f1, #8b5cf6)' : 'transparent',
                  border: plan.popular ? 'none' : '1px solid rgba(255,255,255,0.15)',
                  color: '#fff',
                  transition: 'opacity 0.2s',
                  boxSizing: 'border-box',
                }}
                  onMouseEnter={(e: any) => e.currentTarget.style.opacity = '0.85'}
                  onMouseLeave={(e: any) => e.currentTarget.style.opacity = '1'}
                >{plan.cta}</Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── FAQ ── */}
      <section style={{ padding: '80px 24px', maxWidth: 720, margin: '0 auto' }}>
        <h2 style={{ textAlign: 'center', fontSize: 'clamp(24px, 3.5vw, 40px)', fontWeight: 900, letterSpacing: '-1px', marginBottom: 48 }}>Frequently Asked Questions</h2>
        {[
          { q: 'Do I need a developer to set up Radha AI?', a: 'No. Our onboarding wizard guides you through every step — WhatsApp connection, knowledge base upload, and staff setup — in under 15 minutes.' },
          { q: 'Which WhatsApp account do I need?', a: 'You need a WhatsApp Business account registered with Meta. We support the WhatsApp Cloud API (free tier available for small volumes).' },
          { q: 'Can the AI handle bookings directly?', a: 'Yes. Radha AI can check availability, create booking requests, and confirm reservations. All bookings appear in your dashboard calendar in real time.' },
          { q: 'What languages does the AI support?', a: 'Radha AI uses Google Gemini and OpenAI models that support 100+ languages. It responds in the same language the guest writes in.' },
          { q: 'Can my staff take over a conversation from the AI?', a: 'Absolutely. Any staff member can take over a conversation in one click. The AI steps aside immediately and your staff continues the chat directly.' },
        ].map((item, i) => (
          <FAQItem key={i} q={item.q} a={item.a} />
        ))}
      </section>

      {/* ── CTA ── */}
      <section style={{ padding: '80px 24px', textAlign: 'center', position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at center, rgba(99,102,241,0.15) 0%, transparent 70%)', pointerEvents: 'none' }} />
        <div style={{ position: 'relative' }}>
          <h2 style={{ fontSize: 'clamp(28px, 4vw, 52px)', fontWeight: 900, letterSpacing: '-1.5px', marginBottom: 20 }}>
            Ready to automate your hotel?
          </h2>
          <p style={{ color: '#7a7a98', fontSize: 17, marginBottom: 40, maxWidth: 500, margin: '0 auto 40px' }}>
            Start your free trial today. No credit card required.
          </p>
          <Link href="/onboarding" style={{
            display: 'inline-flex', alignItems: 'center', gap: 10,
            padding: '18px 48px', borderRadius: 14, fontSize: 17, fontWeight: 700,
            background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
            color: '#fff', textDecoration: 'none',
            boxShadow: '0 8px 32px rgba(99,102,241,0.5)',
            transition: 'transform 0.2s',
          }}
            onMouseEnter={(e: any) => e.currentTarget.style.transform = 'scale(1.03)'}
            onMouseLeave={(e: any) => e.currentTarget.style.transform = 'scale(1)'}
          >
            Get Started Free
            <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" /></svg>
          </Link>
        </div>
      </section>

      {/* ── FOOTER ── */}
      <footer style={{ borderTop: '1px solid rgba(255,255,255,0.06)', padding: '40px 24px', textAlign: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 16 }}>
          <div style={{ width: 24, height: 24, borderRadius: 6, background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="#fff" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" /></svg>
          </div>
          <span style={{ fontWeight: 800, fontSize: 16 }}>Radha AI</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 32, marginBottom: 24 }}>
          {[['Privacy Policy', '#'], ['Terms of Service', '#'], ['Contact', 'mailto:hello@radhaai.com'], ['Sign In', '/login']].map(([label, href]) => (
            <a key={label} href={href} style={{ fontSize: 13, color: '#5a5a78', textDecoration: 'none', transition: 'color 0.2s' }}
              onMouseEnter={(e: any) => e.target.style.color = '#9898b0'}
              onMouseLeave={(e: any) => e.target.style.color = '#5a5a78'}
            >{label}</a>
          ))}
        </div>
        <p style={{ fontSize: 12, color: '#3a3a58' }}>© 2026 Radha AI. All rights reserved.</p>
      </footer>
    </div>
  );
}

function FAQItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ borderBottom: '1px solid rgba(255,255,255,0.07)', padding: '20px 0' }}>
      <button
        onClick={() => setOpen(!open)}
        style={{ width: '100%', background: 'none', border: 'none', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', textAlign: 'left', gap: 16 }}
      >
        <span style={{ fontSize: 15, fontWeight: 600, color: '#e4e4ef' }}>{q}</span>
        <span style={{ color: '#6366f1', fontSize: 24, flexShrink: 0, transform: open ? 'rotate(45deg)' : 'rotate(0)', transition: 'transform 0.2s' }}>+</span>
      </button>
      {open && <p style={{ fontSize: 14, color: '#7a7a98', marginTop: 12, lineHeight: 1.7 }}>{a}</p>}
    </div>
  );
}
