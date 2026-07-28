import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Pricing — JJ Nexus | Luxury Hotel Technology Platform',
  description: 'Simple, transparent pricing for luxury hotel technology. Start free, scale as you grow.',
};

const PLANS = [
  {
    name: 'Starter',
    price: '₹4,999',
    period: '/month',
    desc: 'For small hotels and guesthouses',
    features: [
      '500 AI conversations / month',
      '2 staff accounts',
      'WhatsApp + webchat integration',
      'Booking calendar',
      'Basic analytics',
      'Knowledge base (10MB)',
      'Email support',
    ],
    cta: 'Start Free Trial',
    href: '/onboarding',
    popular: false,
    color: 'border-neutral-200',
  },
  {
    name: 'Professional',
    price: '₹12,999',
    period: '/month',
    desc: 'For growing hotels with higher volume',
    features: [
      'Unlimited AI conversations',
      '10 staff accounts',
      'WhatsApp + webchat',
      'Advanced booking calendar',
      'Full analytics & RevPAR reports',
      'Knowledge base (50MB)',
      'Custom AI persona & welcome message',
      'Priority support (< 4h response)',
      'Monthly review call',
    ],
    cta: 'Start Free Trial',
    href: '/onboarding',
    popular: true,
    color: 'border-indigo-500',
  },
  {
    name: 'Enterprise',
    price: 'Custom',
    period: '',
    desc: 'For hotel chains and large properties',
    features: [
      'Everything in Professional',
      'Unlimited staff accounts',
      'Multi-property management',
      'Custom integrations (PMS, OTA)',
      'Dedicated success manager',
      'SLA guarantee (99.9% uptime)',
      'On-site training',
      'White-label option',
    ],
    cta: 'Contact Sales',
    href: 'mailto:sales@jjnexus.com',
    popular: false,
    color: 'border-neutral-200',
  },
];

const FAQ = [
  { q: 'Is there a free trial?', a: 'Yes. All plans start with a 14-day free trial, no credit card required. You can upgrade or downgrade at any time.' },
  { q: 'What happens when I exceed my conversation limit?', a: 'On the Starter plan, additional conversations are billed at ₹8/conversation. We\'ll alert you before you hit the limit.' },
  { q: 'Can I change plans later?', a: 'Absolutely. You can upgrade or downgrade at any time from your billing settings. Changes take effect at the next billing cycle.' },
  { q: 'What payment methods do you accept?', a: 'We accept UPI, credit/debit cards, net banking, and NEFT/RTGS for enterprise clients.' },
  { q: 'Is setup included?', a: 'Yes. Our 7-step onboarding wizard takes under 15 minutes and covers everything — WhatsApp connection, AI setup, and staff accounts.' },
  { q: 'What is your refund policy?', a: 'We offer a 30-day money-back guarantee if you\'re not satisfied. No questions asked.' },
];

export default function PricingPage() {
  return (
    <div style={{ fontFamily: "'Inter', -apple-system, sans-serif", background: '#f8fafc', color: '#0f172a', minHeight: '100vh' }}>
      {/* Nav */}
      <nav style={{ padding: '0 32px', height: 64, display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #e2e8f0', background: '#ffffff' }}>
        <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none' }}>
          <div style={{ width: 32, height: 32, borderRadius: 8, background: 'linear-gradient(135deg, #f97316, #ea580c)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="#fff" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" /></svg>
          </div>
          <span style={{ fontWeight: 800, fontSize: 20, letterSpacing: '-0.5px', display: 'flex', alignItems: 'baseline', gap: 4 }}><span style={{ color: '#f97316' }}>JJ</span><span style={{ color: '#0f172a' }}>Nexus</span></span>
        </Link>
        <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
          <Link href="/" style={{ color: '#475569', textDecoration: 'none', fontSize: 14 }}>Home</Link>
          <Link href="/login" style={{ padding: '8px 20px', borderRadius: 8, border: '1px solid #cbd5e1', color: '#475569', textDecoration: 'none', fontSize: 14, fontWeight: 500 }}>Sign In</Link>
          <Link href="/onboarding" style={{ padding: '8px 20px', borderRadius: 8, background: 'linear-gradient(135deg, #f97316, #ea580c)', color: '#fff', textDecoration: 'none', fontSize: 14, fontWeight: 600 }}>Start Free Trial</Link>
        </div>
      </nav>

      {/* Hero */}
      <div style={{ textAlign: 'center', padding: '80px 24px 60px' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '6px 16px', borderRadius: 100, border: '1px solid rgba(249,115,22,0.4)', background: 'rgba(249,115,22,0.08)', marginBottom: 24 }}>
          <span style={{ fontSize: 13, color: '#ea580c', fontWeight: 500 }}>Simple, transparent pricing</span>
        </div>
        <h1 style={{ fontSize: 'clamp(32px, 5vw, 56px)', fontWeight: 900, letterSpacing: '-1.5px', lineHeight: 1.1, marginBottom: 16, color: '#0f172a' }}>
          Choose your plan
        </h1>
        <p style={{ color: '#475569', fontSize: 18, maxWidth: 480, margin: '0 auto', lineHeight: 1.6 }}>
          No setup fees. No hidden charges. Start with a 14-day free trial.
        </p>
      </div>

      {/* Plans */}
      <div style={{ maxWidth: 1060, margin: '0 auto 80px', padding: '0 24px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 24 }}>
        {PLANS.map((plan, i) => (
          <div key={i} style={{
            padding: '36px 32px',
            borderRadius: 24,
            border: plan.popular ? '2px solid #f97316' : '1px solid #e2e8f0',
            background: plan.popular ? '#fffaf8' : '#ffffff',
            position: 'relative',
            boxShadow: '0 4px 6px -1px rgba(0,0,0,0.02), 0 2px 4px -1px rgba(0,0,0,0.01)',
          }}>
            {plan.popular && (
              <div style={{ position: 'absolute', top: -14, left: '50%', transform: 'translateX(-50%)', background: 'linear-gradient(135deg, #f97316, #ea580c)', color: '#fff', padding: '5px 18px', borderRadius: 100, fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap' }}>
                Most Popular
              </div>
            )}
            <div style={{ fontSize: 15, fontWeight: 700, color: '#475569', marginBottom: 10 }}>{plan.name}</div>
            <div style={{ marginBottom: 10 }}>
              <span style={{ fontSize: 44, fontWeight: 900, color: plan.popular ? '#ea580c' : '#0f172a' }}>{plan.price}</span>
              <span style={{ fontSize: 14, color: '#64748b' }}>{plan.period}</span>
            </div>
            <div style={{ fontSize: 13, color: '#475569', marginBottom: 28 }}>{plan.desc}</div>
            <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 32px' }}>
              {plan.features.map((f, j) => (
                <li key={j} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 14, color: '#334155', marginBottom: 12, lineHeight: 1.5 }}>
                  <span style={{ color: '#f97316', fontWeight: 700, flexShrink: 0, marginTop: 1 }}>✓</span>
                  {f}
                </li>
              ))}
            </ul>
            <Link href={plan.href} style={{
              display: 'block', width: '100%', padding: '14px 0', borderRadius: 12, fontSize: 15, fontWeight: 700, textAlign: 'center', textDecoration: 'none',
              background: plan.popular ? 'linear-gradient(135deg, #f97316, #ea580c)' : 'transparent',
              border: plan.popular ? 'none' : '1px solid #cbd5e1',
              color: plan.popular ? '#fff' : '#0f172a', boxSizing: 'border-box',
            }}>{plan.cta}</Link>
          </div>
        ))}
      </div>

      {/* Feature Comparison */}
      <div style={{ maxWidth: 800, margin: '0 auto 80px', padding: '0 24px' }}>
        <h2 style={{ textAlign: 'center', fontSize: 32, fontWeight: 900, letterSpacing: '-1px', marginBottom: 40, color: '#0f172a' }}>All plans include</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 20 }}>
          {[
            { icon: '🔒', title: 'Enterprise Security', desc: 'MFA, CSRF protection, session management, and multi-tenant isolation' },
            { icon: '🤖', title: 'AI-Powered Responses', desc: 'Powered by Google Gemini with hotel-specific knowledge base' },
            { icon: '📊', title: 'Analytics Dashboard', desc: 'Occupancy, revenue, AI deflection rates, and booking sources' },
            { icon: '📅', title: 'Booking Calendar', desc: 'Visual room timeline with drag-create reservations' },
            { icon: '👥', title: 'Guest CRM', desc: 'Full guest profiles with conversation and booking history' },
            { icon: '🔄', title: 'Automatic Updates', desc: 'New features deployed automatically, no action required' },
          ].map((item, i) => (
            <div key={i} style={{ padding: '20px', borderRadius: 16, border: '1px solid #e2e8f0', background: '#ffffff' }}>
              <div style={{ fontSize: 32, marginBottom: 10 }}>{item.icon}</div>
              <div style={{ fontWeight: 700, fontSize: 15, color: '#0f172a', marginBottom: 6 }}>{item.title}</div>
              <div style={{ fontSize: 13, color: '#475569', lineHeight: 1.6 }}>{item.desc}</div>
            </div>
          ))}
        </div>
      </div>

      {/* FAQ */}
      <div style={{ maxWidth: 680, margin: '0 auto 80px', padding: '0 24px' }}>
        <h2 style={{ textAlign: 'center', fontSize: 32, fontWeight: 900, letterSpacing: '-1px', marginBottom: 40, color: '#0f172a' }}>Frequently Asked Questions</h2>
        {FAQ.map((item, i) => (
          <div key={i} style={{ borderBottom: '1px solid #e2e8f0', padding: '24px 0' }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#0f172a', marginBottom: 10 }}>{item.q}</div>
            <div style={{ fontSize: 14, color: '#475569', lineHeight: 1.7 }}>{item.a}</div>
          </div>
        ))}
      </div>

      {/* CTA */}
      <div style={{ textAlign: 'center', padding: '80px 24px', borderTop: '1px solid #e2e8f0', background: '#ffffff' }}>
        <h2 style={{ fontSize: 36, fontWeight: 900, letterSpacing: '-1px', marginBottom: 16, color: '#0f172a' }}>Ready to get started?</h2>
        <p style={{ color: '#475569', fontSize: 16, marginBottom: 36 }}>14-day free trial. No credit card required.</p>
        <Link href="/onboarding" style={{ display: 'inline-block', padding: '16px 48px', borderRadius: 12, background: 'linear-gradient(135deg, #f97316, #ea580c)', color: '#fff', fontSize: 16, fontWeight: 700, textDecoration: 'none', boxShadow: '0 8px 32px rgba(249,115,22,0.2)' }}>
          Start Your Free Trial
        </Link>
      </div>

      {/* Footer */}
      <footer style={{ borderTop: '1px solid #e2e8f0', padding: '32px 24px', textAlign: 'center', background: '#ffffff' }}>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 32, marginBottom: 20 }}>
          <Link href="/" style={{ fontSize: 13, color: '#64748b', textDecoration: 'none' }}>Home</Link>
          <Link href="/login" style={{ fontSize: 13, color: '#64748b', textDecoration: 'none' }}>Sign In</Link>
          <a href="mailto:hello@jjnexus.com" style={{ fontSize: 13, color: '#64748b', textDecoration: 'none' }}>Contact</a>
        </div>
        <p style={{ fontSize: 12, color: '#94a3b8' }}>© 2026 JJ Nexus. All rights reserved.</p>
      </footer>
    </div>
  );
}
