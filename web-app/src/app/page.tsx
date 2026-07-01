'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { Inter } from 'next/font/google';

const inter = Inter({ subsets: ['latin'], display: 'swap' });

export default function LandingPage() {
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Scroll event listener
  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // WhatsApp Conversation Simulator State
  const simMessages = [
    { sender: 'guest', text: 'Hi, do you have rooms available from 15–17 July?' },
    { sender: 'bot', text: 'Yes, we currently have Deluxe and Executive rooms available.' },
    { sender: 'guest', text: 'What is the price for two adults?' },
    { sender: 'bot', text: 'The Deluxe Room is ₹4,500 per night including breakfast.' },
    { sender: 'guest', text: 'Can I book now?' },
    { sender: 'bot', text: 'Absolutely. May I have your name and contact number?' },
    { sender: 'guest', text: 'Sanjay Sharma, +91 98765 43210' },
    { sender: 'bot', text: 'Thank you, Sanjay. Your reservation request has been created. A confirmation link has been sent to your number.' },
  ];

  const [visibleCount, setVisibleCount] = useState(0);
  const [botTyping, setBotTyping] = useState(false);
  const isMounted = useRef(true);

  useEffect(() => {
    isMounted.current = true;
    
    const runSimulation = async () => {
      if (!isMounted.current) return;
      setVisibleCount(0);
      setBotTyping(false);
      
      const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
      
      // Step 0: Guest message 1
      await delay(1200);
      if (!isMounted.current) return;
      setVisibleCount(1);
      
      // Step 1: Bot typing for message 2
      await delay(800);
      if (!isMounted.current) return;
      setBotTyping(true);
      await delay(1500);
      if (!isMounted.current) return;
      setBotTyping(false);
      setVisibleCount(2);
      
      // Step 2: Guest message 3
      await delay(1800);
      if (!isMounted.current) return;
      setVisibleCount(3);
      
      // Step 3: Bot typing for message 4
      await delay(800);
      if (!isMounted.current) return;
      setBotTyping(true);
      await delay(1500);
      if (!isMounted.current) return;
      setBotTyping(false);
      setVisibleCount(4);
      
      // Step 5: Guest message 5
      await delay(1800);
      if (!isMounted.current) return;
      setVisibleCount(5);
      
      // Step 6: Bot typing for message 6
      await delay(800);
      if (!isMounted.current) return;
      setBotTyping(true);
      await delay(1500);
      if (!isMounted.current) return;
      setBotTyping(false);
      setVisibleCount(6);
      
      // Step 7: Guest message 7
      await delay(1800);
      if (!isMounted.current) return;
      setVisibleCount(7);
      
      // Step 8: Bot typing for message 8
      await delay(800);
      if (!isMounted.current) return;
      setBotTyping(true);
      await delay(1800);
      if (!isMounted.current) return;
      setBotTyping(false);
      setVisibleCount(8);
      
      // Wait before resetting loop
      await delay(8000);
      if (!isMounted.current) return;
      runSimulation();
    };

    runSimulation();
    
    return () => {
      isMounted.current = false;
    };
  }, []);

  // Savings Calculator States
  const [calcBookings, setCalcBookings] = useState(120);
  const [calcRate, setCalcRate] = useState(4500);
  const [calcCommission, setCalcCommission] = useState(18);

  // Dashboard Panel Tab State
  const [dashboardTab, setDashboardTab] = useState(0);

  const monthlyCommissionPaid = calcBookings * calcRate * (calcCommission / 100);
  const annualCommissionPaid = monthlyCommissionPaid * 12;
  const potentialSavings = monthlyCommissionPaid; // saving OTA commissions by moving direct

  // Format currency to Indian style with commas
  const formatINR = (val: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0
    }).format(val);
  };

  return (
    <div className={`${inter.className} bg-[#f8fafc] text-brand-navy-900 min-h-screen antialiased overflow-x-hidden selection:bg-brand-orange-100 selection:text-brand-orange-700`}>

      {/* ── HEADER NAVBAR ── */}
      <nav className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 h-20 ${scrolled ? 'bg-white/95 backdrop-blur-md border-b border-gray-100 shadow-sm' : 'bg-transparent'}`}>
        <div className="max-w-7xl mx-auto h-full flex items-center justify-between px-4 sm:px-6 lg:px-8">
          
          {/* Logo with modern hospitality feel */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-brand-orange-500 to-brand-orange-600 flex items-center justify-center shadow-md shadow-brand-orange-500/20">
              <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="#fff" strokeWidth="2.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25s-7.5-4.108-7.5-11.25a7.5 7.5 0 1115 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 13.5a3 3 0 100-6 3 3 0 000 6z" />
              </svg>
            </div>
            <span className="font-extrabold text-xl tracking-tight text-brand-navy-900 flex items-center">
              Radha<span className="text-brand-orange-500 ml-0.5">AI</span>
            </span>
          </div>

          {/* Center Navigation Links */}
          <div className="hidden md:flex items-center gap-8 text-sm font-semibold text-brand-navy-600">
            <a href="#why-choose-us" className="hover:text-brand-orange-500 transition-colors duration-200">Why Radha AI</a>
            <a href="#features" className="hover:text-brand-orange-500 transition-colors duration-200">Capabilities</a>
            <a href="#journey" className="hover:text-brand-orange-500 transition-colors duration-200">Guest Journey</a>
            <a href="#calculator" className="hover:text-brand-orange-500 transition-colors duration-200">ROI Calculator</a>
            <a href="#pricing" className="hover:text-brand-orange-500 transition-colors duration-200">Pricing</a>
          </div>

          {/* Right Action buttons */}
          <div className="hidden md:flex items-center gap-4">
            <Link href="/login" className="text-sm font-semibold text-brand-navy-600 hover:text-brand-orange-500 hover:bg-brand-orange-50 px-4 py-2.5 rounded-xl transition-all duration-200">
              Login
            </Link>
            <Link href="/onboarding" className="bg-brand-orange-500 hover:bg-brand-orange-600 text-white font-semibold px-5 py-2.5 rounded-xl transition-all duration-200 text-sm shadow-md shadow-brand-orange-500/10 hover:shadow-lg hover:-translate-y-0.5">
              Book a Demo
            </Link>
          </div>

          {/* Mobile menu trigger */}
          <button onClick={() => setMobileMenuOpen(!mobileMenuOpen)} className="md:hidden p-2 text-brand-navy-900 hover:text-brand-orange-500 focus:outline-none" aria-label="Toggle menu">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              {mobileMenuOpen ? (
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
              )}
            </svg>
          </button>
        </div>

        {/* Premium Mobile Menu Overlay */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 top-20 bg-white z-50 md:hidden flex flex-col px-6 py-8 justify-between border-t border-gray-100 shadow-xl animate-in slide-in-from-top duration-200">
            <div className="flex flex-col gap-5 text-base font-bold text-brand-navy-900">
              <a href="#why-choose-us" onClick={() => setMobileMenuOpen(false)} className="hover:text-brand-orange-500 transition-colors py-3 border-b border-gray-50">Why Radha AI</a>
              <a href="#features" onClick={() => setMobileMenuOpen(false)} className="hover:text-brand-orange-500 transition-colors py-3 border-b border-gray-50">Capabilities</a>
              <a href="#journey" onClick={() => setMobileMenuOpen(false)} className="hover:text-brand-orange-500 transition-colors py-3 border-b border-gray-50">Guest Journey</a>
              <a href="#calculator" onClick={() => setMobileMenuOpen(false)} className="hover:text-brand-orange-500 transition-colors py-3 border-b border-gray-50">ROI Calculator</a>
              <a href="#pricing" onClick={() => setMobileMenuOpen(false)} className="hover:text-brand-orange-500 transition-colors py-3 border-b border-gray-50">Pricing</a>
            </div>
            <div className="flex flex-col gap-4 mb-24">
              <Link href="/login" onClick={() => setMobileMenuOpen(false)} className="text-center font-bold text-brand-navy-600 hover:text-brand-orange-500 py-4 hover:bg-brand-orange-50 rounded-2xl transition-all">
                Login
              </Link>
              <Link href="/onboarding" onClick={() => setMobileMenuOpen(false)} className="text-center bg-brand-orange-500 hover:bg-brand-orange-600 text-white font-bold py-4 rounded-2xl transition-all min-h-[56px] flex items-center justify-center shadow-lg shadow-brand-orange-500/10">
                Book a Demo
              </Link>
            </div>
          </div>
        )}
      </nav>

      {/* ── HERO SECTION ── */}
      <section className="relative overflow-hidden pt-32 pb-16 sm:pt-40 sm:pb-20 md:pt-44 md:pb-24 lg:pt-48 lg:pb-32 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
            
            {/* Left Column content */}
            <div className="space-y-6 lg:col-span-7 max-w-2xl">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-brand-orange-50 border border-brand-orange-100 text-brand-orange-700 text-xs font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-brand-orange-500 animate-pulse" />
                Empowering Premium Guest Relations
              </div>
              <h1 className="text-4xl sm:text-5xl md:text-6xl font-extrabold tracking-tight leading-none text-brand-navy-900">
                Welcome More Guests. <br />
                Secure Direct Bookings. <br />
                <span className="text-brand-orange-500 bg-gradient-to-r from-brand-orange-500 to-amber-600 bg-clip-text text-transparent">Zero Commission.</span>
              </h1>
              <p className="text-sm sm:text-base md:text-lg text-brand-navy-600 leading-relaxed max-w-xl">
                Turn guest conversations into confirmed reservations. Radha AI answers WhatsApp inquiries, checks live room availability, and guides guests from hello to booking — 24/7, with zero commission fees.
              </p>
              
              <div className="flex flex-wrap gap-4 pt-2">
                <Link href="/onboarding" className="bg-brand-orange-500 hover:bg-brand-orange-600 text-white font-semibold px-8 py-4 rounded-2xl flex items-center gap-2 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg w-full sm:w-auto justify-center min-h-[56px] shadow-md shadow-brand-orange-500/10">
                  Start Free Trial
                  <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
                  </svg>
                </Link>
                <a href="#calculator" className="text-brand-navy-900 font-semibold px-8 py-4 rounded-2xl hover:bg-gray-50 border border-gray-200 hover:-translate-y-0.5 transition-all duration-200 flex items-center gap-2 text-sm md:text-base w-full sm:w-auto justify-center min-h-[56px]">
                  Calculate Savings
                </a>
              </div>

              {/* Minimal inline trust metrics */}
              <div className="pt-6 grid grid-cols-3 gap-4 border-t border-gray-100 max-w-lg">
                <div>
                  <div className="text-2xl font-extrabold text-brand-navy-900">100%</div>
                  <div className="text-[10px] text-brand-navy-600 uppercase font-bold tracking-wider">Direct Payments</div>
                </div>
                <div>
                  <div className="text-2xl font-extrabold text-brand-navy-900">&lt; 5s</div>
                  <div className="text-[10px] text-brand-navy-600 uppercase font-bold tracking-wider">Response Speed</div>
                </div>
                <div>
                  <div className="text-2xl font-extrabold text-brand-navy-900">24/7</div>
                  <div className="text-[10px] text-brand-navy-600 uppercase font-bold tracking-wider">Active Guest Concierge</div>
                </div>
              </div>
            </div>

            {/* Right Column: Premium Realistic Chat Demo Block */}
            <div className="lg:col-span-5 relative flex flex-col items-center py-6 lg:py-0 w-full">
              {/* Soft hospitality warm glow background */}
              <div className="absolute w-80 h-80 bg-brand-orange-100 rounded-full blur-3xl -z-10 opacity-40 top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
              
              {/* Phone Mockup Wrapper */}
              <div className="relative w-full max-w-[315px] aspect-[9/18.5] bg-brand-navy-900 rounded-[3rem] p-3 shadow-2xl ring-1 ring-brand-navy-900/20 border-8 border-brand-navy-800 overflow-hidden">
                {/* Speaker notch */}
                <div className="absolute top-4 left-1/2 -translate-x-1/2 w-28 h-5 bg-black rounded-full z-30 flex items-center justify-between px-3">
                  <div className="w-8 h-1 bg-gray-800 rounded-full" />
                  <div className="w-2 h-2 bg-gray-900 rounded-full border border-gray-800" />
                </div>

                {/* Screen Content */}
                <div className="w-full h-full bg-[#fdfaf6] rounded-[40px] overflow-hidden flex flex-col justify-between relative pt-5 font-sans">
                  {/* WhatsApp Custom Header */}
                  <div className="bg-brand-navy-900 text-white p-3.5 pt-4 flex items-center justify-between shadow-sm">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-full bg-brand-orange-500 flex items-center justify-center font-bold text-xs text-white">R</div>
                      <div>
                        <div className="text-xs font-bold leading-tight">Radha AI Concierge</div>
                        <div className="text-[9px] text-brand-orange-100 flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-brand-orange-500 animate-ping" />
                          Online Guest Support
                        </div>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <div className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center">
                        <svg className="w-3.5 h-3.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.94.725l.548 2.2a1 1 0 01-.321.988l-1.305.98a10.582 10.582 0 004.872 4.872l.98-1.305a1 1 0 01.988-.321l2.2.548a1 1 0 01.725.94V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                        </svg>
                      </div>
                    </div>
                  </div>

                  {/* Messages list */}
                  <div className="flex-1 p-3 space-y-3 overflow-y-auto text-[11px] leading-relaxed">
                    <div className="flex justify-center my-1.5">
                      <span className="bg-brand-orange-50 text-brand-orange-700 text-[8px] px-2 py-0.5 rounded-md font-bold uppercase tracking-wider border border-brand-orange-100/50">Today</span>
                    </div>

                    {/* Chat flow messages */}
                    <div className="flex justify-end">
                      <div className="bg-[#fee2e2] text-brand-navy-900 rounded-2xl rounded-tr-none p-2.5 max-w-[85%] shadow-sm border border-brand-orange-100">
                        Hello! Do you have double rooms available for tonight?
                        <span className="block text-[8px] text-brand-navy-600/60 text-right mt-1 font-semibold">10:35 AM</span>
                      </div>
                    </div>

                    <div className="flex justify-start">
                      <div className="bg-white text-brand-navy-900 rounded-2xl rounded-tl-none p-2.5 max-w-[85%] shadow-sm border border-gray-100">
                        <div className="font-semibold text-brand-orange-500 text-[9px] mb-1">Radha AI Concierge</div>
                        Yes, we have 2 Deluxe Double Rooms available for tonight at ₹4,500/night. Would you like me to reserve one?
                        <span className="block text-[8px] text-brand-navy-600/60 text-right mt-1 font-semibold">10:35 AM</span>
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <div className="bg-[#fee2e2] text-brand-navy-900 rounded-2xl rounded-tr-none p-2.5 max-w-[85%] shadow-sm border border-brand-orange-100">
                        Yes please, book it for 2 guests.
                        <span className="block text-[8px] text-brand-navy-600/60 text-right mt-1 font-semibold">10:36 AM</span>
                      </div>
                    </div>

                    <div className="flex justify-start">
                      <div className="bg-white text-brand-navy-900 rounded-2xl rounded-tl-none p-2.5 max-w-[85%] shadow-sm border border-gray-100">
                        <div className="font-semibold text-brand-orange-500 text-[9px] mb-1">Radha AI Concierge</div>
                        Perfect! I&apos;ve reserved it under your name. Click the link to secure your stay directly: <span className="text-brand-orange-600 underline font-medium">confirm.radha.ai/a3f9</span>
                        <span className="block text-[8px] text-brand-navy-600/60 text-right mt-1 font-semibold">10:36 AM</span>
                      </div>
                    </div>
                  </div>

                  {/* Message Input strip */}
                  <div className="p-2 bg-gray-50 border-t border-gray-100 flex items-center gap-1.5">
                    <div className="flex-1 bg-white border border-gray-200 rounded-full px-3 py-1.5 text-[10px] text-gray-400">
                      Type message...
                    </div>
                    <div className="w-7 h-7 rounded-full bg-brand-orange-500 flex items-center justify-center text-white text-[10px] shadow-sm">
                      <svg className="w-3.5 h-3.5 rotate-45" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                      </svg>
                    </div>
                  </div>
                </div>
              </div>




            </div>
          </div>
        </div>
      </section>

      {/* ── SECTION 5: HOTEL TRUST & PARTNER LOGO WALL ── */}
      <section className="bg-brand-navy-900 py-16 text-white border-y border-brand-navy-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-10">
            <span className="text-xs font-bold text-brand-orange-500 uppercase tracking-widest">Industry Validation</span>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight mt-2">
              Trusted By Hospitality Teams
            </h2>
            <p className="text-sm text-gray-400 mt-2">
              Hotels use Radha AI to improve guest communication and increase direct bookings.
            </p>
          </div>

          {/* Grayscale partner logos wall */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 items-center justify-items-center opacity-85 py-6">
            <div className="group flex flex-col items-center cursor-pointer transition-all duration-300">
              <span className="font-serif font-bold text-lg tracking-widest text-gray-500 group-hover:text-brand-orange-500 group-hover:translate-y-[-2px] transition-all">HERITAGE PALACE</span>
              <span className="text-[9px] tracking-wider text-gray-600 group-hover:text-brand-orange-100 font-bold uppercase mt-1">Independent Luxury</span>
            </div>
            <div className="group flex flex-col items-center cursor-pointer transition-all duration-300">
              <span className="font-sans font-extrabold text-lg tracking-widest text-gray-500 group-hover:text-brand-orange-500 group-hover:translate-y-[-2px] transition-all">SEASIDE RESORTS</span>
              <span className="text-[9px] tracking-wider text-gray-600 group-hover:text-brand-orange-100 font-bold uppercase mt-1">Boutique Stays</span>
            </div>
            <div className="group flex flex-col items-center cursor-pointer transition-all duration-300">
              <span className="font-serif italic text-xl tracking-wide text-gray-500 group-hover:text-brand-orange-500 group-hover:translate-y-[-2px] transition-all">Orchid Villa</span>
              <span className="text-[9px] tracking-wider text-gray-600 group-hover:text-brand-orange-100 font-bold uppercase mt-1">Premium Resorts</span>
            </div>
            <div className="group flex flex-col items-center cursor-pointer transition-all duration-300">
              <span className="font-mono font-bold text-base tracking-widest text-gray-500 group-hover:text-brand-orange-500 group-hover:translate-y-[-2px] transition-all">WESTEND CHAINS</span>
              <span className="text-[9px] tracking-wider text-gray-600 group-hover:text-brand-orange-100 font-bold uppercase mt-1">Hotel Groups</span>
            </div>
          </div>

          {/* Additional Badge Strip */}
          <div className="mt-12 pt-8 border-t border-brand-navy-800 flex flex-wrap justify-center gap-6 md:gap-12 text-xs text-gray-400 font-semibold uppercase tracking-wider">
            <span className="flex items-center gap-2 hover:text-brand-orange-500 transition-colors">
              <svg className="w-4 h-4 text-brand-orange-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3">
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
              Direct Booking Focused
            </span>
            <span className="flex items-center gap-2 hover:text-brand-orange-500 transition-colors">
              <svg className="w-4 h-4 text-brand-orange-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3">
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
              WhatsApp Enabled
            </span>
            <span className="flex items-center gap-2 hover:text-brand-orange-500 transition-colors">
              <svg className="w-4 h-4 text-brand-orange-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3">
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
              Human Takeover Ready
            </span>
            <span className="flex items-center gap-2 hover:text-brand-orange-500 transition-colors">
              <svg className="w-4 h-4 text-brand-orange-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3">
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
              PMS Compatible
            </span>
            <span className="flex items-center gap-2 hover:text-brand-orange-500 transition-colors">
              <svg className="w-4 h-4 text-brand-orange-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3">
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
              Hospitality Built
            </span>
          </div>
        </div>
      </section>

      {/* ── SECTION 1: WHY HOTELS CHOOSE RADHA AI ── */}
      <section id="why-choose-us" className="py-20 sm:py-24 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          
          <div className="text-center max-w-3xl mx-auto mb-16">
            <span className="text-xs font-bold text-brand-orange-500 uppercase tracking-widest">A Modern Hospitality Standard</span>
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-brand-navy-900 mt-2">
              Why Hotels Choose Radha AI
            </h2>
            <p className="text-sm sm:text-base text-brand-navy-600 mt-3 leading-relaxed">
              Designed specifically for hospitality teams who want more direct bookings, faster guest responses, and less operational workload.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {/* Card 1 */}
            <div className="bg-[#f8fafc] text-brand-navy-900 rounded-3xl p-8 hover:translate-y-[-4px] transition-all duration-300 shadow-md border border-gray-100">
              <div className="w-12 h-12 rounded-2xl bg-brand-orange-50 flex items-center justify-center text-brand-orange-500 mb-6 border border-brand-orange-100/50">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h3 className="text-lg font-extrabold mb-2 text-brand-navy-900">Direct Booking Growth</h3>
              <p className="text-xs text-brand-navy-600 leading-relaxed">
                Convert guest conversations into commission-free bookings directly from WhatsApp.
              </p>
            </div>

            {/* Card 2 */}
            <div className="bg-[#f8fafc] text-brand-navy-900 rounded-3xl p-8 hover:translate-y-[-4px] transition-all duration-300 shadow-md border border-gray-100">
              <div className="w-12 h-12 rounded-2xl bg-brand-orange-50 flex items-center justify-center text-brand-orange-500 mb-6 border border-brand-orange-100/50">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h3 className="text-lg font-extrabold mb-2 text-brand-navy-900">24/7 Guest Assistance</h3>
              <p className="text-xs text-brand-navy-600 leading-relaxed">
                Never miss an inquiry, even after office hours.
              </p>
            </div>

            {/* Card 3 */}
            <div className="bg-[#f8fafc] text-brand-navy-900 rounded-3xl p-8 hover:translate-y-[-4px] transition-all duration-300 shadow-md border border-gray-100">
              <div className="w-12 h-12 rounded-2xl bg-brand-orange-50 flex items-center justify-center text-brand-orange-500 mb-6 border border-brand-orange-100/50">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
                </svg>
              </div>
              <h3 className="text-lg font-extrabold mb-2 text-brand-navy-900">Human Takeover</h3>
              <p className="text-xs text-brand-navy-600 leading-relaxed">
                Staff can step in instantly whenever personal assistance is needed.
              </p>
            </div>

            {/* Card 4 */}
            <div className="bg-[#f8fafc] text-brand-navy-900 rounded-3xl p-8 hover:translate-y-[-4px] transition-all duration-300 shadow-md border border-gray-100">
              <div className="w-12 h-12 rounded-2xl bg-brand-orange-50 flex items-center justify-center text-brand-orange-500 mb-6 border border-brand-orange-100/50">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                </svg>
              </div>
              <h3 className="text-lg font-extrabold mb-2 text-brand-navy-900">Hotel-Focused Intelligence</h3>
              <p className="text-xs text-brand-navy-600 leading-relaxed">
                Built specifically for reservations, room availability, guest questions, and hospitality workflows.
              </p>
            </div>

            {/* Card 5 */}
            <div className="bg-[#f8fafc] text-brand-navy-900 rounded-3xl p-8 hover:translate-y-[-4px] transition-all duration-300 shadow-md border border-gray-100">
              <div className="w-12 h-12 rounded-2xl bg-brand-orange-50 flex items-center justify-center text-brand-orange-500 mb-6 border border-brand-orange-100/50">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 0c-.997 2.51-2.756 4.708-5.088 6L9.88 12.83M15 11l-3 9m0-9l7 7" />
                </svg>
              </div>
              <h3 className="text-lg font-extrabold mb-2 text-brand-navy-900">Multi-Language Support</h3>
              <p className="text-xs text-brand-navy-600 leading-relaxed">
                Serve international guests in their preferred language.
              </p>
            </div>

            {/* Card 6 */}
            <div className="bg-[#f8fafc] text-brand-navy-900 rounded-3xl p-8 hover:translate-y-[-4px] transition-all duration-300 shadow-md border border-gray-100">
              <div className="w-12 h-12 rounded-2xl bg-brand-orange-50 flex items-center justify-center text-brand-orange-500 mb-6 border border-brand-orange-100/50">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
              </div>
              <h3 className="text-lg font-extrabold mb-2 text-brand-navy-900">Faster Team Operations</h3>
              <p className="text-xs text-brand-navy-600 leading-relaxed">
                Reduce repetitive front-desk work and improve response speed.
              </p>
            </div>
          </div>

        </div>
      </section>

      {/* ── SECTION 2: REAL DASHBOARD PREVIEW ── */}
      <section className="bg-brand-navy-900 py-20 sm:py-24 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          
          <div className="text-center max-w-3xl mx-auto mb-16">
            <span className="text-xs font-bold text-brand-orange-500 uppercase tracking-widest">Live Control Center</span>
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight mt-2">
              Manage Stays &amp; Guest Chats in Real-Time
            </h2>
            <p className="text-sm text-gray-300 mt-2">
              Replace manual tracking with a unified control center synchronized in real time with WhatsApp.
            </p>
          </div>

          {/* Browser Mockup Wrapper */}
          <div className="bg-brand-navy-800 rounded-2xl sm:rounded-3xl border border-brand-navy-600 shadow-2xl overflow-hidden max-w-5xl mx-auto">
            {/* Header controls bar */}
            <div className="px-3 py-2.5 sm:p-4 bg-brand-navy-900/60 border-b border-brand-navy-600 flex items-center gap-2">
              <div className="flex gap-1.5 shrink-0">
                <div className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-[#ff5f56]" />
                <div className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-[#ffbd2e]" />
                <div className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-[#27c93f]" />
              </div>
              <div className="flex-1 flex justify-center">
                <div className="bg-brand-navy-900 border border-brand-navy-600 rounded-lg px-3 sm:px-16 py-1 text-[9px] sm:text-[10px] text-gray-400 font-mono select-none truncate max-w-[180px] sm:max-w-md">
                  pms.radha.ai/hotel-grand-luxury
                </div>
              </div>
            </div>

            {/* Mobile Tab Bar — visible only on small screens */}
            <div className="md:hidden flex overflow-x-auto gap-1 px-2 py-2 bg-brand-navy-900/40 border-b border-brand-navy-600 scrollbar-hide">
              {[
                { name: 'Dashboard', icon: 'M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z' },
                { name: 'Inbox', icon: 'M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z' },
                { name: 'Rooms', icon: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z' },
                { name: 'Guests', icon: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z' },
                { name: 'Revenue', icon: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2m0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z' }
              ].map((item, idx) => (
                <button key={idx} onClick={() => setDashboardTab(idx)} className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-[10px] font-bold whitespace-nowrap transition-all shrink-0 ${dashboardTab === idx ? 'bg-brand-orange-500/15 text-brand-orange-500' : 'text-gray-400 hover:text-white'}`}>
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d={item.icon} />
                  </svg>
                  {item.name}
                </button>
              ))}
            </div>
            
            {/* Content pane */}
            <div className="grid grid-cols-1 md:grid-cols-[200px_1fr] min-h-[380px] sm:min-h-[480px]">
              
              {/* Sidebar layout — desktop only */}
              <div className="hidden md:block bg-brand-navy-900/40 p-6 space-y-1.5 border-r border-brand-navy-600">
                <div className="text-[10px] font-extrabold text-brand-orange-500 uppercase tracking-widest mb-6">CONTROL PANEL</div>
                {[
                  { name: 'Dashboard', icon: 'M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z' },
                  { name: 'WhatsApp Inbox', icon: 'M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z', badge: '3' },
                  { name: 'Room Timeline', icon: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z' },
                  { name: 'Guest CRM', icon: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z' },
                  { name: 'Revenue Reports', icon: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2m0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z' }
                ].map((item, idx) => (
                  <div key={idx} onClick={() => setDashboardTab(idx)} className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold cursor-pointer transition-all duration-200 ${dashboardTab === idx ? 'bg-brand-orange-500/10 text-brand-orange-500' : 'text-gray-400 hover:bg-brand-navy-900 hover:text-white'}`}>
                    <div className="flex items-center gap-2.5">
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                        <path strokeLinecap="round" strokeLinejoin="round" d={item.icon} />
                      </svg>
                      {item.name}
                    </div>
                    {item.badge && <span className="bg-brand-orange-500 text-white text-[9px] px-1.5 py-0.5 rounded-full font-bold">{item.badge}</span>}
                  </div>
                ))}
              </div>

              {/* Main Content Area */}
              <div className="p-3 sm:p-6 bg-[#0f172a]">

                {/* ── TAB 0: Dashboard Overview ── */}
                {dashboardTab === 0 && (
                  <div className="space-y-4 sm:space-y-6 animate-[fadeIn_0.3s_ease-out]">
                    <div className="grid grid-cols-1 min-[400px]:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
                      {[
                        { label: "Today's Direct Bookings", value: "₹42,000", change: "+14% vs OTA", highlight: true },
                        { label: "Active Guest Chats", value: "38", change: "12 Deflected", highlight: false },
                        { label: "Avg Response Time", value: "12 Seconds", change: "Instant AI replies", highlight: false },
                        { label: "Occupancy Rate", value: "87%", change: "Rooms synced live", highlight: false }
                      ].map((card, i) => (
                        <div key={i} className="bg-brand-navy-800 rounded-xl sm:rounded-2xl p-3 sm:p-4 border border-brand-navy-600 flex flex-col justify-between">
                          <div>
                            <span className="text-[8px] sm:text-[9px] text-gray-400 font-extrabold uppercase tracking-wider block">{card.label}</span>
                            <span className={`text-base sm:text-xl font-extrabold mt-1 block ${card.highlight ? 'text-brand-orange-500' : 'text-white'}`}>{card.value}</span>
                          </div>
                          <span className="text-[8px] text-brand-orange-100/60 font-semibold mt-1 sm:mt-2 block">{card.change}</span>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
                      <div className="lg:col-span-1 bg-brand-navy-800 rounded-xl sm:rounded-2xl p-3 sm:p-4 border border-brand-navy-600 space-y-3">
                        <div className="flex justify-between items-center border-b border-brand-navy-600 pb-2">
                          <span className="text-[9px] sm:text-[10px] text-gray-400 font-extrabold uppercase tracking-wider">Takeover Queue</span>
                          <span className="text-[8px] bg-brand-orange-500/20 text-brand-orange-500 px-2 py-0.5 rounded-full font-bold">3 Pending</span>
                        </div>
                        <div className="space-y-2">
                          {[
                            { name: 'Sanjay Sharma', room: 'Deluxe Room Booking', time: '1m ago', tag: 'Needs Action' },
                            { name: 'Priya Mehta', room: 'Late Check-out', time: '5m ago', tag: 'Needs Action' },
                            { name: 'Ananya Gupta', room: 'Room 101: Towels', time: '12m ago', tag: 'Escalated' }
                          ].map((chat, idx) => (
                            <div key={idx} className="p-2 sm:p-2.5 rounded-lg sm:rounded-xl bg-brand-navy-900/60 border border-brand-navy-600 flex items-center justify-between text-[10px] gap-2">
                              <div className="min-w-0">
                                <div className="font-extrabold text-white text-[10px] sm:text-[11px] truncate">{chat.name}</div>
                                <div className="text-[8px] sm:text-[9px] text-gray-400 truncate mt-0.5">{chat.room}</div>
                              </div>
                              <div className="text-right shrink-0">
                                <span className="text-[7px] sm:text-[8px] text-gray-500 block mb-1 font-semibold">{chat.time}</span>
                                <span className={`px-1.5 py-0.5 rounded text-[7px] sm:text-[8px] font-bold whitespace-nowrap ${chat.tag === 'Escalated' ? 'bg-red-500/10 text-red-500' : 'bg-brand-orange-500/10 text-brand-orange-500'}`}>{chat.tag}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="lg:col-span-2 bg-brand-navy-800 rounded-xl sm:rounded-2xl p-3 sm:p-4 border border-brand-navy-600 space-y-3">
                        <div className="flex justify-between items-center border-b border-brand-navy-600 pb-2">
                          <span className="text-[9px] sm:text-[10px] text-gray-400 font-extrabold uppercase tracking-wider">Room Availability</span>
                          <span className="text-[8px] sm:text-[9px] text-[#27c93f] font-bold bg-[#27c93f]/10 px-2 py-0.5 rounded-full flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#27c93f] animate-pulse" />
                            PMS Synced
                          </span>
                        </div>
                        <div className="space-y-2.5 sm:space-y-3">
                          {[
                            { room: 'Room 101', type: 'Deluxe Double', guest: 'Sharma (Jul 15-17)', progress: 'w-[45%]', offset: 'ml-[10%]', color: 'bg-brand-orange-500 text-white' },
                            { room: 'Room 102', type: 'Deluxe Double', guest: 'Available', progress: 'w-full', offset: 'ml-0', color: 'bg-brand-navy-900 border border-dashed border-brand-navy-600 text-gray-500' },
                            { room: 'Room 201', type: 'Suite Pool View', guest: 'Gupta (Jul 14-18)', progress: 'w-[65%]', offset: 'ml-0', color: 'bg-brand-orange-600 text-white' }
                          ].map((t, idx) => (
                            <div key={idx} className="space-y-1 sm:space-y-0 sm:grid sm:grid-cols-[70px_1fr] sm:gap-3 sm:items-center text-[10px]">
                              <div className="flex sm:block items-center gap-2">
                                <div className="font-extrabold text-white text-[10px] sm:text-[11px]">{t.room}</div>
                                <div className="text-[8px] text-gray-500">{t.type}</div>
                              </div>
                              <div className="bg-brand-navy-900 h-7 sm:h-8 rounded-lg overflow-hidden relative flex items-center p-1">
                                <div className={`h-full rounded-md flex items-center justify-center font-bold px-2 text-[8px] sm:text-[10px] truncate ${t.color} ${t.progress} ${t.offset}`}>
                                  {t.guest}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* ── TAB 1: WhatsApp Inbox ── */}
                {dashboardTab === 1 && (
                  <div className="space-y-4 sm:space-y-6 animate-[fadeIn_0.3s_ease-out]">
                    <div className="flex justify-between items-center">
                      <h3 className="text-sm sm:text-base font-extrabold text-white">WhatsApp Inbox</h3>
                      <span className="text-[9px] bg-brand-orange-500/20 text-brand-orange-500 px-2.5 py-1 rounded-full font-bold">3 Unread</span>
                    </div>
                    <div className="space-y-2.5">
                      {[
                        { name: 'Sanjay Sharma', phone: '+91 98765 43210', msg: 'Hi, do you have rooms for this weekend?', time: '1 min', unread: true, avatar: 'SS' },
                        { name: 'Priya Mehta', phone: '+91 87654 32109', msg: 'Can I extend my stay by one more night?', time: '5 min', unread: true, avatar: 'PM' },
                        { name: 'Ananya Gupta', phone: '+91 76543 21098', msg: 'Need extra towels in Room 101 please', time: '12 min', unread: true, avatar: 'AG' },
                        { name: 'Vikram Singh', phone: '+91 65432 10987', msg: 'Thank you! The room was excellent.', time: '1 hr', unread: false, avatar: 'VS' },
                        { name: 'Neha Kapoor', phone: '+91 54321 09876', msg: 'What time is breakfast served?', time: '2 hr', unread: false, avatar: 'NK' }
                      ].map((chat, idx) => (
                        <div key={idx} className={`p-3 sm:p-3.5 rounded-xl border flex items-center gap-3 cursor-pointer transition-all hover:border-brand-orange-500/40 ${chat.unread ? 'bg-brand-navy-800 border-brand-orange-500/20' : 'bg-brand-navy-900/40 border-brand-navy-600'}`}>
                          <div className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center text-[10px] sm:text-xs font-extrabold shrink-0 ${chat.unread ? 'bg-brand-orange-500 text-white' : 'bg-brand-navy-700 text-gray-400'}`}>
                            {chat.avatar}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex justify-between items-center">
                              <span className="font-extrabold text-white text-[11px] sm:text-xs truncate">{chat.name}</span>
                              <span className="text-[8px] sm:text-[9px] text-gray-500 shrink-0 ml-2 font-semibold">{chat.time}</span>
                            </div>
                            <div className="text-[9px] sm:text-[10px] text-gray-400 truncate mt-0.5">{chat.msg}</div>
                          </div>
                          {chat.unread && <div className="w-2 h-2 rounded-full bg-brand-orange-500 shrink-0" />}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* ── TAB 2: Room Timeline ── */}
                {dashboardTab === 2 && (
                  <div className="space-y-4 sm:space-y-6 animate-[fadeIn_0.3s_ease-out]">
                    <div className="flex justify-between items-center">
                      <h3 className="text-sm sm:text-base font-extrabold text-white">Room Timeline — July 2026</h3>
                      <span className="text-[8px] sm:text-[9px] text-[#27c93f] font-bold bg-[#27c93f]/10 px-2 py-0.5 rounded-full flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#27c93f] animate-pulse" />
                        Live PMS
                      </span>
                    </div>

                    {/* Date Header */}
                    <div className="hidden sm:grid grid-cols-[80px_1fr] gap-3">
                      <div />
                      <div className="grid grid-cols-7 text-center text-[8px] sm:text-[9px] text-gray-500 font-bold uppercase tracking-wider">
                        {['Mon 14', 'Tue 15', 'Wed 16', 'Thu 17', 'Fri 18', 'Sat 19', 'Sun 20'].map(d => <span key={d}>{d}</span>)}
                      </div>
                    </div>

                    <div className="space-y-2">
                      {[
                        { room: 'Room 101', type: 'Deluxe Double', segments: [{ guest: 'Available', span: 'col-span-1', color: 'border border-dashed border-brand-navy-600 text-gray-600' }, { guest: 'Sharma', span: 'col-span-3', color: 'bg-brand-orange-500 text-white' }, { guest: 'Available', span: 'col-span-3', color: 'border border-dashed border-brand-navy-600 text-gray-600' }] },
                        { room: 'Room 102', type: 'Deluxe Double', segments: [{ guest: 'Available', span: 'col-span-7', color: 'border border-dashed border-brand-navy-600 text-gray-600' }] },
                        { room: 'Room 201', type: 'Suite Pool View', segments: [{ guest: 'Gupta', span: 'col-span-5', color: 'bg-brand-orange-600 text-white' }, { guest: 'Available', span: 'col-span-2', color: 'border border-dashed border-brand-navy-600 text-gray-600' }] },
                        { room: 'Room 202', type: 'Suite Garden', segments: [{ guest: 'Kapoor', span: 'col-span-2', color: 'bg-blue-500 text-white' }, { guest: 'Maintenance', span: 'col-span-1', color: 'bg-red-500/20 text-red-400 border border-red-500/30' }, { guest: 'Singh', span: 'col-span-4', color: 'bg-brand-orange-500 text-white' }] },
                        { room: 'Room 301', type: 'Premium Suite', segments: [{ guest: 'Available', span: 'col-span-3', color: 'border border-dashed border-brand-navy-600 text-gray-600' }, { guest: 'VIP — Jain', span: 'col-span-4', color: 'bg-amber-500 text-white' }] }
                      ].map((row, idx) => (
                        <div key={idx} className="grid grid-cols-1 sm:grid-cols-[80px_1fr] gap-2 sm:gap-3 items-center bg-brand-navy-800 rounded-xl p-2.5 sm:p-3 border border-brand-navy-600">
                          <div>
                            <div className="font-extrabold text-white text-[10px] sm:text-[11px]">{row.room}</div>
                            <div className="text-[8px] text-gray-500">{row.type}</div>
                          </div>
                          <div className="grid grid-cols-7 gap-1 h-7 sm:h-8">
                            {row.segments.map((seg, sIdx) => (
                              <div key={sIdx} className={`${seg.span} rounded-md flex items-center justify-center text-[7px] sm:text-[9px] font-bold truncate px-1 ${seg.color}`}>
                                {seg.guest}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* ── TAB 3: Guest CRM ── */}
                {dashboardTab === 3 && (
                  <div className="space-y-4 sm:space-y-6 animate-[fadeIn_0.3s_ease-out]">
                    <div className="flex justify-between items-center">
                      <h3 className="text-sm sm:text-base font-extrabold text-white">Guest Database</h3>
                      <span className="text-[9px] text-gray-400 font-bold bg-brand-navy-800 px-2.5 py-1 rounded-full border border-brand-navy-600">247 Total Guests</span>
                    </div>

                    {/* Guest Table */}
                    <div className="bg-brand-navy-800 rounded-xl sm:rounded-2xl border border-brand-navy-600 overflow-hidden">
                      <div className="hidden sm:grid grid-cols-[1fr_1fr_100px_80px_90px] gap-4 px-4 py-2.5 text-[9px] text-gray-500 font-extrabold uppercase tracking-wider border-b border-brand-navy-600">
                        <span>Guest</span><span>Contact</span><span>Visits</span><span>Spend</span><span>Status</span>
                      </div>
                      {[
                        { name: 'Sanjay Sharma', email: 'sanjay@email.com', phone: '+91 98765 43210', visits: '5 stays', spend: '₹78,500', status: 'VIP', statusColor: 'bg-amber-500/15 text-amber-500', avatar: 'SS' },
                        { name: 'Priya Mehta', email: 'priya@email.com', phone: '+91 87654 32109', visits: '2 stays', spend: '₹22,000', status: 'Active', statusColor: 'bg-[#27c93f]/15 text-[#27c93f]', avatar: 'PM' },
                        { name: 'Ananya Gupta', email: 'ananya@email.com', phone: '+91 76543 21098', visits: '1 stay', spend: '₹12,500', status: 'New', statusColor: 'bg-blue-500/15 text-blue-400', avatar: 'AG' },
                        { name: 'Vikram Singh', email: 'vikram@email.com', phone: '+91 65432 10987', visits: '8 stays', spend: '₹1,45,000', status: 'VIP', statusColor: 'bg-amber-500/15 text-amber-500', avatar: 'VS' },
                        { name: 'Neha Kapoor', email: 'neha@email.com', phone: '+91 54321 09876', visits: '3 stays', spend: '₹36,000', status: 'Active', statusColor: 'bg-[#27c93f]/15 text-[#27c93f]', avatar: 'NK' }
                      ].map((g, idx) => (
                        <div key={idx} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_100px_80px_90px] gap-2 sm:gap-4 px-3 sm:px-4 py-3 border-b border-brand-navy-700/50 hover:bg-brand-navy-900/30 transition-colors cursor-pointer">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-full bg-brand-navy-700 flex items-center justify-center text-[9px] font-extrabold text-gray-300 shrink-0">{g.avatar}</div>
                            <div>
                              <div className="font-extrabold text-white text-[10px] sm:text-[11px]">{g.name}</div>
                              <div className="text-[8px] text-gray-500 sm:hidden">{g.phone}</div>
                            </div>
                          </div>
                          <div className="hidden sm:flex flex-col justify-center">
                            <div className="text-[10px] text-gray-300">{g.email}</div>
                            <div className="text-[9px] text-gray-500">{g.phone}</div>
                          </div>
                          <div className="hidden sm:flex items-center text-[10px] text-gray-300 font-semibold">{g.visits}</div>
                          <div className="hidden sm:flex items-center text-[10px] text-brand-orange-500 font-bold">{g.spend}</div>
                          <div className="flex items-center">
                            <span className={`px-2 py-0.5 rounded-full text-[8px] sm:text-[9px] font-bold ${g.statusColor}`}>{g.status}</span>
                            <span className="sm:hidden text-[9px] text-gray-500 ml-2">{g.visits} · {g.spend}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* ── TAB 4: Revenue Reports ── */}
                {dashboardTab === 4 && (
                  <div className="space-y-4 sm:space-y-6 animate-[fadeIn_0.3s_ease-out]">
                    <div className="flex justify-between items-center">
                      <h3 className="text-sm sm:text-base font-extrabold text-white">Revenue Overview</h3>
                      <span className="text-[9px] text-gray-400 font-bold bg-brand-navy-800 px-2.5 py-1 rounded-full border border-brand-navy-600">July 2026</span>
                    </div>

                    {/* Revenue KPI Cards */}
                    <div className="grid grid-cols-1 min-[400px]:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4">
                      {[
                        { label: 'Total Revenue', value: '₹8,42,000', change: '+18% vs June', icon: '↑', changeColor: 'text-[#27c93f]' },
                        { label: 'Direct Bookings', value: '₹5,64,000', change: '67% of total', icon: '★', changeColor: 'text-brand-orange-500' },
                        { label: 'OTA Commission Saved', value: '₹1,01,520', change: 'vs Booking.com avg', icon: '💰', changeColor: 'text-amber-400' }
                      ].map((kpi, i) => (
                        <div key={i} className="bg-brand-navy-800 rounded-xl p-3 sm:p-4 border border-brand-navy-600">
                          <span className="text-[8px] sm:text-[9px] text-gray-400 font-extrabold uppercase tracking-wider block">{kpi.label}</span>
                          <span className="text-lg sm:text-2xl font-black text-white mt-1 block">{kpi.value}</span>
                          <span className={`text-[8px] sm:text-[9px] font-bold mt-1 block ${kpi.changeColor}`}>{kpi.icon} {kpi.change}</span>
                        </div>
                      ))}
                    </div>

                    {/* Revenue Breakdown Bar Chart */}
                    <div className="bg-brand-navy-800 rounded-xl sm:rounded-2xl p-3 sm:p-4 border border-brand-navy-600 space-y-3">
                      <div className="flex justify-between items-center border-b border-brand-navy-600 pb-2">
                        <span className="text-[9px] sm:text-[10px] text-gray-400 font-extrabold uppercase tracking-wider">Revenue by Channel</span>
                      </div>
                      <div className="space-y-3">
                        {[
                          { channel: 'WhatsApp Direct', amount: '₹5,64,000', pct: 67, color: 'bg-brand-orange-500' },
                          { channel: 'Walk-in', amount: '₹1,68,400', pct: 20, color: 'bg-blue-500' },
                          { channel: 'OTA (MakeMyTrip)', amount: '₹67,360', pct: 8, color: 'bg-purple-500' },
                          { channel: 'OTA (Booking.com)', amount: '₹42,240', pct: 5, color: 'bg-pink-500' }
                        ].map((ch, idx) => (
                          <div key={idx} className="space-y-1.5">
                            <div className="flex justify-between text-[9px] sm:text-[10px]">
                              <span className="text-gray-300 font-semibold">{ch.channel}</span>
                              <span className="text-white font-bold">{ch.amount} <span className="text-gray-500">({ch.pct}%)</span></span>
                            </div>
                            <div className="h-2 sm:h-2.5 bg-brand-navy-900 rounded-full overflow-hidden">
                              <div className={`h-full rounded-full ${ch.color} transition-all duration-700`} style={{ width: `${ch.pct}%` }} />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

              </div>

            </div>
          </div>

        </div>
      </section>



      {/* ── SECTION 6: LIVE WHATSAPP CONVERSATION DEMO ── */}
      <section className="py-20 sm:py-24 bg-brand-orange-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
            
            {/* Left side text explanation */}
            <div className="lg:col-span-6 space-y-6 max-w-xl">
              <span className="text-xs font-bold text-brand-orange-600 uppercase tracking-widest">Real-Time Interaction</span>
              <h2 className="text-3xl sm:text-4xl font-extrabold text-brand-navy-900 tracking-tight leading-none">
                See Radha AI in Action
              </h2>
              <p className="text-sm sm:text-base text-brand-navy-600 leading-relaxed">
                Watch the chat simulator to see how Radha AI guides Sanjay through dates selection, answers pricing questions, and collects contact information to create a reservation.
              </p>

              {/* Floating trust badges in grid */}
              <div className="grid grid-cols-2 gap-4 pt-4">
                <div className="flex items-center gap-2 bg-white rounded-xl p-3 border border-brand-orange-100/50 shadow-sm text-xs font-bold text-brand-navy-900">
                  <span className="w-2.5 h-2.5 rounded-full bg-brand-orange-500 shrink-0" />
                  24/7 Availability
                </div>
                <div className="flex items-center gap-2 bg-white rounded-xl p-3 border border-brand-orange-100/50 shadow-sm text-xs font-bold text-brand-navy-900">
                  <span className="w-2.5 h-2.5 rounded-full bg-brand-orange-500 shrink-0" />
                  Instant Responses
                </div>
                <div className="flex items-center gap-2 bg-white rounded-xl p-3 border border-brand-orange-100/50 shadow-sm text-xs font-bold text-brand-navy-900">
                  <span className="w-2.5 h-2.5 rounded-full bg-brand-orange-500 shrink-0" />
                  Direct Bookings
                </div>
                <div className="flex items-center gap-2 bg-white rounded-xl p-3 border border-brand-orange-100/50 shadow-sm text-xs font-bold text-brand-navy-900">
                  <span className="w-2.5 h-2.5 rounded-full bg-brand-orange-500 shrink-0" />
                  Human Takeover Ready
                </div>
              </div>
            </div>

            {/* Right side WhatsApp conversation simulation container */}
            <div className="lg:col-span-6 flex justify-center">
              
              <div className="w-full max-w-[340px] bg-white rounded-3xl p-4 shadow-xl border border-brand-orange-100 flex flex-col justify-between h-[450px]">
                
                {/* Chat window Header */}
                <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-full bg-brand-navy-900 text-white flex items-center justify-center font-bold text-sm">R</div>
                    <div>
                      <div className="text-xs font-bold text-brand-navy-900">Radha AI Concierge</div>
                      <div className="text-[9px] text-[#27c93f] flex items-center gap-1 font-bold">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#27c93f] animate-pulse" />
                        Online
                      </div>
                    </div>
                  </div>
                  <span className="text-[9px] font-bold text-brand-navy-600 bg-brand-orange-50 px-2 py-0.5 rounded-full border border-brand-orange-100">SIMULATOR</span>
                </div>

                {/* Simulated messages area */}
                <div className="flex-1 overflow-y-auto py-4 space-y-3.5 text-[11px] leading-relaxed pr-1">
                  
                  {simMessages.slice(0, visibleCount).map((msg, i) => (
                    <div key={i} className={`flex ${msg.sender === 'guest' ? 'justify-end' : 'justify-start'}`}>
                      <div className={`p-3 rounded-2xl max-w-[85%] shadow-sm ${msg.sender === 'guest' ? 'bg-brand-orange-50 text-brand-navy-900 rounded-tr-none border border-brand-orange-100' : 'bg-[#f1f5f9] text-brand-navy-900 rounded-tl-none'}`}>
                        {msg.sender === 'bot' && <div className="font-extrabold text-brand-orange-600 text-[8px] mb-1">Radha AI</div>}
                        {msg.text}
                      </div>
                    </div>
                  ))}

                  {/* Typing indicator indicator bubble */}
                  {botTyping && (
                    <div className="flex justify-start">
                      <div className="bg-[#f1f5f9] text-gray-500 rounded-2xl rounded-tl-none p-3 max-w-[85%] shadow-sm flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-gray-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                        <span className="w-1.5 h-1.5 rounded-full bg-gray-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                        <span className="w-1.5 h-1.5 rounded-full bg-gray-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                      </div>
                    </div>
                  )}
                </div>

                {/* Input bar */}
                <div className="pt-2 border-t border-gray-100 flex items-center gap-2">
                  <div className="flex-1 bg-gray-50 border border-gray-200 rounded-full px-4 py-2 text-[10px] text-gray-400 select-none">
                    Typing simulation running...
                  </div>
                  <div className="w-8 h-8 rounded-full bg-brand-navy-900 flex items-center justify-center text-white shrink-0">
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4" />
                    </svg>
                  </div>
                </div>

              </div>

            </div>

          </div>
        </div>
      </section>

      {/* ── SECTION 4: Savings Calculator ── */}
      <section id="calculator" className="bg-brand-navy-900 py-20 sm:py-24 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          
          <div className="text-center max-w-3xl mx-auto mb-16">
            <span className="text-xs font-bold text-brand-orange-500 uppercase tracking-widest">ROI Assessment</span>
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight mt-2">
              See How Much You Could Save
            </h2>
            <p className="text-sm text-gray-300 mt-2">
              Estimate how much revenue stays in your hotel instead of going to OTA commissions.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 max-w-5xl mx-auto items-center">
            {/* Left column: inputs */}
            <div className="lg:col-span-6 bg-brand-navy-800 p-8 rounded-3xl border border-brand-navy-600 space-y-6">
              <h3 className="text-lg font-bold border-b border-brand-navy-600 pb-3">Savings Parameters</h3>
              
              {/* Parameter 1: Bookings */}
              <div className="space-y-2">
                <div className="flex justify-between text-xs font-semibold">
                  <span className="text-gray-400">Monthly Bookings</span>
                  <span className="text-brand-orange-500 font-bold">{calcBookings} bookings</span>
                </div>
                <input
                  type="range"
                  min="10"
                  max="1000"
                  step="10"
                  value={calcBookings}
                  onChange={(e) => setCalcBookings(parseInt(e.target.value))}
                  className="w-full h-1.5 bg-brand-navy-900 rounded-lg appearance-none cursor-pointer accent-brand-orange-500"
                />
              </div>

              {/* Parameter 2: Room Rate */}
              <div className="space-y-2">
                <div className="flex justify-between text-xs font-semibold">
                  <span className="text-gray-400">Average Room Rate</span>
                  <span className="text-brand-orange-500 font-bold">{formatINR(calcRate)} / night</span>
                </div>
                <input
                  type="range"
                  min="1000"
                  max="30000"
                  step="500"
                  value={calcRate}
                  onChange={(e) => setCalcRate(parseInt(e.target.value))}
                  className="w-full h-1.5 bg-brand-navy-900 rounded-lg appearance-none cursor-pointer accent-brand-orange-500"
                />
              </div>

              {/* Parameter 3: Commission Rate */}
              <div className="space-y-2">
                <div className="flex justify-between text-xs font-semibold">
                  <span className="text-gray-400">Typical OTA Commission %</span>
                  <span className="text-brand-orange-500 font-bold">{calcCommission}% commission</span>
                </div>
                <input
                  type="range"
                  min="5"
                  max="35"
                  step="1"
                  value={calcCommission}
                  onChange={(e) => setCalcCommission(parseInt(e.target.value))}
                  className="w-full h-1.5 bg-brand-navy-900 rounded-lg appearance-none cursor-pointer accent-brand-orange-500"
                />
              </div>
            </div>

            {/* Right column: output presentation cards */}
            <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              
              <div className="bg-brand-navy-800 rounded-2xl p-6 border border-brand-navy-600">
                <span className="text-[10px] text-gray-400 font-extrabold uppercase tracking-wider block">Monthly Commission Paid</span>
                <span className="text-2xl font-black text-red-400 mt-2 block">{formatINR(monthlyCommissionPaid)}</span>
                <span className="text-[9px] text-gray-500 mt-2 block">Lost revenue to third-party OTAs</span>
              </div>

              <div className="bg-brand-navy-800 rounded-2xl p-6 border border-brand-navy-600">
                <span className="text-[10px] text-gray-400 font-extrabold uppercase tracking-wider block">Monthly Savings With Direct Bookings</span>
                <span className="text-2xl font-black text-brand-orange-500 mt-2 block">{formatINR(potentialSavings)}</span>
                <span className="text-[9px] text-brand-orange-100/60 mt-2 block">Revenue kept inside your hotel</span>
              </div>

              <div className="sm:col-span-2 bg-gradient-to-br from-brand-orange-500/10 to-brand-orange-500/20 rounded-2xl p-6 border border-brand-orange-500/30 flex justify-between items-center">
                <div>
                  <span className="text-[10px] text-brand-orange-100 font-extrabold uppercase tracking-wider block">Annual Revenue Retained</span>
                  <span className="text-3xl font-black text-brand-orange-500 mt-1 block">{formatINR(annualCommissionPaid)}</span>
                </div>
                <span className="text-xs bg-brand-orange-500 text-white font-extrabold px-3 py-1.5 rounded-xl uppercase tracking-wider text-[9px] shadow-sm">
                  {annualCommissionPaid > 1000000 ? `${(annualCommissionPaid / 100000).toFixed(1)}L+ / year` : 'Save Now'}
                </span>
              </div>

            </div>
          </div>

        </div>
      </section>

      {/* ── ALTERNATING FEATURE SHOWCASES ── */}
      <section id="features" className="py-20 sm:py-24 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-20 sm:space-y-28">
          
          {/* Showcase 1: AI WhatsApp Conc */}
          <div className="flex flex-col lg:flex-row gap-12 lg:gap-20 items-center">
            <div className="flex-1 space-y-6">
              <span className="text-xs font-bold text-brand-orange-500 uppercase tracking-widest">Capabilities</span>
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-brand-navy-900 leading-none">
                Automated Guest Conversations
              </h2>
              <p className="text-sm sm:text-base text-brand-navy-600 leading-relaxed">
                Guests get instant, accurate answers in their native languages. Room availability, dining menus, pool hours, policies — all handled automatically without calling the front desk.
              </p>
              <div className="space-y-3">
                <div className="flex items-start gap-2.5 text-xs text-brand-navy-600 font-semibold">
                  <svg className="w-4.5 h-4.5 text-brand-orange-500 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                  <span>Support for 100+ guest languages automatically</span>
                </div>
                <div className="flex items-start gap-2.5 text-xs text-brand-navy-600 font-semibold">
                  <svg className="w-4.5 h-4.5 text-brand-orange-500 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                  <span>Checks live room inventory and updates availability instantly</span>
                </div>
              </div>
            </div>
            
            <div className="flex-1 flex justify-center w-full">
              {/* High-fidelity WhatsApp mock session */}
              <div className="w-full max-w-[340px] bg-white rounded-3xl p-5 shadow-xl border border-gray-100 space-y-4">
                <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                  <div className="w-8 h-8 rounded-full bg-brand-orange-50 flex items-center justify-center font-bold text-xs text-brand-orange-500">WA</div>
                  <div>
                    <div className="text-xs font-bold text-brand-navy-900">WhatsApp Webchat</div>
                    <div className="text-[9px] text-gray-400 font-semibold">Active Session</div>
                  </div>
                </div>
                <div className="space-y-3 text-[11px] leading-relaxed">
                  <div className="bg-gray-100 rounded-2xl rounded-tr-none p-3 max-w-[85%] ml-auto text-right">
                    Can we get fresh towels to Room 304, and is breakfast included?
                  </div>
                  <div className="bg-brand-orange-50 text-brand-navy-900 rounded-2xl rounded-tl-none p-3 max-w-[85%]">
                    <span className="font-extrabold text-brand-orange-500 block mb-1">Radha AI</span>
                    I&apos;ve requested housekeeping to deliver towels to Room 304 right away. 
                    <br/><br/>
                    Yes! Your booking includes complimentary buffet breakfast served from 7:00 AM to 10:30 AM in the restaurant.
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Showcase 2: Timeline planner */}
          <div className="flex flex-col lg:flex-row-reverse gap-12 lg:gap-20 items-center">
            <div className="flex-1 space-y-6">
              <span className="text-xs font-bold text-brand-orange-500 uppercase tracking-widest">Internal Operations</span>
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-brand-navy-900 leading-none">
                Visual Room Grid Timeline
              </h2>
              <p className="text-sm sm:text-base text-brand-navy-600 leading-relaxed">
                Empower your staff with an elegant timeline booking planner. Swap reservations, block rooms for maintenance, and monitor occupancy rates in real-time.
              </p>
              <div className="space-y-3">
                <div className="flex items-start gap-2.5 text-xs text-brand-navy-600 font-semibold">
                  <svg className="w-4.5 h-4.5 text-brand-orange-500 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                  <span>Gantt-style room timeline syncs with PMS</span>
                </div>
                <div className="flex items-start gap-2.5 text-xs text-brand-navy-600 font-semibold">
                  <svg className="w-4.5 h-4.5 text-brand-orange-500 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                  <span>Update bookings and block rooms directly in seconds</span>
                </div>
              </div>
            </div>

            <div className="flex-1 flex justify-center w-full">
              {/* Timeline mockup */}
              <div className="bg-white rounded-3xl p-5 shadow-xl w-full max-w-md border border-gray-100 space-y-4">
                <div className="flex justify-between items-center border-b border-gray-100 pb-2">
                  <span className="text-xs font-extrabold text-brand-navy-900">Room Timeline Planner</span>
                  <span className="text-[10px] text-brand-orange-600 font-bold bg-brand-orange-50 px-2.5 py-0.5 rounded-full border border-brand-orange-100">Live Sync</span>
                </div>
                <div className="grid grid-cols-[60px_1fr] gap-x-2 gap-y-3 text-[10px]">
                  <span className="text-gray-400 font-bold self-center">Deluxe 101</span>
                  <div className="bg-brand-orange-50 text-brand-orange-700 font-bold p-2.5 rounded-xl truncate border border-brand-orange-100/50">
                    Sharma (24 Jun - 26 Jun)
                  </div>
                  
                  <span className="text-gray-400 font-bold self-center">Deluxe 102</span>
                  <div className="bg-slate-50 text-gray-400 font-medium p-2.5 rounded-xl text-center border border-dashed border-gray-200">
                    Available
                  </div>

                  <span className="text-gray-400 font-bold self-center">Suite 201</span>
                  <div className="bg-brand-orange-50 text-brand-orange-700 font-bold p-2.5 rounded-xl truncate border border-brand-orange-100/50">
                    Gupta (24 Jun - 28 Jun)
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Showcase 3: Takeover */}
          <div className="flex flex-col lg:flex-row gap-12 lg:gap-20 items-center">
            <div className="flex-1 space-y-6">
              <span className="text-xs font-bold text-brand-orange-500 uppercase tracking-widest">Team Empowerment</span>
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-brand-navy-900 leading-none">
                Graceful Human Takeover
              </h2>
              <p className="text-sm sm:text-base text-brand-navy-600 leading-relaxed">
                When guest requests require human touch, staff claim the conversation in one click. Radha AI steps aside, handing off the entire conversation history and guest profile records.
              </p>
              <div className="space-y-3">
                <div className="flex items-start gap-2.5 text-xs text-brand-navy-600 font-semibold">
                  <svg className="w-4.5 h-4.5 text-brand-orange-500 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                  <span>Instant front-desk browser notification for human takeover</span>
                </div>
                <div className="flex items-start gap-2.5 text-xs text-brand-navy-600 font-semibold">
                  <svg className="w-4.5 h-4.5 text-brand-orange-500 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                  <span>Builds detailed profiles with guest conversation history</span>
                </div>
              </div>
            </div>

            <div className="flex-1 flex justify-center w-full">
              {/* Profile Card Mock */}
              <div className="bg-white rounded-3xl p-6 shadow-xl w-full max-w-sm border border-gray-100 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-brand-orange-50 flex items-center justify-center font-extrabold text-sm text-brand-orange-500 border border-brand-orange-100">AG</div>
                  <div>
                    <h4 className="text-xs font-extrabold text-brand-navy-900">Ananya Gupta</h4>
                    <span className="text-[9px] text-gray-400 font-bold uppercase tracking-wider">Room 101 • VIP Guest</span>
                  </div>
                </div>
                <div className="border-t border-gray-100 pt-3 space-y-2">
                  <span className="text-[9px] text-gray-400 font-bold uppercase tracking-wider block">Conversation Logs</span>
                  <div className="space-y-1.5 text-[10px]">
                    <div className="text-gray-500 font-semibold">10:14 AM — Guest requested check-in details</div>
                    <div className="text-[#27c93f] font-semibold">10:15 AM — Resolved by AI (Sent guide)</div>
                    <div className="text-gray-500 font-semibold">10:30 AM — Requested special menu</div>
                    <div className="text-brand-orange-500 font-semibold">10:31 AM — Escalated: Front desk took over</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

        </div>
      </section>

      {/* ── SECURITY & REVENUE STRIP ── */}
      <section className="bg-slate-50 py-16 border-y border-gray-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-4xl mx-auto">
            {/* Card 1 */}
            <div className="bg-white rounded-3xl p-8 border border-gray-200/60 shadow-sm hover:shadow-md transition-all duration-300">
              <div className="w-12 h-12 rounded-2xl bg-brand-orange-50 flex items-center justify-center text-brand-orange-500 mb-6 border border-brand-orange-100/50">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2m0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                </svg>
              </div>
              <h3 className="text-lg font-bold text-brand-navy-900 mb-2">Revenue & Analytics</h3>
              <p className="text-xs text-brand-navy-600 leading-relaxed">
                Access occupancy timelines, daily booking rates, commission savings logs, and AI deflection metrics directly from the manager dashboard.
              </p>
            </div>

            {/* Card 2 */}
            <div className="bg-white rounded-3xl p-8 border border-gray-200/60 shadow-sm hover:shadow-md transition-all duration-300">
              <div className="w-12 h-12 rounded-2xl bg-brand-orange-50 flex items-center justify-center text-brand-orange-500 mb-6 border border-brand-orange-100/50">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                </svg>
              </div>
              <h3 className="text-lg font-bold text-brand-navy-900 mb-2">Enterprise-Grade Security</h3>
              <p className="text-xs text-brand-navy-600 leading-relaxed">
                Multi-tenant database isolation, multi-factor authentication (MFA) support, secure sessions logs, and verified email verification workflows.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ── HOW IT WORKS SECTION ── */}
      <section id="how-it-works" className="py-20 sm:py-24 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          
          <div className="text-center max-w-2xl mx-auto mb-16">
            <span className="text-xs font-bold text-brand-orange-500 uppercase tracking-widest">Simple Activation</span>
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-brand-navy-900 mt-2">
              Ready in 15 Minutes
            </h2>
            <p className="text-sm text-brand-navy-600 mt-2">
              No technical setup required. Integrate seamlessly with your current hotel operations.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-12">
            {[
              { step: '01', title: 'Connect WhatsApp', desc: 'Link your WhatsApp Business phone number using simple Meta credentials. No complex developer setup required.' },
              { step: '02', title: 'Upload SOP Guidelines', desc: 'Upload your hotel SOPs, dinner menus, check-in policies, or FAQs as files or text. Radha AI syncs details instantly.' },
              { step: '03', title: 'Go Live & Automate', desc: 'The AI Concierge responds immediately. Staff are notified via browser dashboard notifications to claim complex requests.' },
            ].map((step, i) => (
              <div key={i} className="space-y-4">
                <div className="text-6xl font-black text-brand-orange-100 font-mono tracking-tight">{step.step}</div>
                <h3 className="text-lg font-extrabold text-brand-navy-900">{step.title}</h3>
                <p className="text-xs text-brand-navy-600 leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── TESTIMONIALS SECTION ── */}
      <section className="bg-slate-50 py-20 sm:py-24 border-t border-gray-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          
          <div className="text-center max-w-2xl mx-auto mb-16">
            <span className="text-xs font-bold text-brand-orange-500 uppercase tracking-widest">Proven Outcomes</span>
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-brand-navy-900 mt-2">
              Trusted by Hospitality Leaders
            </h2>
            <p className="text-sm text-brand-navy-600 mt-2">
              Hotels reducing front desk workload and driving commission-free revenue.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {[
              { quote: 'Radha AI handles 80% of our WhatsApp inquiries automatically. Our front desk now focuses on greeting guests in person.', name: 'Vikram Sharma', role: 'GM, The Heritage Palace Hotel' },
              { quote: 'Setup took 15 minutes. Within the first week, we saw a 30% reduction in booking drop-offs and direct commission savings.', name: 'Priya Mehta', role: 'Owner, Seaside Resort Goa' },
              { quote: 'The room timeline is brilliant. We can see all occupancy at a glance, drag to allocate rooms, and chat in real time.', name: 'Rahul Kapoor', role: 'Front Desk Manager' },
            ].map((testimonial, i) => (
              <div key={i} className="bg-white rounded-3xl p-8 space-y-6 shadow-sm border border-gray-200/60 hover:-translate-y-1 transition-all duration-300">
                <div className="flex gap-1">
                  {[...Array(5)].map((_, j) => (
                    <svg key={j} className="w-4.5 h-4.5 text-yellow-400 fill-current" viewBox="0 0 20 20">
                      <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                    </svg>
                  ))}
                </div>
                <p className="text-xs text-brand-navy-600 leading-relaxed italic">&ldquo;{testimonial.quote}&rdquo;</p>
                <div className="pt-4 border-t border-gray-100">
                  <div className="font-extrabold text-xs text-brand-navy-900">{testimonial.name}</div>
                  <div className="text-[9px] text-gray-400 font-bold mt-0.5">{testimonial.role}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── PRICING SECTION ── */}
      <section id="pricing" className="bg-white py-20 sm:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          
          <div className="text-center max-w-2xl mx-auto mb-16">
            <span className="text-xs font-bold text-brand-orange-500 uppercase tracking-widest">Transparent Value</span>
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-brand-navy-900 mt-2">Transparent Pricing Plans</h2>
            <p className="text-sm text-brand-navy-600 mt-2">No setup fees. No lock-in contracts. Cancel anytime.</p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-stretch max-w-5xl mx-auto">
            {[
              { name: 'Starter', price: '₹4,999', period: '/month', desc: 'Perfect for boutique hotels & guest houses', features: ['Up to 500 AI conversations/mo', '2 staff accounts', 'WhatsApp integration', 'Booking calendar', 'Basic analytics', 'Email support'], cta: 'Get Started', popular: false },
              { name: 'Professional', price: '₹12,999', period: '/month', desc: 'For growing properties with active messaging', features: ['Unlimited AI conversations', '10 staff accounts', 'WhatsApp + webchat', 'Advanced booking calendar', 'Full analytics & reports', 'Knowledge base (50MB)', 'Priority support', 'Custom AI persona'], cta: 'Start Free Trial', popular: true },
              { name: 'Enterprise', price: 'Custom', period: '', desc: 'For hotel chains & large resort properties', features: ['Everything in Pro', 'Unlimited staff accounts', 'Multi-property support', 'Custom integrations', 'Dedicated account manager', 'SLA guarantee', 'On-site training'], cta: 'Contact Sales', popular: false },
            ].map((plan, i) => (
              <div key={i} className={`bg-white rounded-3xl p-8 flex flex-col justify-between transition-all duration-300 ${plan.popular ? 'border-2 border-brand-orange-500 shadow-xl scale-105 z-10 relative' : 'border border-gray-200 hover:shadow-md'}`}>
                <div>
                  {plan.popular && (
                    <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-brand-orange-500 text-white text-[9px] font-extrabold uppercase tracking-widest px-3.5 py-1 rounded-full shadow-md">
                      Most Popular
                    </div>
                  )}
                  <div className="text-xs font-bold text-brand-orange-600 uppercase tracking-widest">{plan.name}</div>
                  <div className="mt-4 flex items-baseline gap-1">
                    <span className="text-3xl sm:text-4xl font-black text-brand-navy-900">{plan.price}</span>
                    <span className="text-xs text-gray-500 font-semibold">{plan.period}</span>
                  </div>
                  <p className="text-[11px] text-gray-500 mt-2 leading-relaxed">{plan.desc}</p>
                  
                  <ul className="mt-8 space-y-3.5">
                    {plan.features.map((f, j) => (
                      <li key={j} className="flex gap-2.5 text-xs text-brand-navy-600 font-semibold items-start">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" className="text-brand-orange-500 shrink-0 mt-0.5">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="pt-8">
                  <Link href="/onboarding" className={`w-full font-bold py-3.5 px-4 rounded-xl text-xs block text-center transition-all duration-200 ${plan.popular ? 'bg-brand-orange-500 hover:bg-brand-orange-600 text-white shadow-md shadow-brand-orange-500/10' : 'bg-gray-50 hover:bg-gray-100 text-brand-navy-900 border border-gray-200'}`}>
                    {plan.cta}
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── FAQ SECTION ── */}
      <section className="bg-slate-50 py-20 sm:py-24 border-t border-gray-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mx-auto">
            <h2 className="text-center text-3xl font-extrabold tracking-tight text-brand-navy-900 mb-12">Frequently Asked Questions</h2>
            <div className="space-y-4">
              {[
                { q: 'Do I need a developer to set up Radha AI?', a: 'No. Our onboarding wizard guides you through every step — WhatsApp connection, knowledge base upload, and staff setup — in under 15 minutes.' },
                { q: 'Which WhatsApp account do I need?', a: 'You need a WhatsApp Business account registered with Meta. We support the WhatsApp Cloud API (free tier available for small volumes).' },
                { q: 'Can the AI handle bookings directly?', a: 'Yes. Radha AI can check availability, create booking requests, and confirm reservations. All bookings appear in your dashboard calendar in real time.' },
                { q: 'What languages does the AI support?', a: 'Radha AI uses Google Gemini and OpenAI models that support 100+ languages. It responds in the same language the guest writes in.' },
                { q: 'Can my staff take over a conversation from the AI?', a: 'Absolutely. Any staff member can take over a conversation in one click from the browser dashboard. The AI steps aside immediately and your staff continues the chat.' },
              ].map((item, i) => (
                <FAQItem key={i} q={item.q} a={item.a} />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── CTA / BOOK A DEMO SECTION ── */}
      <section className="relative overflow-hidden py-20 sm:py-24 bg-white text-center border-t border-gray-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mx-auto space-y-6">
            <h2 className="text-4xl md:text-5xl font-extrabold tracking-tight text-brand-navy-900 leading-none">
              Ready to Automate Guest Services?
            </h2>
            <p className="text-sm md:text-base text-brand-navy-600 max-w-md mx-auto leading-relaxed">
              Start your free trial today. Increase direct bookings and satisfy guests 24/7. No setup fees, cancel anytime.
            </p>
            <div className="pt-4 flex justify-center">
              <Link href="/onboarding" className="bg-brand-orange-500 hover:bg-brand-orange-600 text-white font-semibold px-8 py-4 rounded-2xl transition-all duration-200 flex items-center gap-2 hover:-translate-y-0.5 hover:shadow-lg text-sm md:text-base w-full sm:w-auto justify-center min-h-[56px] shadow-md shadow-brand-orange-500/10">
                Get Started Free
                <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
                </svg>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ── FOOTER SECTION ── */}
      <footer className="border-t border-gray-100 py-12 text-center bg-slate-50 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center justify-center gap-2 mb-6">
            <div className="w-8 h-8 rounded-lg bg-brand-orange-500 flex items-center justify-center">
              <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="#fff" strokeWidth="2.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25s-7.5-4.108-7.5-11.25a7.5 7.5 0 1115 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 13.5a3 3 0 100-6 3 3 0 000 6z" />
              </svg>
            </div>
            <span className="font-extrabold text-sm text-brand-navy-900 tracking-tight">Radha AI</span>
          </div>
          <div className="flex flex-wrap justify-center gap-x-8 gap-y-3 mb-6">
            {[
              ['Privacy Policy', '#'],
              ['Terms of Service', '#'],
              ['Contact Support', 'mailto:hello@radhaai.com'],
              ['Sign In', '/login']
            ].map(([label, href]) => (
              <a key={label} href={href} className="text-xs font-bold text-gray-500 hover:text-brand-orange-500 transition-colors">
                {label}
              </a>
            ))}
          </div>
          <p className="text-[10px] text-gray-400 font-extrabold uppercase tracking-wider">© 2026 Radha AI. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}

function FAQItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`p-6 rounded-3xl mb-4 transition-all duration-300 ${open ? 'bg-brand-orange-50/50 border border-brand-orange-100' : 'bg-white hover:bg-slate-50 border border-gray-200/60'}`}>
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex justify-between items-center text-left focus:outline-none group"
      >
        <span className="text-sm sm:text-base font-extrabold text-brand-navy-900 group-hover:text-brand-orange-500 transition-colors">{q}</span>
        <span className={`text-brand-orange-500 text-xl font-bold transition-transform duration-200 ${open ? 'rotate-45' : 'rotate-0'}`}>
          +
        </span>
      </button>
      <div className={`grid transition-all duration-300 ease-in-out ${open ? 'grid-rows-[1fr] opacity-100 mt-4' : 'grid-rows-[0fr] opacity-0'}`}>
        <div className="overflow-hidden">
          <p className="text-xs text-brand-navy-600 leading-relaxed">
            {a}
          </p>
        </div>
      </div>
    </div>
  );
}
