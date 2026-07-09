'use client';

import React, { useState, useEffect } from 'react';
import {
  HardDrive,
  RefreshCw,
  Clock,
  Image,
  FileText,
  Database,
  TrendingUp,
  BarChart3,
  Layers,
  Users,
  Save,
} from 'lucide-react';

interface DailyGrowth {
  date: string;
  documentsAdded: number;
  sizeAdded: number;
}

interface TopHotel {
  hotelId: string;
  documents: number;
  totalSize: number;
}

interface StorageData {
  totals: {
    imagesCount: number;
    imagesSize: number;
    documentsCount: number;
    documentsSize: number;
    embeddingsCount: number;
    embeddingsSize: number;
    totalSize: number;
    databaseSize: number;
    backupSize: number;
  };
  growthRate: number;
  topHotels: TopHotel[];
  dailyGrowth: DailyGrowth[];
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

function BarChartCSS({ data, color = 'bg-neutral-900 dark:bg-white', height = 60 }: { data: { label: string; value: number }[]; color?: string; height?: number }) {
  const max = Math.max(...data.map(d => d.value), 1);
  return (
    <div className="flex items-end gap-1.5" style={{ height }}>
      {data.slice(0, 14).map((d, i) => (
        <div key={i} className="flex-1 flex flex-col items-center gap-1">
          <div className="w-full rounded-t transition-all duration-300" style={{ height: `${(d.value / max) * (height - 16)}px` }}>
            <div className={`w-full h-full rounded-t ${color}`} style={{ opacity: 0.3 + (d.value / max) * 0.7 }} />
          </div>
          <span className="text-[7px] text-neutral-400 truncate w-full text-center">{d.label}</span>
        </div>
      ))}
    </div>
  );
}

export default function StorageDashboard() {
  const [data, setData] = useState<StorageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());

  const fetchData = async () => {
    try {
      const res = await fetch('/api/super-admin/storage');
      if (!res.ok) throw new Error('Failed to fetch storage usage');
      const json = await res.json();
      setData(json.data);
      setLastRefreshed(new Date());
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 60000);
    return () => clearInterval(interval);
  }, []);

  if (loading) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <RefreshCw className="h-8 w-8 animate-spin text-neutral-400" />
          <p className="text-sm text-neutral-500">Loading storage telemetry...</p>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const dailyLabels = data.dailyGrowth.slice(-14).map(d => ({
    label: new Date(d.date).toLocaleDateString(undefined, { weekday: 'short' }),
    value: d.sizeAdded,
  }));

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Storage Usage Dashboard</h2>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">Platform-wide storage metrics, document counts, and growth trends.</p>
        </div>
        <span className="flex items-center gap-1.5 text-xs text-neutral-400 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 px-3 py-1.5 rounded-lg shadow-2xs font-medium">
          <Clock className="h-3.5 w-3.5" />
          Updated {lastRefreshed.toLocaleTimeString()}
        </span>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-2xs">
          <p className="text-xs font-semibold text-neutral-400">Total Storage</p>
          <p className="text-2xl font-bold mt-1 text-neutral-900 dark:text-white">{formatBytes(data.totals.totalSize)}</p>
          <p className="text-[10px] text-neutral-400 mt-0.5">Documents + Embeddings</p>
        </div>
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-2xs">
          <p className="text-xs font-semibold text-neutral-400">Database Size</p>
          <p className="text-2xl font-bold mt-1 text-neutral-900 dark:text-white">{formatBytes(data.totals.databaseSize)}</p>
          <p className="text-[10px] text-neutral-400 mt-0.5">PostgreSQL</p>
        </div>
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-2xs">
          <p className="text-xs font-semibold text-neutral-400">Growth Rate</p>
          <p className={`text-2xl font-bold mt-1 ${data.growthRate >= 0 ? 'text-amber-600' : 'text-green-600'}`}>{data.growthRate >= 0 ? '+' : ''}{data.growthRate}%</p>
          <p className="text-[10px] text-neutral-400 mt-0.5">Last 30 days</p>
        </div>
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-2xs">
          <p className="text-xs font-semibold text-neutral-400">Backup Size</p>
          <p className="text-2xl font-bold mt-1 text-neutral-900 dark:text-white">{formatBytes(data.totals.backupSize)}</p>
          <p className="text-[10px] text-neutral-400 mt-0.5">Total backup artifacts</p>
        </div>
      </div>

      {/* Breakdown by Type */}
      <div className="grid lg:grid-cols-3 gap-6">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
          <div className="flex items-center gap-2 mb-4">
            <Image className="h-4 w-4 text-neutral-400" />
            <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Images</h3>
          </div>
          <p className="text-2xl font-extrabold text-neutral-900 dark:text-white">{data.totals.imagesCount.toLocaleString()}</p>
          <p className="text-xs text-neutral-400">{formatBytes(data.totals.imagesSize)}</p>
        </div>
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
          <div className="flex items-center gap-2 mb-4">
            <FileText className="h-4 w-4 text-neutral-400" />
            <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Documents</h3>
          </div>
          <p className="text-2xl font-extrabold text-neutral-900 dark:text-white">{data.totals.documentsCount.toLocaleString()}</p>
          <p className="text-xs text-neutral-400">{formatBytes(data.totals.documentsSize)}</p>
        </div>
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
          <div className="flex items-center gap-2 mb-4">
            <Layers className="h-4 w-4 text-neutral-400" />
            <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Embeddings</h3>
          </div>
          <p className="text-2xl font-extrabold text-neutral-900 dark:text-white">{data.totals.embeddingsCount.toLocaleString()}</p>
          <p className="text-xs text-neutral-400">{formatBytes(data.totals.embeddingsSize)}</p>
        </div>
      </div>

      {/* Size Comparison Bar */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
        <div className="flex items-center gap-2 mb-4">
          <BarChart3 className="h-4 w-4 text-neutral-400" />
          <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Storage Distribution</h3>
        </div>
        <div className="space-y-3">
          {[
            { label: 'Images', size: data.totals.imagesSize, color: 'bg-sky-500' },
            { label: 'Documents', size: data.totals.documentsSize, color: 'bg-violet-500' },
            { label: 'Embeddings', size: data.totals.embeddingsSize, color: 'bg-emerald-500' },
            { label: 'Database', size: data.totals.databaseSize, color: 'bg-amber-500' },
          ].map((item, i) => {
            const pct = data.totals.totalSize > 0 ? (item.size / (data.totals.totalSize + data.totals.databaseSize)) * 100 : 0;
            return (
              <div key={i} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-neutral-700 dark:text-neutral-300">{item.label}</span>
                  <span className="font-mono text-neutral-500">{formatBytes(item.size)} ({pct.toFixed(1)}%)</span>
                </div>
                <div className="h-2 w-full bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                  <div className={`h-full rounded-full ${item.color}`} style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Daily Growth Trend */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
        <div className="flex items-center gap-2 mb-4">
          <TrendingUp className="h-4 w-4 text-neutral-400" />
          <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Daily Storage Growth (14 days)</h3>
        </div>
        <div className="h-28">
          <BarChartCSS data={dailyLabels.length > 0 ? dailyLabels : [{ label: 'No data', value: 0 }]} color="bg-violet-500" height={100} />
        </div>
      </div>

      {/* Top Hotels */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
        <div className="flex items-center gap-2 mb-4">
          <Users className="h-4 w-4 text-neutral-400" />
          <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Top Hotels by Storage</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-neutral-100 dark:border-neutral-800 text-neutral-400 font-semibold">
                <th className="pb-2">Hotel ID</th>
                <th className="pb-2 text-right">Documents</th>
                <th className="pb-2 text-right">Total Size</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/50">
              {data.topHotels.map((h, i) => (
                <tr key={i} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/20">
                  <td className="py-2 font-mono text-neutral-900 dark:text-white">{h.hotelId.substring(0, 8)}...</td>
                  <td className="py-2 text-right font-mono">{h.documents.toLocaleString()}</td>
                  <td className="py-2 text-right font-mono">{formatBytes(h.totalSize)}</td>
                </tr>
              ))}
              {data.topHotels.length === 0 && (
                <tr><td colSpan={3} className="py-4 text-center text-neutral-400">No data</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
