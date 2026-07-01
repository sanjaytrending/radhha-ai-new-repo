'use client';

import { Building2, Zap, Activity, RefreshCw, Settings, BookOpen, Loader2, DollarSign } from 'lucide-react';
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

  const providerColor = (provider: string) => {
    switch (provider.toLowerCase()) {
      case 'groq': return 'text-orange-500 bg-orange-50 dark:bg-orange-950/30 border-orange-200 dark:border-orange-900/50';
      case 'gemini': return 'text-blue-500 bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900/50';
      case 'openai': return 'text-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/50';
      case 'xai':
      case 'grok': return 'text-purple-500 bg-purple-50 dark:bg-purple-950/30 border-purple-200 dark:border-purple-900/50';
      default: return 'text-zinc-500 bg-zinc-50 dark:bg-zinc-950/30 border-zinc-200 dark:border-zinc-900/50';
    }
  };

  const providerIcon = (provider: string) => {
    switch (provider.toLowerCase()) {
      case 'groq': return '⚡';
      case 'gemini': return '🔵';
      case 'openai': return '🟢';
      case 'xai':
      case 'grok': return '🟣';
      default: return '⚙️';
    }
  };

  return (
    <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 px-4 md:px-6 py-2.5 bg-white dark:bg-neutral-950 shrink-0">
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

      {/* Center: Stats */}
      <div className="hidden lg:flex items-center gap-2">
        {/* AI Provider Badge */}
        {stats && (
          <div className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10px] font-semibold ${providerColor(stats.provider)}`}>
            <span>{providerIcon(stats.provider)}</span>
            <span className="capitalize">{stats.provider}</span>
            <span className="opacity-60">·</span>
            <span className="opacity-70 font-mono text-[9px]">{stats.model.split('-').slice(0, 2).join('-')}</span>
          </div>
        )}

        {/* Token Usage */}
        {stats && (
          <div className="flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 px-2.5 py-1.5">
            <Zap className="h-3 w-3 text-amber-500" />
            <span className="text-[9px] text-neutral-400 font-mono">
              {stats.daily_tokens > 1000
                ? `${(stats.daily_tokens / 1000).toFixed(1)}k`
                : stats.daily_tokens} tokens
            </span>
          </div>
        )}

        {/* Cost */}
        {stats && (
          <div className="flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 px-2.5 py-1.5">
            <DollarSign className="h-3 w-3 text-emerald-500" />
            <span className="text-[9px] text-neutral-400 font-mono">
              ₹{stats.daily_cost_inr}
            </span>
          </div>
        )}

        {/* Response Time */}
        {stats && (
          <div className="flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 px-2.5 py-1.5">
            <Activity className="h-3 w-3 text-blue-500" />
            <span className="text-[9px] text-neutral-400 font-mono">
              {stats.avg_response_time_ms > 0
                ? `${(stats.avg_response_time_ms / 1000).toFixed(1)}s`
                : '—'}
            </span>
          </div>
        )}
      </div>

      {/* Right: Actions */}
      <div className="flex items-center gap-1.5">
        {/* AI Status */}
        <div className="flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 px-2.5 py-1.5">
          <div className={`h-1.5 w-1.5 rounded-full ${socketConnected ? 'bg-emerald-500' : 'bg-red-400'}`} />
          <span className="text-[9px] text-neutral-400 font-mono hidden sm:inline">
            {socketConnected ? 'Live' : 'Offline'}
          </span>
        </div>

        {/* Stats Loading */}
        {statsLoading && (
          <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-1.5">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-neutral-400" />
          </div>
        )}

        {/* Settings */}
        <button
          onClick={() => { onSettingsClick ? onSettingsClick() : router.push('/dashboard/settings'); }}
          className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-1.5 text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors"
          title="Settings"
        >
          <Settings className="h-3.5 w-3.5" />
        </button>

        {/* Knowledge */}
        <button
          onClick={() => { onKnowledgeClick ? onKnowledgeClick() : router.push('/dashboard/knowledge'); }}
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
  );
}
