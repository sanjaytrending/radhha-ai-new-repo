'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { LayoutTemplate, Plus, Loader2, Search, RefreshCw } from 'lucide-react';
import StatusBadge from '@/components/ui/StatusBadge';

interface WorkflowTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  steps: any[];
  icon?: string;
}

const presetTemplates: WorkflowTemplate[] = [
  { id: 'guest-welcome', name: 'Guest Welcome', description: 'Send welcome message, schedule housekeeping, and notify staff', category: 'guest-journey', steps: [] },
  { id: 'booking-confirmation', name: 'Booking Confirmation', description: 'Confirm booking, send invoice, and update CRM', category: 'bookings', steps: [] },
  { id: 'checkout-process', name: 'Checkout Process', description: 'Process checkout, request feedback, and clean room', category: 'operations', steps: [] },
  { id: 'complaint-escalation', name: 'Complaint Escalation', description: 'Log complaint, notify manager, and follow up', category: 'service', steps: [] },
  { id: 'maintenance-request', name: 'Maintenance Request', description: 'Log issue, assign technician, and notify guest', category: 'operations', steps: [] },
  { id: 'review-request', name: 'Review Request', description: 'Send post-stay review link via email and WhatsApp', category: 'marketing', steps: [] },
  { id: 'vip-treatment', name: 'VIP Treatment', description: 'Prepare room, notify staff, arrange amenities', category: 'guest-journey', steps: [] },
  { id: 'late-checkout', name: 'Late Checkout', description: 'Request approval, update system, charge fee', category: 'bookings', steps: [] },
  { id: 'housekeeping-schedule', name: 'Housekeeping Schedule', description: 'Auto-assign housekeeping based on checkout/check-in', category: 'operations', steps: [] },
];

export default function TemplatesPage() {
  const { data: session } = useSession();
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

  const filtered = presetTemplates.filter(t =>
    t.name.toLowerCase().includes(search.toLowerCase()) &&
    (!categoryFilter || t.category === categoryFilter)
  );

  const categories = [...new Set(presetTemplates.map(t => t.category))];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Workflow Templates</h1>
          <p className="text-xs text-neutral-500 mt-1">Pre-built automation templates to get started quickly</p>
        </div>
      </div>

      <div className="flex items-center gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400" />
          <input type="text" placeholder="Search templates..." value={search} onChange={e => setSearch(e.target.value)} className="w-full rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 pl-10 pr-4 py-2.5 text-sm" />
        </div>
        <select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)} className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-4 py-2.5 text-sm">
          <option value="">All Categories</option>
          {categories.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map(template => (
          <div
            key={template.id}
            className="p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all cursor-pointer"
            onClick={() => router.push(`/dashboard/automation/workflows/editor?template=${template.id}`)}
          >
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-xl bg-neutral-100 dark:bg-neutral-900 flex items-center justify-center">
                <LayoutTemplate className="h-5 w-5 text-neutral-500" />
              </div>
              <div>
                <h3 className="font-bold text-sm">{template.name}</h3>
                <span className="text-[10px] text-neutral-400 uppercase font-mono">{template.category}</span>
              </div>
            </div>
            <p className="text-xs text-neutral-500">{template.description}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
