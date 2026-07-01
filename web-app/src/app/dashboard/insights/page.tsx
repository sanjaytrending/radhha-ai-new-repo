'use client';

import React, { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { 
  BarChart3, RefreshCw, Calendar, TrendingUp, Sparkles, 
  MessageSquare, UserCheck, AlertTriangle, Clock, ArrowUpRight, HelpCircle
} from 'lucide-react';

interface InsightStats {
  totalQueries: number;
  resolvedByAI: number;
  escalatedToHuman: number;
  avgResolutionTimeSeconds: number;
  aiResolutionRate: number;
}

interface IntentData {
  intent: string;
  count: number;
}

interface TrendData {
  date: string;
  total_queries: number;
  resolved_queries: number;
  resolution_rate: number;
}

interface UnresolvedTopic {
  intent: string;
  total_threads: number;
  escalated_threads: number;
  escalation_rate: number;
}

export default function InsightsPage() {
  const { data: session } = useSession();
  const hotelId = (session?.user as any)?.hotel_id;

  const [range, setRange] = useState<'today' | '7d' | '30d' | '90d'>('30d');
  const [stats, setStats] = useState<InsightStats | null>(null);
  const [intentBreakdown, setIntentBreakdown] = useState<IntentData[]>([]);
  const [trends, setTrends] = useState<TrendData[]>([]);
  const [topUnresolved, setTopUnresolved] = useState<UnresolvedTopic[]>([]);
  const [loading, setLoading] = useState(true);

  async function loadInsightsData() {
    if (!hotelId) return;
    try {
      setLoading(true);
      const res = await fetch(`/api/analytics/insights?hotel_id=${hotelId}&range=${range}`);
      const data = await res.json();
      if (data.success) {
        setStats(data.stats);
        setIntentBreakdown(data.intentBreakdown || []);
        setTrends(data.trends || []);
        setTopUnresolved(data.topUnresolved || []);
      }
    } catch (err) {
      console.error('[Load Insights Failed]:', err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadInsightsData();
  }, [range, hotelId]);

  // Format time helper
  const formatTime = (seconds: number) => {
    if (seconds === 0) return '—';
    if (seconds < 60) return `${seconds}s`;
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  };

  const getPercentageColor = (pct: number) => {
    if (pct >= 80) return 'text-emerald-500';
    if (pct >= 50) return 'text-amber-500';
    return 'text-red-500';
  };

  // SVG Helper constants
  const donutColors = [
    '#6366f1', // Indigo
    '#3b82f6', // Blue
    '#10b981', // Emerald
    '#f59e0b', // Amber
    '#ef4444', // Red
    '#ec4899', // Pink
    '#71717a'  // Zinc
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12 text-neutral-900 dark:text-neutral-100">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Radha AI Insights & Analytics</h1>
          <p className="text-xs text-neutral-500">Live AI agent deflection, guest intent classification, and resolution dashboards.</p>
        </div>

        {/* Date Range Selector */}
        <div className="flex items-center gap-1.5 bg-neutral-100 dark:bg-neutral-900 rounded-lg p-1 border border-neutral-200/50 dark:border-neutral-800/50 self-start sm:self-auto">
          {[['today', 'Today'], ['7d', '7D'], ['30d', '30D'], ['90d', '90D']].map(([val, label]) => (
            <button
              key={val}
              onClick={() => setRange(val as any)}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-all ${
                range === val
                  ? 'bg-white dark:bg-neutral-950 text-neutral-900 dark:text-white shadow-xs border border-neutral-200/20'
                  : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'
              }`}
            >
              {label}
            </button>
          ))}
          <button 
            onClick={loadInsightsData}
            className="p-1 rounded-md text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
            title="Refresh Analytics"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex h-96 items-center justify-center text-xs text-neutral-500 font-mono">
          <LoaderSkeletons />
        </div>
      ) : (
        <>
          {/* Top Overview Panel: Gauge + Stat Cards */}
          <div className="grid gap-6 md:grid-cols-3 lg:grid-cols-4">
            
            {/* AI Resolution Rate Gauge Card */}
            <div className="md:col-span-1 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-6 flex flex-col items-center justify-center text-center shadow-xs">
              <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 mb-4">AI Resolution Rate</span>
              
              <div className="relative flex items-center justify-center h-36 w-36">
                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                  {/* Background Circle */}
                  <circle
                    className="text-neutral-100 dark:text-neutral-900"
                    strokeWidth="10"
                    stroke="currentColor"
                    fill="transparent"
                    r="40"
                    cx="50"
                    cy="50"
                  />
                  {/* Progress Circle */}
                  <circle
                    className="text-indigo-600 dark:text-indigo-400 transition-all duration-500 ease-out"
                    strokeWidth="10"
                    strokeDasharray={2 * Math.PI * 40}
                    strokeDashoffset={2 * Math.PI * 40 * (1 - (stats?.aiResolutionRate || 0) / 100)}
                    strokeLinecap="round"
                    stroke="currentColor"
                    fill="transparent"
                    r="40"
                    cx="50"
                    cy="50"
                  />
                </svg>
                <div className="absolute flex flex-col items-center justify-center">
                  <span className="text-3xl font-black">{stats?.aiResolutionRate ?? 0}%</span>
                  <span className="text-[9px] text-neutral-400 font-medium">Resolving Rate</span>
                </div>
              </div>

              <div className="mt-5 text-[10px] text-neutral-500 max-w-[200px] leading-relaxed">
                Percentage of distinct guest-initiated conversations resolved completely by AI without human handoff.
              </div>
            </div>

            {/* Stat Cards Grid */}
            <div className="md:col-span-2 lg:col-span-3 grid gap-4 grid-cols-2 lg:grid-cols-2">
              
              {/* Card 1: Total Queries */}
              <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs flex flex-col justify-between">
                <div className="flex items-center justify-between text-neutral-400">
                  <span className="text-[10px] font-bold uppercase tracking-wider">Total Queries</span>
                  <MessageSquare className="h-4 w-4" />
                </div>
                <div className="mt-4">
                  <span className="text-3xl font-black">{stats?.totalQueries ?? 0}</span>
                  <p className="text-[10px] text-neutral-500 mt-1">Guest conversations initiated in selected period.</p>
                </div>
              </div>

              {/* Card 2: Resolved by AI */}
              <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs flex flex-col justify-between">
                <div className="flex items-center justify-between text-neutral-400">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-500">Resolved by AI</span>
                  <Sparkles className="h-4 w-4 text-emerald-500" />
                </div>
                <div className="mt-4">
                  <span className="text-3xl font-black text-emerald-600 dark:text-emerald-400">{stats?.resolvedByAI ?? 0}</span>
                  <p className="text-[10px] text-neutral-500 mt-1">Queries handled completely by AI agent.</p>
                </div>
              </div>

              {/* Card 3: Escalated to Human */}
              <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs flex flex-col justify-between">
                <div className="flex items-center justify-between text-neutral-400">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-500">Escalated to Human</span>
                  <UserCheck className="h-4 w-4 text-amber-500" />
                </div>
                <div className="mt-4">
                  <span className="text-3xl font-black text-amber-600 dark:text-amber-400">{stats?.escalatedToHuman ?? 0}</span>
                  <p className="text-[10px] text-neutral-500 mt-1">Transferred to receptionist or resolved by staff.</p>
                </div>
              </div>

              {/* Card 4: Avg. Resolution Time */}
              <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs flex flex-col justify-between">
                <div className="flex items-center justify-between text-neutral-400">
                  <span className="text-[10px] font-bold uppercase tracking-wider">Avg. Resolution Time</span>
                  <Clock className="h-4 w-4 text-blue-500" />
                </div>
                <div className="mt-4">
                  <span className="text-3xl font-black">{formatTime(stats?.avgResolutionTimeSeconds || 0)}</span>
                  <p className="text-[10px] text-neutral-500 mt-1">Time delta between guest inquiry & final response.</p>
                </div>
              </div>

            </div>

          </div>

          {/* Row 2: Trend Lines & Intent Breakdown */}
          <div className="grid gap-6 lg:grid-cols-3">
            
            {/* Trend Chart (Line Chart) */}
            <div className="lg:col-span-2 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-6 shadow-xs">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h3 className="text-sm font-bold text-neutral-950 dark:text-white flex items-center gap-1.5">
                    <TrendingUp className="h-4 w-4 text-indigo-500" /> Query & Resolution Trends
                  </h3>
                  <p className="text-[10px] text-neutral-400">Daily query volumes and AI performance rate changes.</p>
                </div>
              </div>

              {trends.length === 0 ? (
                <div className="h-64 flex items-center justify-center text-xs text-neutral-400">
                  No trend data available for this range.
                </div>
              ) : (
                <div className="relative w-full h-64 mt-4">
                  {/* Render Custom SVG Area & Line Chart */}
                  <SVGLineChart data={trends} />
                </div>
              )}
            </div>

            {/* Intent Breakdown (Donut Chart) */}
            <div className="lg:col-span-1 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-6 shadow-xs flex flex-col">
              <div>
                <h3 className="text-sm font-bold text-neutral-950 dark:text-white flex items-center gap-1.5">
                  <BarChart3 className="h-4 w-4 text-blue-500" /> Breakdown by Intent
                </h3>
                <p className="text-[10px] text-neutral-400">Frequency breakdown of what guests ask about most.</p>
              </div>

              {intentBreakdown.length === 0 ? (
                <div className="flex-1 flex items-center justify-center text-xs text-neutral-400">
                  No intent categories logged yet.
                </div>
              ) : (
                <div className="flex-1 flex flex-col justify-between mt-6">
                  {/* Mini Donut Chart / List breakdown */}
                  <div className="flex items-center justify-center h-32 mb-4">
                    <SVGDonutChart data={intentBreakdown} colors={donutColors} />
                  </div>

                  <div className="space-y-2 max-h-[160px] overflow-y-auto pr-1">
                    {intentBreakdown.map((item, idx) => {
                      const totalCount = intentBreakdown.reduce((sum, item) => sum + item.count, 0);
                      const pct = totalCount > 0 ? Math.round((item.count / totalCount) * 100) : 0;
                      return (
                        <div key={item.intent} className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2 truncate">
                            <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: donutColors[idx % donutColors.length] }} />
                            <span className="capitalize text-neutral-700 dark:text-neutral-300 truncate">{item.intent}</span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-mono text-neutral-400">{item.count}</span>
                            <span className="font-bold text-neutral-600 dark:text-neutral-400 w-8 text-right">{pct}%</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

          </div>

          {/* Row 3: Top Unresolved Topics */}
          <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-6 shadow-xs">
            <div>
              <h3 className="text-sm font-bold text-neutral-950 dark:text-white flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-amber-500" /> Top Unresolved Topics (Escalation hotspots)
              </h3>
              <p className="text-[10px] text-neutral-400">Intent categories with highest human escalation rates — priority topics to expand in Knowledge Management.</p>
            </div>

            {topUnresolved.length === 0 ? (
              <div className="h-32 flex items-center justify-center text-xs text-neutral-400 mt-4">
                All guest requests successfully handled or no conversations logged.
              </div>
            ) : (
              <div className="overflow-x-auto mt-4 border border-neutral-200 dark:border-neutral-800 rounded-xl">
                <table className="min-w-full divide-y divide-neutral-200 dark:divide-neutral-800 text-left text-xs">
                  <thead className="bg-neutral-50 dark:bg-neutral-900/60 font-bold text-neutral-500 dark:text-neutral-400">
                    <tr>
                      <th className="px-5 py-3.5">Intent / Topic</th>
                      <th className="px-5 py-3.5">Total Queries</th>
                      <th className="px-5 py-3.5">Escalated to Staff</th>
                      <th className="px-5 py-3.5">Escalation Rate</th>
                      <th className="px-5 py-3.5">Suggested Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800/60 font-medium">
                    {topUnresolved.map((row) => (
                      <tr key={row.intent} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/30">
                        <td className="px-5 py-3 capitalize text-neutral-900 dark:text-white font-semibold">
                          {row.intent}
                        </td>
                        <td className="px-5 py-3 font-mono text-neutral-400">
                          {row.total_threads}
                        </td>
                        <td className="px-5 py-3 font-mono text-neutral-400">
                          {row.escalated_threads}
                        </td>
                        <td className="px-5 py-3">
                          <span className={`font-bold ${getPercentageColor(row.escalation_rate)}`}>
                            {row.escalation_rate}%
                          </span>
                        </td>
                        <td className="px-5 py-3">
                          {row.escalation_rate > 50 ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-red-500 bg-red-50 dark:bg-red-950/20 px-2.5 py-0.5 rounded-full">
                              ⚠️ Expand FAQ Knowledge
                            </span>
                          ) : row.escalation_rate > 20 ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-500 bg-amber-50 dark:bg-amber-950/20 px-2.5 py-0.5 rounded-full">
                              🔧 Fine-tune Prompts
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-500 bg-emerald-50 dark:bg-emerald-950/20 px-2.5 py-0.5 rounded-full">
                              ✅ Good Performance
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// Donut Chart SVG Component
function SVGDonutChart({ data, colors }: { data: IntentData[]; colors: string[] }) {
  const total = data.reduce((sum, d) => sum + d.count, 0);
  let accumulatedAngle = 0;

  if (total === 0) return null;

  return (
    <svg className="w-32 h-32" viewBox="0 0 100 100">
      {data.map((item, idx) => {
        const percentage = item.count / total;
        const angle = percentage * 360;
        
        // Calculate SVG arc coordinates
        const startRad = (accumulatedAngle - 90) * (Math.PI / 180);
        const endRad = (accumulatedAngle + angle - 90) * (Math.PI / 180);
        
        accumulatedAngle += angle;

        const x1 = 50 + 35 * Math.cos(startRad);
        const y1 = 50 + 35 * Math.sin(startRad);
        const x2 = 50 + 35 * Math.cos(endRad);
        const y2 = 50 + 35 * Math.sin(endRad);

        const largeArcFlag = angle > 180 ? 1 : 0;

        return (
          <path
            key={item.intent}
            d={`M ${x1} ${y1} A 35 35 0 ${largeArcFlag} 1 ${x2} ${y2}`}
            fill="transparent"
            stroke={colors[idx % colors.length]}
            strokeWidth="12"
            strokeLinecap="butt"
          />
        );
      })}
      <circle cx="50" cy="50" r="29" fill="transparent" className="fill-white dark:fill-neutral-950" />
    </svg>
  );
}

// Line Chart SVG Component
function SVGLineChart({ data }: { data: TrendData[] }) {
  const maxQueries = Math.max(...data.map(d => d.total_queries), 5);
  
  // Dimensions
  const width = 600;
  const height = 200;
  const padding = 25;

  const chartWidth = width - padding * 2;
  const chartHeight = height - padding * 2;

  // Build points path
  const totalPoints = data.length;
  const dx = chartWidth / Math.max(1, totalPoints - 1);

  // Line points
  const points = data.map((d, idx) => {
    const x = padding + idx * dx;
    // Invert y: y=0 is at top, so chartHeight - value
    const y = padding + chartHeight - (d.total_queries / maxQueries) * chartHeight;
    return `${x},${y}`;
  });

  const pathD = `M ${points.join(' L ')}`;

  // Area path
  const areaD = `${pathD} L ${padding + (totalPoints - 1) * dx},${padding + chartHeight} L ${padding},${padding + chartHeight} Z`;

  return (
    <svg className="w-full h-full" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
      {/* Grid Lines */}
      {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
        const y = padding + chartHeight * ratio;
        return (
          <line
            key={ratio}
            x1={padding}
            y1={y}
            x2={width - padding}
            y2={y}
            className="stroke-neutral-100 dark:stroke-neutral-800/40"
            strokeWidth="1"
          />
        );
      })}

      {/* Area Shading */}
      <path d={areaD} fill="url(#area-gradient)" className="opacity-15" />

      {/* Path Line */}
      <path d={pathD} fill="none" stroke="#6366f1" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

      {/* Circles on dots */}
      {data.map((d, idx) => {
        const x = padding + idx * dx;
        const y = padding + chartHeight - (d.total_queries / maxQueries) * chartHeight;
        return (
          <circle
            key={idx}
            cx={x}
            cy={y}
            r="3.5"
            className="fill-indigo-600 stroke-white dark:stroke-neutral-950"
            strokeWidth="1.5"
          />
        );
      })}

      {/* Gradients */}
      <defs>
        <linearGradient id="area-gradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#6366f1" />
          <stop offset="100%" stopColor="#6366f1" stopOpacity="0" />
        </linearGradient>
      </defs>
    </svg>
  );
}

function LoaderSkeletons() {
  return (
    <div className="w-full space-y-6 animate-pulse">
      <div className="grid gap-6 grid-cols-4">
        <div className="h-44 bg-neutral-200 dark:bg-neutral-800 rounded-2xl" />
        <div className="h-44 bg-neutral-200 dark:bg-neutral-800 rounded-2xl" />
        <div className="h-44 bg-neutral-200 dark:bg-neutral-800 rounded-2xl" />
        <div className="h-44 bg-neutral-200 dark:bg-neutral-800 rounded-2xl" />
      </div>
      <div className="grid gap-6 grid-cols-3">
        <div className="col-span-2 h-72 bg-neutral-200 dark:bg-neutral-800 rounded-2xl" />
        <div className="col-span-1 h-72 bg-neutral-200 dark:bg-neutral-800 rounded-2xl" />
      </div>
    </div>
  );
}
