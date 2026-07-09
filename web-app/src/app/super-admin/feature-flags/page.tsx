'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import StatusBadge from '@/components/ui/StatusBadge';
import {
  Flag, Search, RefreshCw, Loader2, Plus, X, ToggleLeft,
  ToggleRight, Globe, Hotel, Filter
} from 'lucide-react';

interface FeatureFlag {
  key: string; name: string; description: string; category: string;
  is_global: boolean; default_enabled: boolean; requires_plan: string | null;
  override_count: number;
}

interface HotelOverride {
  id: string; hotel_id: string; feature_key: string; enabled: boolean;
}

const CATEGORIES = ['general', 'ai', 'crm', 'payments', 'ota', 'whatsapp', 'campaigns', 'revenue', 'integration'];

export default function FeatureFlagsPage() {
  const [flags, setFlags] = useState<FeatureFlag[]>([]);
  const [overrides, setOverrides] = useState<HotelOverride[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [createKey, setCreateKey] = useState('');
  const [createName, setCreateName] = useState('');
  const [createDesc, setCreateDesc] = useState('');
  const [createCategory, setCreateCategory] = useState('general');

  const fetchFlags = useCallback(async () => {
    try {
      const params = categoryFilter ? `?category=${categoryFilter}` : '';
      const res = await fetch(`/api/super-admin/feature-flags${params}`);
      const data = await res.json();
      if (data.success) { setFlags(data.flags); setOverrides(data.overrides || []); }
    } catch (err) { console.error('[FeatureFlags]', err); }
    finally { setLoading(false); }
  }, [categoryFilter]);

  useEffect(() => { fetchFlags(); }, [fetchFlags]);

  const handleAction = async (action: string, payload: any) => {
    try {
      const res = await fetch('/api/super-admin/feature-flags', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...payload }),
      });
      const data = await res.json();
      if (data.success) fetchFlags();
    } catch (err) { console.error(err); }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Feature Flags</h1>
          <p className="text-xs text-neutral-500 mt-0.5">Control feature availability across the platform</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={fetchFlags} className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-2 hover:bg-neutral-50 dark:hover:bg-neutral-900">
            <RefreshCw className="h-4 w-4" />
          </button>
          <button onClick={() => setShowCreate(true)} className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2 text-xs font-semibold flex items-center gap-1.5">
            <Plus className="h-3.5 w-3.5" /> New Flag
          </button>
        </div>
      </div>

      <div className="flex gap-2 bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-4">
        <Filter className="h-4 w-4 text-neutral-400 mt-0.5" />
        <select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}
          className="bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-1.5 focus:outline-none">
          <option value="">All Categories</option>
          {CATEGORIES.map(c => <option key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</option>)}
        </select>
        <span className="text-xs text-neutral-400 self-center">{flags.length} flags</span>
      </div>

      {loading ? (
        <div className="flex h-48 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-neutral-400" /></div>
      ) : (
        <div className="space-y-2">
          {flags.map((flag) => (
            <div key={flag.key} className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 shadow-xs flex items-center justify-between">
              <div className="flex items-start gap-3 flex-1">
                <Flag className="h-5 w-5 text-neutral-400 mt-0.5" />
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-neutral-900 dark:text-white">{flag.name}</span>
                    <code className="text-[10px] font-mono bg-neutral-100 dark:bg-neutral-900 px-1.5 py-0.5 rounded">{flag.key}</code>
                    {flag.is_global && <Globe className="h-3 w-3 text-blue-400" title="Global" />}
                    {flag.override_count > 0 && <span className="text-[10px] text-neutral-400">{flag.override_count} overrides</span>}
                  </div>
                  <p className="text-xs text-neutral-500 mt-0.5">{flag.description}</p>
                  <div className="flex items-center gap-2 mt-1.5">
                    <span className="text-[10px] rounded-full bg-neutral-100 dark:bg-neutral-900 px-2 py-0.5 font-medium">{flag.category}</span>
                    {flag.requires_plan && <span className="text-[10px] text-neutral-400">Plan: {flag.requires_plan}</span>}
                    <span className="text-[10px] text-neutral-400">Default: {flag.default_enabled ? 'ON' : 'OFF'}</span>
                  </div>
                </div>
              </div>
              <button
                onClick={() => handleAction('toggle-global', { key: flag.key, enabled: !flag.default_enabled })}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${flag.default_enabled ? 'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300' : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-900'}`}>
                {flag.default_enabled ? <ToggleRight className="h-4 w-4" /> : <ToggleLeft className="h-4 w-4" />}
                {flag.default_enabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>
          ))}
        </div>
      )}

      <AnimatePresence>{showCreate && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm"
          onClick={() => setShowCreate(false)}>
          <motion.div initial={{ scale: 0.95 }} animate={{ scale: 1 }} exit={{ scale: 0.95 }}
            className="bg-white dark:bg-neutral-950 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-6 w-full max-w-lg mx-4 shadow-xl"
            onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold">Create Feature Flag</h3>
              <button onClick={() => setShowCreate(false)} className="p-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-900"><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-semibold text-neutral-400 uppercase block mb-1">Key</label>
                <input type="text" value={createKey} onChange={e => setCreateKey(e.target.value)} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm font-mono" placeholder="feature_key_name" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-neutral-400 uppercase block mb-1">Name</label>
                <input type="text" value={createName} onChange={e => setCreateName(e.target.value)} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm" placeholder="Feature Name" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-neutral-400 uppercase block mb-1">Description</label>
                <textarea rows={2} value={createDesc} onChange={e => setCreateDesc(e.target.value)} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm" />
              </div>
              <div className="flex gap-2">
                <div className="flex-1">
                  <label className="text-[11px] font-semibold text-neutral-400 uppercase block mb-1">Category</label>
                  <select value={createCategory} onChange={e => setCreateCategory(e.target.value)} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm">
                    {CATEGORIES.map(c => <option key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</option>)}
                  </select>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-6">
              <button onClick={() => setShowCreate(false)} className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-4 py-2 text-xs font-semibold">Cancel</button>
              <button onClick={() => {
                if (createKey && createName) {
                  handleAction('create', { key: createKey, name: createName, description: createDesc, category: createCategory });
                  setShowCreate(false);
                  setCreateKey(''); setCreateName(''); setCreateDesc('');
                }
              }} className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-semibold">
                Create Flag
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}</AnimatePresence>
    </div>
  );
}
