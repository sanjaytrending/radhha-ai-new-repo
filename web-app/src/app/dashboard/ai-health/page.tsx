'use client';

import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  Cpu,
  Clock,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  DollarSign,
  Hash,
  Layers,
  ListOrdered
} from 'lucide-react';

interface AIHealthData {
  activeProvider: string;
  providerPriority: string[];
  responseTime: number;
  lastSuccess: string | null;
  lastFailure: string | null;
  dailyRequests: number;
  dailyTokens: number;
  dailyCost: number;
  errorRate: number;
  fallbackCount: number;
}

export default function AIHealthDashboard() {
  const [data, setData] = useState<AIHealthData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  async function fetchAIHealth() {
    try {
      setRefreshing(true);
      const res = await fetch('/api/dashboard/ai-health');
      const json = await res.json();
      if (json.success) {
        setData(json.data);
      }
    } catch (err) {
      console.error('Failed to load AI health data:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    fetchAIHealth();
    // Auto refresh every 30 seconds
    const interval = setInterval(fetchAIHealth, 30000);
    return () => clearInterval(interval);
  }, []);

  const formatCost = (usd: number) => {
    // Convert to INR approx (e.g. 1 USD = 83 INR)
    const inr = usd * 83;
    if (inr < 0.01) {
      return `₹${inr.toFixed(4)}`;
    }
    return `₹${inr.toFixed(2)}`;
  };

  const getProviderLogoColor = (provider: string) => {
    switch (provider.toLowerCase()) {
      case 'groq':
        return 'text-orange-400 bg-orange-950/30 border-orange-900/50';
      case 'gemini':
        return 'text-blue-400 bg-blue-950/30 border-blue-900/50';
      case 'openai':
        return 'text-emerald-400 bg-emerald-950/30 border-emerald-900/50';
      case 'grok':
      case 'xai':
        return 'text-purple-400 bg-purple-950/30 border-purple-900/50';
      default:
        return 'text-zinc-400 bg-zinc-950/30 border-zinc-900/50';
    }
  };

  if (loading) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <RefreshCw className="h-8 w-8 animate-spin text-zinc-400" />
          <span className="text-sm text-zinc-500 font-mono">Querying AI health monitors...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 text-zinc-100 p-1">
      {/* Header Row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-zinc-900 pb-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2.5">
            <Activity className="h-5.5 w-5.5 text-indigo-400" />
            AI Operations & Health
          </h1>
          <p className="text-xs text-zinc-500 mt-1">Real-time status monitoring, response durations, LLM token logging, and fallback analytics.</p>
        </div>

        <button
          onClick={fetchAIHealth}
          disabled={refreshing}
          className="self-start sm:self-center flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950 hover:bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-300 hover:text-white transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Refreshing...' : 'Live Refresh'}
        </button>
      </div>

      {data && (
        <div className="space-y-6">
          {/* Main Indicators Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">

            {/* Active Provider Card */}
            <motion.div
              whileHover={{ y: -2 }}
              className="bg-zinc-950 border border-zinc-800/80 rounded-xl p-5 shadow-lg space-y-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Active LLM Provider</span>
                <Cpu className="h-4.5 w-4.5 text-zinc-500" />
              </div>
              <div className="flex items-baseline gap-3">
                <span className="text-2xl font-black tracking-tight text-white capitalize">
                  {data.activeProvider}
                </span>
                <span className="text-[10px] bg-zinc-900 text-zinc-400 px-2 py-0.5 rounded font-mono border border-zinc-800">
                  Primary
                </span>
              </div>
              <div className="pt-2 border-t border-zinc-900 flex items-center gap-2 text-xs text-zinc-400">
                <span className="text-[10px] text-zinc-500 font-semibold uppercase">Fallback order:</span>
                <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
                  {data.providerPriority.map((prov, i) => (
                    <span
                      key={prov}
                      className={`text-[9px] px-1.5 py-0.5 rounded font-bold uppercase border ${getProviderLogoColor(prov)}`}
                    >
                      {prov}
                    </span>
                  ))}
                </div>
              </div>
            </motion.div>

            {/* Response Time Card */}
            <motion.div
              whileHover={{ y: -2 }}
              className="bg-zinc-950 border border-zinc-800/80 rounded-xl p-5 shadow-lg space-y-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Avg Response Time</span>
                <Clock className="h-4.5 w-4.5 text-zinc-500" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-black tracking-tight text-white font-mono">
                  {data.responseTime > 0 ? `${(data.responseTime / 1000).toFixed(2)}s` : 'N/A'}
                </span>
                <span className="text-xs text-zinc-500 font-mono">({data.responseTime}ms)</span>
              </div>
              <div className="pt-2 border-t border-zinc-900 text-[10px] text-zinc-500 flex items-center gap-1">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Updated live based on last 24h prompts.
              </div>
            </motion.div>

            {/* Error Rate Card */}
            <motion.div
              whileHover={{ y: -2 }}
              className="bg-zinc-950 border border-zinc-800/80 rounded-xl p-5 shadow-lg space-y-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Error Rate (24h)</span>
                <AlertTriangle className={`h-4.5 w-4.5 ${data.errorRate > 5 ? 'text-rose-400' : 'text-zinc-500'}`} />
              </div>
              <div className="flex items-baseline gap-2">
                <span className={`text-2xl font-black tracking-tight font-mono ${data.errorRate > 5 ? 'text-rose-400' : 'text-white'}`}>
                  {data.errorRate}%
                </span>
                <span className="text-xs text-zinc-500">of total requests</span>
              </div>
              <div className="w-full bg-zinc-900 rounded-full h-1.5">
                <div
                  className={`h-1.5 rounded-full ${data.errorRate > 10 ? 'bg-rose-500' : (data.errorRate > 2 ? 'bg-amber-500' : 'bg-emerald-500')}`}
                  style={{ width: `${Math.max(2, Math.min(100, data.errorRate))}%` }}
                />
              </div>
            </motion.div>

          </div>

          {/* Core Telemetry Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

            {/* Usage Statistics */}
            <div className="bg-zinc-950 border border-zinc-800/80 rounded-xl p-6 space-y-4">
              <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <Layers className="h-4 w-4 text-indigo-400" />
                Usage & Token Telemetry (24h)
              </h3>

              <div className="divide-y divide-zinc-900">
                <div className="flex items-center justify-between py-3">
                  <span className="text-xs text-zinc-400 flex items-center gap-1.5">
                    <Hash className="h-3.5 w-3.5 text-zinc-500" />
                    Total API Requests
                  </span>
                  <span className="text-sm font-bold font-mono text-white">{data.dailyRequests}</span>
                </div>
                <div className="flex items-center justify-between py-3">
                  <span className="text-xs text-zinc-400 flex items-center gap-1.5">
                    <ListOrdered className="h-3.5 w-3.5 text-zinc-500" />
                    Total Tokens Consumed
                  </span>
                  <span className="text-sm font-bold font-mono text-white">{data.dailyTokens.toLocaleString()}</span>
                </div>
                <div className="flex items-center justify-between py-3">
                  <span className="text-xs text-zinc-400 flex items-center gap-1.5">
                    <DollarSign className="h-3.5 w-3.5 text-zinc-500" />
                    Total Cost (Estimated)
                  </span>
                  <span className="text-sm font-bold font-mono text-emerald-400">{formatCost(data.dailyCost)}</span>
                </div>
                <div className="flex items-center justify-between py-3">
                  <span className="text-xs text-zinc-400 flex items-center gap-1.5">
                    <RefreshCw className="h-3.5 w-3.5 text-zinc-500" />
                    Fallback / Retry Triggers
                  </span>
                  <span className={`text-sm font-bold font-mono ${data.fallbackCount > 0 ? 'text-amber-400' : 'text-white'}`}>
                    {data.fallbackCount}
                  </span>
                </div>
              </div>
            </div>

            {/* Health & Availability timestamps */}
            <div className="bg-zinc-950 border border-zinc-800/80 rounded-xl p-6 space-y-4">
              <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                Service Health & Timeline
              </h3>

              <div className="space-y-4">
                {/* Last Success */}
                <div className="flex items-start gap-3 bg-zinc-900/30 border border-zinc-850 rounded-lg p-3">
                  <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[10px] font-bold text-zinc-500 uppercase block">Last Successful API Call</span>
                    <span className="text-xs font-semibold text-zinc-200 block mt-0.5">
                      {data.lastSuccess ? new Date(data.lastSuccess).toLocaleString() : 'No successful API calls logged in the last 24h'}
                    </span>
                  </div>
                </div>

                {/* Last Failure */}
                <div className="flex items-start gap-3 bg-zinc-900/30 border border-zinc-850 rounded-lg p-3">
                  <AlertTriangle className={`h-5 w-5 shrink-0 mt-0.5 ${data.lastFailure ? 'text-rose-400 animate-pulse' : 'text-zinc-500'}`} />
                  <div>
                    <span className="text-[10px] font-bold text-zinc-500 uppercase block">Last System Failure</span>
                    <span className="text-xs font-semibold text-zinc-200 block mt-0.5">
                      {data.lastFailure ? new Date(data.lastFailure).toLocaleString() : 'No system failures logged in the last 24h'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

          </div>
        </div>
      )}
    </div>
  );
}
