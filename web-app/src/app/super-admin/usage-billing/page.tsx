'use client';

import React, { useState, useEffect } from 'react';
import {
  RefreshCw,
  Clock,
  DollarSign,
  Zap,
  MessageSquare,
  HardDrive,
  Globe,
  Code2,
  Loader2,
  TrendingUp,
  Building,
} from 'lucide-react';

interface UsageSummary {
  ai_tokens_cost: string;
  whatsapp_cost: string;
  storage_cost: string;
  api_calls_cost: string;
  ota_cost: string;
  sms_cost: string;
  email_cost: string;
  grand_total: string;
}

interface PerHotel {
  hotel_id: string;
  hotel_name: string;
  ai_tokens_cost: string;
  whatsapp_cost: string;
  storage_cost: string;
  api_calls_cost: string;
  ota_cost: string;
  total_cost: string;
}

interface Breakdown {
  category: string;
  total_usage: string;
  total_cost: string;
  hotel_count: number;
}

export default function UsageBilling() {
  const [summary, setSummary] = useState<UsageSummary | null>(null);
  const [perHotel, setPerHotel] = useState<PerHotel[]>([]);
  const [breakdown, setBreakdown] = useState<Breakdown[]>([]);
  const [loading, setLoading] = useState(true);
  const [periodStart, setPeriodStart] = useState(() => {
    const d = new Date(); d.setDate(1);
    return d.toISOString().slice(0, 10);
  });
  const [periodEnd, setPeriodEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [drillDownHotel, setDrillDownHotel] = useState<string | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());

  const fetchUsage = async () => {
    try {
      const params = new URLSearchParams();
      params.set('period_start', periodStart);
      params.set('period_end', periodEnd);
      if (drillDownHotel) params.set('hotel_id', drillDownHotel);
      const res = await fetch(`/api/super-admin/usage-billing?${params.toString()}`);
      if (!res.ok) throw new Error('Failed to fetch usage billing');
      const data = await res.json();
      setSummary(data.summary);
      setPerHotel(data.perHotel);
      setBreakdown(data.breakdown);
      setLastRefreshed(new Date());
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsage();
  }, [periodStart, periodEnd, drillDownHotel]);

  const categoryIcon = (cat: string) => {
    const map: Record<string, { icon: any; label: string; color: string }> = {
      ai_tokens: { icon: Zap, label: 'AI Tokens', color: 'text-cyan-600 dark:text-cyan-400' },
      whatsapp: { icon: MessageSquare, label: 'WhatsApp', color: 'text-teal-600 dark:text-teal-400' },
      storage: { icon: HardDrive, label: 'Storage', color: 'text-yellow-600 dark:text-yellow-400' },
      api_calls: { icon: Code2, label: 'API Calls', color: 'text-indigo-600 dark:text-indigo-400' },
      ota: { icon: Globe, label: 'OTA', color: 'text-orange-600 dark:text-orange-400' },
      sms: { icon: MessageSquare, label: 'SMS', color: 'text-blue-600 dark:text-blue-400' },
      email: { icon: MessageSquare, label: 'Email', color: 'text-green-600 dark:text-green-400' },
    };
    return map[cat] || { icon: DollarSign, label: cat, color: 'text-neutral-600' };
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Usage-Based Billing</h2>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Track consumption costs across AI, WhatsApp, storage, API, and OTA services.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={periodStart}
              onChange={(e) => setPeriodStart(e.target.value)}
              className="border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-1.5 text-xs bg-white dark:bg-neutral-900"
            />
            <span className="text-xs text-neutral-400">to</span>
            <input
              type="date"
              value={periodEnd}
              onChange={(e) => setPeriodEnd(e.target.value)}
              className="border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-1.5 text-xs bg-white dark:bg-neutral-900"
            />
          </div>
          <span className="flex items-center gap-1.5 text-xs text-neutral-400 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 px-3 py-1.5 rounded-lg shadow-2xs font-medium">
            <Clock className="h-3.5 w-3.5" />
            Updated {lastRefreshed.toLocaleTimeString()}
          </span>
          <button
            onClick={fetchUsage}
            className="flex items-center gap-2 bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 rounded-xl px-4 py-2 text-sm font-semibold hover:opacity-90 transition-all shadow-xs"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex h-[40vh] items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-neutral-400" />
        </div>
      ) : summary ? (
        <>
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-neutral-400">Total Usage Cost</span>
                <p className="text-4xl font-extrabold tracking-tight mt-2 text-neutral-900 dark:text-white">
                  ₹{parseFloat(summary.grand_total).toLocaleString()}
                </p>
              </div>
              <div className="bg-neutral-50 dark:bg-neutral-800 p-4 rounded-2xl">
                <DollarSign className="h-8 w-8 text-neutral-400" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { cat: 'ai_tokens', cost: summary.ai_tokens_cost },
              { cat: 'whatsapp', cost: summary.whatsapp_cost },
              { cat: 'storage', cost: summary.storage_cost },
              { cat: 'api_calls', cost: summary.api_calls_cost },
              { cat: 'ota', cost: summary.ota_cost },
              { cat: 'sms', cost: summary.sms_cost },
              { cat: 'email', cost: summary.email_cost },
            ].filter(item => parseFloat(item.cost) > 0).map((item) => {
              const meta = categoryIcon(item.cat);
              const Icon = meta.icon;
              return (
                <div key={item.cat} className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-neutral-400">{meta.label}</p>
                    <Icon className={`h-4 w-4 ${meta.color}`} />
                  </div>
                  <p className={`text-xl font-bold tracking-tight mt-1.5 ${meta.color}`}>
                    ₹{parseFloat(item.cost).toLocaleString()}
                  </p>
                </div>
              );
            })}
          </div>

          <section className="space-y-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-neutral-400">
              {drillDownHotel ? 'Hotel Drill-Down Details' : 'Top Hotels by Usage'}
              {drillDownHotel && (
                <button
                  onClick={() => setDrillDownHotel(null)}
                  className="ml-3 text-xs font-semibold text-blue-600 hover:text-blue-700"
                >
                  Clear filter
                </button>
              )}
            </h3>

            <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/50 text-xs font-bold text-neutral-500 uppercase">
                      <th className="px-6 py-4">Hotel</th>
                      <th className="px-6 py-4">AI Tokens</th>
                      <th className="px-6 py-4">WhatsApp</th>
                      <th className="px-6 py-4">Storage</th>
                      <th className="px-6 py-4">API Calls</th>
                      <th className="px-6 py-4">OTA</th>
                      <th className="px-6 py-4">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80 text-sm">
                    {perHotel.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="text-center py-10 text-neutral-400">No usage records for this period.</td>
                      </tr>
                    ) : (
                      perHotel.map((h) => (
                        <tr
                          key={h.hotel_id}
                          className="hover:bg-neutral-50/40 dark:hover:bg-neutral-850/40 transition-colors cursor-pointer"
                          onClick={() => setDrillDownHotel(drillDownHotel === h.hotel_id ? null : h.hotel_id)}
                        >
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-2">
                              <Building className="h-4 w-4 text-neutral-400" />
                              <span className="font-semibold text-neutral-900 dark:text-white">{h.hotel_name}</span>
                            </div>
                          </td>
                          <td className="px-6 py-4 text-xs font-mono">₹{parseFloat(h.ai_tokens_cost).toLocaleString()}</td>
                          <td className="px-6 py-4 text-xs font-mono">₹{parseFloat(h.whatsapp_cost).toLocaleString()}</td>
                          <td className="px-6 py-4 text-xs font-mono">₹{parseFloat(h.storage_cost).toLocaleString()}</td>
                          <td className="px-6 py-4 text-xs font-mono">₹{parseFloat(h.api_calls_cost).toLocaleString()}</td>
                          <td className="px-6 py-4 text-xs font-mono">₹{parseFloat(h.ota_cost).toLocaleString()}</td>
                          <td className="px-6 py-4 font-bold text-neutral-900 dark:text-white">₹{parseFloat(h.total_cost).toLocaleString()}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
