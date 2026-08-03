'use client';

import React, { useState, useEffect } from 'react';
import { Building2, Zap, Activity, RefreshCw, Settings, BookOpen, Loader2, DollarSign, Terminal } from 'lucide-react';
import { AIStats } from '../../types';
import { useRouter } from 'next/navigation';

interface TopNavProps {
  hotelName: string | null;
  hotelAddress: string | null;
  stats: AIStats | null;
  statsLoading: boolean;
  socketConnected: boolean;
  userRole: string | null;
  userName: string | null;
  onRefresh: () => void;
  onSettingsClick?: () => void;
  onKnowledgeClick?: () => void;
}

export function TopNav({
  hotelName,
  hotelAddress,
  stats,
  statsLoading,
  socketConnected,
  userRole,
  userName,
  onRefresh,
  onSettingsClick,
  onKnowledgeClick,
}: TopNavProps) {
  const router = useRouter();
  const [showDevDebug, setShowDevDebug] = useState(false);

  useEffect(() => {
    const stored = localStorage.getItem('jjnexus_show_dev_debug');
    if (stored === 'true') {
      setShowDevDebug(true);
    }
  }, []);

  const toggleDevDebug = () => {
    const nextVal = !showDevDebug;
    setShowDevDebug(nextVal);
    localStorage.setItem('jjnexus_show_dev_debug', String(nextVal));
  };

  const providerColor = (provider?: string) => {
    switch ((provider || '').toLowerCase()) {
      case 'groq': return 'text-orange-500 bg-orange-50 dark:bg-orange-950/30 border-orange-200 dark:border-orange-900/50';
      case 'gemini': return 'text-blue-500 bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900/50';
      case 'openai': return 'text-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/50';
      case 'xai':
      case 'grok': return 'text-purple-500 bg-purple-50 dark:bg-purple-950/30 border-purple-200 dark:border-purple-900/50';
      default: return 'text-zinc-500 bg-zinc-50 dark:bg-zinc-950/30 border-zinc-200 dark:border-zinc-900/50';
    }
  };

  const providerIcon = (provider?: string) => {
    switch ((provider || '').toLowerCase()) {
      case 'groq': return '⚡';
      case 'gemini': return '🔵';
      case 'openai': return '🟢';
      case 'xai':
      case 'grok': return '🟣';
      default: return '⚙️';
    }
  };

  return (
    <div className="w-full flex flex-col shrink-0 border-b border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950">
      <div className="flex items-center justify-between px-4 md:px-6 py-2.5">
        {/* Left: Hotel Info */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <Building2 className="h-4 w-4 text-neutral-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-bold text-neutral-900 dark:text-white truncate max-w-[200px]">
                {hotelName || 'Loading...'}
              </div>
              {hotelAddress && (
                <div className="text-[9px] text-neutral-400 truncate max-w-[200px]">
                  {hotelAddress}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Center: Empty to keep layout clean for staff */}
        <div className="hidden lg:flex items-center gap-2">
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-1.5">
          {/* AI Engine Status */}
          <div className="flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 px-2.5 py-1.5">
            <div className={`h-1.5 w-1.5 rounded-full ${(stats?.activeProvider || stats?.provider) ? 'bg-emerald-500' : socketConnected ? 'bg-emerald-500' : 'bg-amber-400'}`} />
            <span className="text-[9px] text-neutral-400 font-mono hidden sm:inline">
              {(stats?.activeProvider || stats?.provider) ? `AI Engine: Live (${stats?.activeProvider || stats?.provider})` : socketConnected ? 'Relay: Live' : 'AI Engine: Ready'}
            </span>
          </div>

          {/* Stats Loading */}
          {statsLoading && (
            <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-1.5">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-neutral-400" />
            </div>
          )}

          {/* Dev Debug Toggle */}
          <button
            onClick={toggleDevDebug}
            className={`rounded-lg border p-1.5 transition-colors cursor-pointer ${
              showDevDebug 
                ? 'border-purple-300 bg-purple-50 text-purple-600 dark:border-purple-900/50 dark:bg-purple-950/20 dark:text-purple-400' 
                : 'border-neutral-200 dark:border-neutral-800 text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-900'
            }`}
            title="Toggle Dev/Debug Dashboard Panel"
          >
            <Terminal className="h-3.5 w-3.5" />
          </button>

          {/* Settings */}
          <button
            onClick={() => { if (onSettingsClick) onSettingsClick(); else router.push('/dashboard/settings'); }}
            className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-1.5 text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors"
            title="Settings"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>

          {/* Knowledge */}
          <button
            onClick={() => { if (onKnowledgeClick) onKnowledgeClick(); else router.push('/dashboard/knowledge'); }}
            className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-1.5 text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors"
            title="Knowledge Base"
          >
            <BookOpen className="h-3.5 w-3.5" />
          </button>

          {/* Refresh */}
          <button
            onClick={onRefresh}
            className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-1.5 text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors"
            title="Refresh"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>

          {/* User */}
          <div className="hidden sm:flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 px-2.5 py-1.5">
            <span className="text-[9px] text-neutral-400 font-mono truncate max-w-[80px]">
              {userName || 'User'}
            </span>
          </div>
        </div>
      </div>

      {/* Expanded Dev/Debug drawer */}
      {showDevDebug && (
        <div className="flex flex-wrap items-center gap-3 px-6 py-2 bg-neutral-50/50 dark:bg-neutral-900/30 border-b border-neutral-200 dark:border-neutral-800 animate-in slide-in-from-top-1 shrink-0">
          <div className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider flex items-center gap-1">
            <Terminal className="h-3 w-3" /> Dev/Debug Panel:
          </div>
          {stats ? (
            <>
              {/* AI Provider Badge */}
              <div className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-semibold ${providerColor(stats.provider)}`}>
                <span>{providerIcon(stats.provider)}</span>
                <span className="capitalize">{stats.provider}</span>
                <span className="opacity-60">·</span>
                <span className="opacity-70 font-mono text-[8px]">{stats.model}</span>
              </div>
              
              {/* Token Usage */}
              <div className="flex items-center gap-1 rounded-full border border-neutral-200 dark:border-neutral-800 px-2 py-0.5 text-[9px] text-neutral-500 font-mono">
                <Zap className="h-2.5 w-2.5 text-amber-500" />
                <span>{stats.daily_tokens} tokens</span>
              </div>

              {/* Cost */}
              <div className="flex items-center gap-1 rounded-full border border-neutral-200 dark:border-neutral-800 px-2 py-0.5 text-[9px] text-neutral-500 font-mono">
                <DollarSign className="h-2.5 w-2.5 text-emerald-500" />
                <span>₹{stats.daily_cost_inr} cost</span>
              </div>

              {/* Response Time */}
              <div className="flex items-center gap-1 rounded-full border border-neutral-200 dark:border-neutral-800 px-2 py-0.5 text-[9px] text-neutral-500 font-mono">
                <Activity className="h-2.5 w-2.5 text-blue-500" />
                <span>{stats.avg_response_time_ms}ms response</span>
              </div>
            </>
          ) : (
            <div className="text-[9px] text-neutral-400">No active AI token usage logs found for today.</div>
          )}
        </div>
      )}
    </div>
  );
}
