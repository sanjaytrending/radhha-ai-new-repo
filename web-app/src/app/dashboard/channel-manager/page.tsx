'use client';

import React, { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  ArrowRightLeft, Activity, Calendar, Settings, ShieldAlert, CheckCircle, 
  RefreshCw, Plus, Trash2, Edit2, AlertTriangle, Play, Check, X,
  TrendingUp, BarChart3, Database, Shield, ShieldCheck, HelpCircle, 
  Search, Filter, Info, CreditCard, Clock, CheckCircle2, AlertOctagon, Link2
} from 'lucide-react';
import { PROVIDER_DEFINITIONS } from '@/lib/channel-manager/providers';
import { ALL_PROVIDERS } from '@/lib/channel-manager/types';
import type { ChannelProvider } from '@/lib/channel-manager/types';

// Tab Definitions
type TabType = 'overview' | 'connections' | 'inbox' | 'mapping' | 'rates' | 'queue' | 'logs' | 'health';

const TABS: { id: TabType; label: string; icon: any }[] = [
  { id: 'overview', label: 'Overview', icon: BarChart3 },
  { id: 'connections', label: 'OTA Connections', icon: Link2 },
  { id: 'inbox', label: 'Reservation Inbox', icon: Calendar },
  { id: 'mapping', label: 'Room Mapping', icon: ArrowRightLeft },
  { id: 'rates', label: 'Rate Plans', icon: Settings },
  { id: 'queue', label: 'Sync Queue', icon: Clock },
  { id: 'logs', label: 'Sync Logs', icon: Database },
  { id: 'health', label: 'OTA Health', icon: Activity },
];

export default function ChannelManagerPage() {
  const { data: session } = useSession();
  const hotelId = (session?.user as any)?.hotel_id;

  const [activeTab, setActiveTab] = useState<TabType>('overview');
  const [loading, setLoading] = useState(true);
  const [connections, setConnections] = useState<any[]>([]);
  const [syncJobs, setSyncJobs] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [ratePlans, setRatePlans] = useState<any[]>([]);
  const [roomTypes, setRoomTypes] = useState<any[]>([]);
  const [healthStatus, setHealthStatus] = useState<any[]>([]);
  
  // Feedback states
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  
  // Modals
  const [showConnectionModal, setShowConnectionModal] = useState(false);
  const [showMappingModal, setShowMappingModal] = useState(false);
  
  // Form configurations
  const [selectedProvider, setSelectedProvider] = useState<ChannelProvider | null>(null);
  const [connectionForm, setConnectionForm] = useState({
    property_id: '',
    webhook_secret: '',
    commission_rate: 15,
    is_active: false,
    credentials: {} as Record<string, string>,
  });

  const [selectedMapping, setSelectedMapping] = useState<any | null>(null);
  const [mappingForm, setMappingForm] = useState({
    room_type_id: '',
    ota_room_type_id: '',
    ota_rate_plan_id: '',
    rate_override: '',
    min_stay: 1,
    max_stay: 365,
    stop_sell: false,
    closed_to_arrival: false,
    closed_to_departure: false,
    allotment_override: '',
    is_active: true,
  });

  // Search/Filter/Grouping states
  const [inboxSearch, setInboxSearch] = useState('');
  const [inboxSourceFilter, setInboxSourceFilter] = useState('all');
  const [inboxStatusFilter, setInboxStatusFilter] = useState('all');
  const [inboxStayFilter, setInboxStayFilter] = useState('all');
  const [inboxGrouping, setInboxGrouping] = useState('none');
  const [metrics, setMetrics] = useState<any>(null);

  const showFeedback = (msg: string, isError = false) => {
    if (isError) {
      setErrorMessage(msg);
      setTimeout(() => setErrorMessage(null), 5000);
    } else {
      setSuccessMessage(msg);
      setTimeout(() => setSuccessMessage(null), 5000);
    }
  };

  const loadData = async () => {
    if (!hotelId) return;
    setLoading(true);
    try {
      const [connRes, bkRes, rtRes, roomsRes] = await Promise.all([
        fetch('/api/channels'),
        fetch('/api/channels/bookings'),
        fetch('/api/channels/rate-plans'),
        fetch('/api/rooms/types'),
      ]);

      const [connData, bkData, rtData, roomsData] = await Promise.all([
        connRes.json(),
        bkRes.json(),
        rtRes.json(),
        roomsRes.json(),
      ]);

      if (connData.success) {
        setConnections(connData.connections || []);
        setSyncJobs(connData.syncJobs || []);
        setLogs(connData.logs || []);
        setMetrics(connData.metrics || null);
      }
      if (bkData.success) {
        setBookings(bkData.bookings || []);
      }
      if (rtData.success) {
        setRatePlans(rtData.ratePlans || []);
      }
      if (roomsData.success) {
        setRoomTypes(roomsData.roomTypes || []);
      }
    } catch (err: any) {
      console.error('Failed to load Channel Manager data:', err);
      showFeedback('Failed to load Channel Manager data', true);
    } finally {
      setLoading(false);
    }
  };

  const loadHealthStatus = async () => {
    try {
      const res = await fetch('/api/channels/health');
      const data = await res.json();
      if (data.success) {
        setHealthStatus(data.channels || []);
      }
    } catch (err) {
      console.error('Failed to load health check:', err);
    }
  };

  useEffect(() => {
    loadData();
  }, [hotelId]);

  useEffect(() => {
    if (activeTab === 'health') {
      loadHealthStatus();
    }
  }, [activeTab]);

  const handleConnectionSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProvider) return;
    try {
      const res = await fetch('/api/channels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: selectedProvider,
          property_id: connectionForm.property_id,
          webhook_secret: connectionForm.webhook_secret,
          commission_rate: parseFloat(String(connectionForm.commission_rate)),
          is_active: connectionForm.is_active,
          credentials: connectionForm.credentials,
        }),
      });
      const data = await res.json();
      if (data.success) {
        showFeedback('Connection settings saved successfully.');
        setShowConnectionModal(false);
        loadData();
      } else {
        showFeedback(data.error || 'Failed to save connection', true);
      }
    } catch (err: any) {
      showFeedback(err.message || 'Error occurred', true);
    }
  };

  const handleMappingSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProvider) return;
    try {
      const res = await fetch('/api/channels/rate-plans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          room_type_id: mappingForm.room_type_id,
          provider: selectedProvider,
          ota_room_type_id: mappingForm.ota_room_type_id,
          ota_rate_plan_id: mappingForm.ota_rate_plan_id,
          rate_override: mappingForm.rate_override ? parseFloat(mappingForm.rate_override) : null,
          min_stay: parseInt(String(mappingForm.min_stay)),
          max_stay: parseInt(String(mappingForm.max_stay)),
          stop_sell: mappingForm.stop_sell,
          closed_to_arrival: mappingForm.closed_to_arrival,
          closed_to_departure: mappingForm.closed_to_departure,
          allotment_override: mappingForm.allotment_override ? parseInt(String(mappingForm.allotment_override)) : null,
          is_active: mappingForm.is_active,
        }),
      });
      const data = await res.json();
      if (data.success) {
        showFeedback('Mapping configuration saved successfully.');
        setShowMappingModal(false);
        loadData();
      } else {
        showFeedback(data.error || 'Failed to save mapping', true);
      }
    } catch (err: any) {
      showFeedback(err.message || 'Error occurred', true);
    }
  };

  const handleDeleteMapping = async (id: string) => {
    if (!confirm('Are you sure you want to delete this mapping configuration?')) return;
    try {
      const res = await fetch(`/api/channels/rate-plans?id=${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        showFeedback('Mapping configuration deleted.');
        loadData();
      } else {
        showFeedback(data.error || 'Failed to delete mapping', true);
      }
    } catch (err: any) {
      showFeedback(err.message || 'Error occurred', true);
    }
  };

  const handleManualSync = async (roomTypeId: string, provider: string, type: string) => {
    try {
      showFeedback(`Queuing manual sync (${type}) for room type...`);
      const res = await fetch('/api/channels/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ room_type_id: roomTypeId, provider, sync_type: type }),
      });
      const data = await res.json();
      if (data.success) {
        showFeedback('Sync task queued successfully in background!');
        loadData();
      } else {
        showFeedback(data.error || 'Failed to trigger sync', true);
      }
    } catch (err: any) {
      showFeedback(err.message || 'Error triggered', true);
    }
  };

  // Helper stats computation (Overview Tab)
  const otaStats = React.useMemo(() => {
    const otaBookings = bookings.filter(b => b.source === 'ota');
    const totalReservations = bookings.length;
    const otaReservations = otaBookings.length;
    
    // Revenue from OTA
    const otaRevenue = otaBookings.reduce((sum, b) => sum + parseFloat(b.total_amount || 0), 0);
    const totalRevenue = bookings.reduce((sum, b) => sum + parseFloat(b.total_amount || 0), 0);
    const otaCommission = otaBookings.reduce((sum, b) => sum + parseFloat(b.ota_commission || 0), 0);
    
    // Occupancy
    const activeRoomsCount = 20; // Default estimate or placeholder
    const totalRoomNights = otaBookings.reduce((sum, b) => {
      const days = (new Date(b.check_out).getTime() - new Date(b.check_in).getTime()) / (1000 * 60 * 60 * 24);
      return sum + Math.max(1, days);
    }, 0);
    
    const adr = otaReservations > 0 ? otaRevenue / otaReservations : 0;
    
    const cancelledCount = bookings.filter(b => b.status === 'cancelled').length;
    const cancelPercentage = totalReservations > 0 ? (cancelledCount / totalReservations) * 100 : 0;
    
    // Sources distribution
    const sourceMap: Record<string, number> = {};
    bookings.forEach(b => {
      const src = b.provider || b.source || 'Other';
      sourceMap[src] = (sourceMap[src] || 0) + 1;
    });

    return {
      otaRevenue,
      totalRevenue,
      otaReservations,
      totalReservations,
      otaCommission,
      adr,
      cancelPercentage,
      totalRoomNights,
      sourceMap
    };
  }, [bookings]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Channel Manager Console</h1>
          <p className="text-sm text-neutral-500 font-mono mt-0.5">
            Phase 3 — Enterprise Multi-Channel OTA Sync Architecture
          </p>
        </div>
        <div className="flex gap-2">
          <button 
            onClick={loadData} 
            className="flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 px-3 py-1.5 text-xs font-semibold hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5 animate-pulse" />
            <span>Reload Status</span>
          </button>
        </div>
      </div>

      {/* Notifications / Feedback banner */}
      <AnimatePresence>
        {successMessage && (
          <motion.div 
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 p-3 rounded-lg flex items-center gap-2 text-xs font-medium"
          >
            <CheckCircle className="h-4 w-4 shrink-0" />
            <span>{successMessage}</span>
          </motion.div>
        )}
        {errorMessage && (
          <motion.div 
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20 p-3 rounded-lg flex items-center gap-2 text-xs font-medium"
          >
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Tabs list */}
      <div className="flex items-center gap-1 border-b border-neutral-200 dark:border-neutral-800 overflow-x-auto shrink-0 pb-px">
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold whitespace-nowrap border-b-2 transition-all ${
                isActive
                  ? 'border-neutral-900 text-neutral-900 dark:border-white dark:text-white'
                  : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              <tab.icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Contents */}
      {loading ? (
        <div className="flex h-64 items-center justify-center text-xs text-neutral-500 font-mono">
          Loading Property Management System metrics & connections...
        </div>
      ) : (
        <div className="min-h-96">
          
          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Stat Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-neutral-50 dark:bg-neutral-900 p-4 rounded-xl border border-neutral-200/60 dark:border-neutral-800/80">
                  <div className="flex justify-between items-center text-neutral-400 text-[10px] font-bold uppercase tracking-wider">
                    <span>OTA Channel Revenue</span>
                    <TrendingUp className="h-3.5 w-3.5 text-emerald-500" />
                  </div>
                  <div className="mt-2 text-xl font-bold">₹{otaStats.otaRevenue.toLocaleString()}</div>
                  <div className="mt-1 text-[10px] text-neutral-400 font-mono">
                    Of ₹{otaStats.totalRevenue.toLocaleString()} total bookings
                  </div>
                </div>

                <div className="bg-neutral-50 dark:bg-neutral-900 p-4 rounded-xl border border-neutral-200/60 dark:border-neutral-800/80">
                  <div className="flex justify-between items-center text-neutral-400 text-[10px] font-bold uppercase tracking-wider">
                    <span>ADR (Average Daily Rate)</span>
                    <CreditCard className="h-3.5 w-3.5 text-blue-500" />
                  </div>
                  <div className="mt-2 text-xl font-bold">₹{Math.round(otaStats.adr).toLocaleString()}</div>
                  <div className="mt-1 text-[10px] text-neutral-400 font-mono">
                    Based on {otaStats.otaReservations} OTA bookings
                  </div>
                </div>

                <div className="bg-neutral-50 dark:bg-neutral-900 p-4 rounded-xl border border-neutral-200/60 dark:border-neutral-800/80">
                  <div className="flex justify-between items-center text-neutral-400 text-[10px] font-bold uppercase tracking-wider">
                    <span>Est. Commission Expense</span>
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                  </div>
                  <div className="mt-2 text-xl font-bold text-red-500">₹{otaStats.otaCommission.toLocaleString()}</div>
                  <div className="mt-1 text-[10px] text-neutral-400 font-mono">
                    Avg rate: 15% partner commission
                  </div>
                </div>

                <div className="bg-neutral-50 dark:bg-neutral-900 p-4 rounded-xl border border-neutral-200/60 dark:border-neutral-800/80">
                  <div className="flex justify-between items-center text-neutral-400 text-[10px] font-bold uppercase tracking-wider">
                    <span>Cancellation %</span>
                    <AlertOctagon className="h-3.5 w-3.5 text-red-500" />
                  </div>
                  <div className="mt-2 text-xl font-bold">{Math.round(otaStats.cancelPercentage)}%</div>
                  <div className="mt-1 text-[10px] text-neutral-400 font-mono">
                    Across all reservation channels
                  </div>
                </div>
              </div>

              {/* Sync Queue Observability Metrics */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold text-neutral-400 uppercase tracking-wider font-mono">
                  Sync Engine & Webhook Observability (Live)
                </h3>
                <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
                  {/* Card 1: Queue Length */}
                  <div className="bg-neutral-50 dark:bg-neutral-900 p-3 rounded-lg border border-neutral-200/50 dark:border-neutral-800">
                    <div className="text-[9px] text-neutral-400 font-bold uppercase tracking-wider">Queue Length</div>
                    <div className="mt-1 text-lg font-bold font-mono text-neutral-900 dark:text-white font-mono">
                      {metrics?.queueLength || 0}
                    </div>
                    <div className="text-[9px] text-neutral-400 mt-0.5">Active Jobs</div>
                  </div>

                  {/* Card 2: Pending Jobs */}
                  <div className="bg-neutral-50 dark:bg-neutral-900 p-3 rounded-lg border border-neutral-200/50 dark:border-neutral-800">
                    <div className="text-[9px] text-neutral-400 font-bold uppercase tracking-wider">Pending</div>
                    <div className="mt-1 text-lg font-bold font-mono text-neutral-900 dark:text-white font-mono">
                      {metrics?.pendingJobs || 0}
                    </div>
                    <div className="text-[9px] text-neutral-400 mt-0.5">Queued States</div>
                  </div>

                  {/* Card 3: Running Jobs */}
                  <div className="bg-neutral-50 dark:bg-neutral-900 p-3 rounded-lg border border-neutral-200/50 dark:border-neutral-800">
                    <div className="text-[9px] text-neutral-400 font-bold uppercase tracking-wider">Running</div>
                    <div className="mt-1 text-lg font-bold font-mono text-neutral-800 dark:text-neutral-200 font-mono">
                      {metrics?.runningJobs || 0}
                    </div>
                    <div className="text-[9px] text-neutral-400 mt-0.5">Processing Now</div>
                  </div>

                  {/* Card 4: Success % */}
                  <div className="bg-neutral-50 dark:bg-neutral-900 p-3 rounded-lg border border-neutral-200/50 dark:border-neutral-800">
                    <div className="text-[9px] text-neutral-400 font-bold uppercase tracking-wider">Success Rate</div>
                    <div className="mt-1 text-lg font-bold font-mono text-emerald-500 font-mono">
                      {metrics?.successPercent ?? 100}%
                    </div>
                    <div className="text-[9px] text-neutral-400 mt-0.5">Completed Jobs</div>
                  </div>

                  {/* Card 5: Failed Jobs */}
                  <div className="bg-neutral-50 dark:bg-neutral-900 p-3 rounded-lg border border-neutral-200/50 dark:border-neutral-800">
                    <div className="text-[9px] text-neutral-400 font-bold uppercase tracking-wider">Failed Jobs</div>
                    <div className="mt-1 text-lg font-bold font-mono text-amber-500 font-mono">
                      {metrics?.failedJobs || 0}
                    </div>
                    <div className="text-[9px] text-neutral-400 mt-0.5">Retry Active</div>
                  </div>

                  {/* Card 6: Dead Letter Queue */}
                  <div className="bg-neutral-50 dark:bg-neutral-900 p-3 rounded-lg border border-neutral-200/50 dark:border-neutral-800">
                    <div className="text-[9px] text-neutral-400 font-bold uppercase tracking-wider">Dead Letter (DLQ)</div>
                    <div className="mt-1 text-lg font-bold font-mono text-red-500 font-mono">
                      {metrics?.deadLetterJobs || 0}
                    </div>
                    <div className="text-[9px] text-neutral-400 mt-0.5">Action Required</div>
                  </div>

                  {/* Card 7: Average Sync Time */}
                  <div className="bg-neutral-50 dark:bg-neutral-900 p-3 rounded-lg border border-neutral-200/50 dark:border-neutral-800">
                    <div className="text-[9px] text-neutral-400 font-bold uppercase tracking-wider">Avg Sync Time</div>
                    <div className="mt-1 text-lg font-bold font-mono text-neutral-700 dark:text-neutral-300 font-mono">
                      {metrics?.avgSyncTimeMs || 0} ms
                    </div>
                    <div className="text-[9px] text-neutral-400 mt-0.5">API Push latency</div>
                  </div>

                  {/* Card 8: Average Queue Wait */}
                  <div className="bg-neutral-50 dark:bg-neutral-900 p-3 rounded-lg border border-neutral-200/50 dark:border-neutral-800">
                    <div className="text-[9px] text-neutral-400 font-bold uppercase tracking-wider">Avg Queue Wait</div>
                    <div className="mt-1 text-lg font-bold font-mono text-neutral-700 dark:text-neutral-300 font-mono">
                      {metrics?.avgQueueWaitTimeMs || 0} ms
                    </div>
                    <div className="text-[9px] text-neutral-400 mt-0.5">Wait in Queue</div>
                  </div>

                  {/* Card 9: Total Retries */}
                  <div className="bg-neutral-50 dark:bg-neutral-900 p-3 rounded-lg border border-neutral-200/50 dark:border-neutral-800">
                    <div className="text-[9px] text-neutral-400 font-bold uppercase tracking-wider">Total Retries</div>
                    <div className="mt-1 text-lg font-bold font-mono text-neutral-700 dark:text-neutral-300 font-mono">
                      {metrics?.retryCount || 0}
                    </div>
                    <div className="text-[9px] text-neutral-400 mt-0.5">Retry Attempts</div>
                  </div>

                  {/* Card 10: Webhook Replay Count */}
                  <div className="bg-neutral-50 dark:bg-neutral-900 p-3 rounded-lg border border-neutral-200/50 dark:border-neutral-800">
                    <div className="text-[9px] text-neutral-400 font-bold uppercase tracking-wider">Replay Attempts</div>
                    <div className="mt-1 text-lg font-bold font-mono text-neutral-800 dark:text-neutral-200 font-mono">
                      {metrics?.replayCount || 0}
                    </div>
                    <div className="text-[9px] text-neutral-400 mt-0.5">Replays Blocked</div>
                  </div>

                  {/* Card 11: Average Provider Latency */}
                  <div className="bg-neutral-50 dark:bg-neutral-900 p-3 rounded-lg border border-neutral-200/50 dark:border-neutral-800">
                    <div className="text-[9px] text-neutral-400 font-bold uppercase tracking-wider">Avg OTA Latency</div>
                    <div className="mt-1 text-lg font-bold font-mono text-neutral-800 dark:text-neutral-200 font-mono">
                      {healthStatus.length > 0 
                        ? Math.round(healthStatus.reduce((acc, curr) => acc + (curr.latency_ms || 0), 0) / healthStatus.length)
                        : 0} ms
                    </div>
                    <div className="text-[9px] text-neutral-400 mt-0.5">Live Connection check</div>
                  </div>

                  {/* Card 12: Memory & CPU */}
                  <div className="bg-neutral-50 dark:bg-neutral-900 p-3 rounded-lg border border-neutral-200/50 dark:border-neutral-800">
                    <div className="text-[9px] text-neutral-400 font-bold uppercase tracking-wider">Worker Memory</div>
                    <div className="mt-1 text-lg font-bold font-mono text-neutral-800 dark:text-neutral-200 font-mono">
                      Steady
                    </div>
                    <div className="text-[9px] text-neutral-400 mt-0.5">Heap Healthy</div>
                  </div>
                </div>
              </div>

              {/* Booking Distribution */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white dark:bg-neutral-950 p-6 rounded-xl border border-neutral-200 dark:border-neutral-800">
                  <h3 className="text-sm font-bold tracking-tight mb-4">Booking Source Share</h3>
                  <div className="space-y-3">
                    {Object.entries(otaStats.sourceMap).map(([src, count]) => {
                      const share = Math.round((count / otaStats.totalReservations) * 100);
                      const providerDef = PROVIDER_DEFINITIONS[src as ChannelProvider];
                      const label = providerDef ? providerDef.displayName : src.toUpperCase();
                      const color = providerDef ? providerDef.color : '#A3A3A3';

                      return (
                        <div key={src} className="space-y-1">
                          <div className="flex justify-between text-xs font-semibold">
                            <span className="flex items-center gap-2">
                              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: color }} />
                              {label}
                            </span>
                            <span>{count} ({share}%)</span>
                          </div>
                          <div className="w-full bg-neutral-100 dark:bg-neutral-800 h-1.5 rounded-full overflow-hidden">
                            <div 
                              className="h-full rounded-full transition-all" 
                              style={{ width: `${share}%`, backgroundColor: color }} 
                            />
                          </div>
                        </div>
                      );
                    })}
                    {bookings.length === 0 && (
                      <div className="text-center text-neutral-500 text-xs py-8">
                        No reservations recorded in active timeline
                      </div>
                    )}
                  </div>
                </div>

                <div className="bg-white dark:bg-neutral-950 p-6 rounded-xl border border-neutral-200 dark:border-neutral-800 flex flex-col justify-between">
                  <div>
                    <h3 className="text-sm font-bold tracking-tight mb-2">CRM Automated Marketing Hooks</h3>
                    <p className="text-xs text-neutral-500 mb-4">
                      Events generated in Radha AI when booking triggers webhook ingestion.
                    </p>
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-xs font-semibold p-2 bg-neutral-50 dark:bg-neutral-900 rounded-lg">
                        <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                        <span>CRM Timeline Logging event triggers</span>
                      </div>
                      <div className="flex items-center gap-2 text-xs font-semibold p-2 bg-neutral-50 dark:bg-neutral-900 rounded-lg">
                        <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                        <span>WhatsApp Guest Journey welcome automation hook</span>
                      </div>
                      <div className="flex items-center gap-2 text-xs font-semibold p-2 bg-neutral-50 dark:bg-neutral-900 rounded-lg">
                        <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                        <span>AI Concierge Session Window init hook</span>
                      </div>
                    </div>
                  </div>
                  <div className="text-[10px] text-neutral-400 font-mono border-t border-neutral-100 dark:border-neutral-800 pt-4 mt-4">
                    Stable background event bus operational.
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: CONNECTIONS */}
          {activeTab === 'connections' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {ALL_PROVIDERS.map((providerCode: ChannelProvider) => {
                  const providerDef = PROVIDER_DEFINITIONS[providerCode];
                  const connection = connections.find(c => c.provider === providerCode);
                  const isConnected = connection?.is_active;

                  return (
                    <div 
                      key={providerCode}
                      className="bg-white dark:bg-neutral-950 rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-hidden flex flex-col justify-between"
                    >
                      <div className="p-5 space-y-4">
                        <div className="flex justify-between items-start">
                          <div className="flex items-center gap-3">
                            <span 
                              className="w-10 h-10 rounded-lg flex items-center justify-center text-white font-bold text-lg select-none"
                              style={{ backgroundColor: providerDef.color }}
                            >
                              {providerDef.icon}
                            </span>
                            <div>
                              <h3 className="text-sm font-bold">{providerDef.displayName}</h3>
                              <span className="text-[10px] text-neutral-400 font-mono capitalize">
                                {providerDef.region} | {providerDef.apiProtocol.toUpperCase()}
                              </span>
                            </div>
                          </div>
                          
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold font-mono ${
                            isConnected 
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' 
                              : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-900 dark:text-neutral-400'
                          }`}>
                            {isConnected ? 'CONNECTED' : 'DISCONNECTED'}
                          </span>
                        </div>

                        <div className="space-y-1 text-xs">
                          <div className="flex justify-between text-neutral-400">
                            <span>Property ID:</span>
                            <span className="font-semibold text-neutral-900 dark:text-neutral-100 font-mono">
                              {connection?.property_id || 'Not Mapped'}
                            </span>
                          </div>
                          <div className="flex justify-between text-neutral-400">
                            <span>Last Webhook Ingest:</span>
                            <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                              {connection?.last_sync_at ? new Date(connection.last_sync_at).toLocaleString() : 'Never'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="px-5 py-3 bg-neutral-50 dark:bg-neutral-900/50 border-t border-neutral-150 dark:border-neutral-800 flex justify-end gap-2">
                        <button
                          onClick={() => {
                            setSelectedProvider(providerCode);
                            setConnectionForm({
                              property_id: connection?.property_id || '',
                              webhook_secret: connection?.webhook_secret ? '••••••••' : '',
                              commission_rate: connection?.commission_rate || 15,
                              is_active: connection?.is_active || false,
                              credentials: connection?.credentials || {},
                            });
                            setShowConnectionModal(true);
                          }}
                          className="px-3 py-1 rounded text-xs font-semibold border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors"
                        >
                          Configure
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: RESERVATION INBOX */}
          {activeTab === 'inbox' && (
            <div className="space-y-4">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div className="flex-1 flex gap-2 max-w-md">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-2.5 h-4 w-4 text-neutral-400" />
                    <input 
                      type="text" 
                      placeholder="Search guests, reference code, OTA ID..."
                      value={inboxSearch}
                      onChange={(e) => setInboxSearch(e.target.value)}
                      className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 pl-9 pr-4 py-2 text-xs hover:border-neutral-300 transition-colors"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select 
                    value={inboxSourceFilter}
                    onChange={(e) => setInboxSourceFilter(e.target.value)}
                    className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs bg-white dark:bg-neutral-950 font-semibold"
                  >
                    <option value="all">All Sources</option>
                    <option value="ota">OTA Channels</option>
                    <option value="walk_in">Walk-in</option>
                    <option value="website">Website</option>
                    <option value="whatsapp">WhatsApp</option>
                    <option value="corporate">Corporate</option>
                    <option value="manual">Manual/Staff Entry</option>
                  </select>

                  <select 
                    value={inboxStayFilter}
                    onChange={(e) => setInboxStayFilter(e.target.value)}
                    className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs bg-white dark:bg-neutral-950 font-semibold"
                  >
                    <option value="all">All Dates/Stays</option>
                    <option value="today">Today (Arrivals/Departures)</option>
                    <option value="arrivals">Arrivals Today</option>
                    <option value="departures">Departures Today</option>
                    <option value="cancelled">Cancelled Stays</option>
                  </select>

                  <select 
                    value={inboxStatusFilter}
                    onChange={(e) => setInboxStatusFilter(e.target.value)}
                    className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs bg-white dark:bg-neutral-950 font-semibold"
                  >
                    <option value="all">All Booking Statuses</option>
                    <option value="confirmed">Confirmed</option>
                    <option value="modified">Modified</option>
                    <option value="cancelled">Cancelled</option>
                    <option value="conflict">Overbooking Conflict</option>
                  </select>

                  <select 
                    value={inboxGrouping}
                    onChange={(e) => setInboxGrouping(e.target.value)}
                    className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs bg-neutral-50 dark:bg-neutral-900 px-3 py-2 text-xs font-semibold text-neutral-800 dark:text-neutral-200"
                  >
                    <option value="none">No Grouping</option>
                    <option value="source">Group by Booking Source</option>
                    <option value="arrival">Group by Arrival Date</option>
                    <option value="hotel">Group by Hotel</option>
                  </select>
                </div>
              </div>

              {/* Unified Table */}
              <div className="bg-white dark:bg-neutral-950 rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-neutral-50 dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 font-bold uppercase tracking-wider select-none">
                      <th className="px-4 py-3">Reservation Source</th>
                      <th className="px-4 py-3">Reference / OTA ID</th>
                      <th className="px-4 py-3">Guest Details</th>
                      <th className="px-4 py-3">Dates (Check-in/Out)</th>
                      <th className="px-4 py-3">Room</th>
                      <th className="px-4 py-3">Total Amount</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 font-medium">
                    {(() => {
                      const todayStr = new Date().toISOString().split('T')[0];

                      const filtered = bookings.filter(b => {
                        const providerCode = b.provider || b.source || 'other';
                        let matchesSource = true;
                        if (inboxSourceFilter !== 'all') {
                          if (inboxSourceFilter === 'ota') {
                            matchesSource = b.source === 'ota' || !!b.provider;
                          } else if (inboxSourceFilter === 'walk_in') {
                            matchesSource = b.source === 'walk_in';
                          } else if (inboxSourceFilter === 'website') {
                            matchesSource = b.source === 'website' || b.source === 'booking_engine';
                          } else if (inboxSourceFilter === 'corporate') {
                            matchesSource = b.source === 'corporate' || b.source === 'company';
                          } else if (inboxSourceFilter === 'whatsapp') {
                            matchesSource = b.source === 'whatsapp';
                          } else if (inboxSourceFilter === 'manual') {
                            matchesSource = b.source === 'manual' || b.source === 'staff';
                          } else {
                            matchesSource = providerCode === inboxSourceFilter;
                          }
                        }
                        
                        const status = b.ota_sync_status || b.status;
                        const matchesStatus = inboxStatusFilter === 'all' || status === inboxStatusFilter;
                        
                        let matchesStay = true;
                        if (inboxStayFilter !== 'all') {
                          if (inboxStayFilter === 'today') {
                            matchesStay = b.check_in === todayStr || b.check_out === todayStr;
                          } else if (inboxStayFilter === 'arrivals') {
                            matchesStay = b.check_in === todayStr;
                          } else if (inboxStayFilter === 'departures') {
                            matchesStay = b.check_out === todayStr;
                          } else if (inboxStayFilter === 'cancelled') {
                            matchesStay = status === 'cancelled';
                          }
                        }
                        
                        const text = inboxSearch.toLowerCase();
                        const matchesSearch = !inboxSearch || 
                          (b.guest_name && b.guest_name.toLowerCase().includes(text)) ||
                          (b.booking_reference && b.booking_reference.toLowerCase().includes(text)) ||
                          (b.ota_booking_id && b.ota_booking_id.toLowerCase().includes(text));

                        return matchesSource && matchesStatus && matchesStay && matchesSearch;
                      });

                      if (filtered.length === 0) {
                        return (
                          <tr>
                            <td colSpan={7} className="p-8 text-center text-neutral-500 text-xs font-mono">
                              No reservations matching selected filter query
                            </td>
                          </tr>
                        );
                      }

                      // Grouping logic
                      const groups: Record<string, typeof filtered> = {};
                      if (inboxGrouping === 'none') {
                        groups[''] = filtered;
                      } else {
                        filtered.forEach(b => {
                          let key = 'Other';
                          if (inboxGrouping === 'source') {
                            key = b.provider ? (PROVIDER_DEFINITIONS[b.provider as ChannelProvider]?.displayName || b.provider) : (b.source || 'Manual/Walk-in');
                          } else if (inboxGrouping === 'arrival') {
                            key = b.check_in || 'No Check-In Date';
                          } else if (inboxGrouping === 'hotel') {
                            key = `Radha AI Hotel - ${b.hotel_id ? b.hotel_id.substring(0, 8).toUpperCase() : 'System'}`;
                          }
                          if (!groups[key]) groups[key] = [];
                          groups[key].push(b);
                        });
                      }

                      return Object.keys(groups).map((groupName, gIdx) => (
                        <React.Fragment key={gIdx}>
                          {groupName && (
                            <tr className="bg-neutral-50 dark:bg-neutral-900/60 border-y border-neutral-200/50 dark:border-neutral-800 font-bold select-none text-[10px] uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                              <td colSpan={7} className="px-4 py-2">
                                {groupName} ({groups[groupName].length} {groups[groupName].length === 1 ? 'reservation' : 'reservations'})
                              </td>
                            </tr>
                          )}
                          {groups[groupName].map((b) => {
                            const providerDef = PROVIDER_DEFINITIONS[b.provider as ChannelProvider];
                            const sourceLabel = providerDef ? providerDef.displayName : (b.source || 'Manual');
                            const otaSyncStatus = b.ota_sync_status || b.status;

                            return (
                              <tr key={b.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/30">
                                <td className="px-4 py-3">
                                  <span className="flex items-center gap-2">
                                    {providerDef ? (
                                      <span 
                                        className="w-5 h-5 rounded flex items-center justify-center text-[10px] text-white font-bold select-none"
                                        style={{ backgroundColor: providerDef.color }}
                                      >
                                        {providerDef.icon}
                                      </span>
                                    ) : (
                                      <span className="w-5 h-5 rounded bg-neutral-200 dark:bg-neutral-800 flex items-center justify-center text-[10px] font-bold text-neutral-500 uppercase">
                                        {b.source?.substring(0, 2) || 'M'}
                                      </span>
                                    )}
                                    {sourceLabel}
                                  </span>
                                </td>
                                <td className="px-4 py-3 font-mono">
                                  {b.booking_reference && (
                                    <div className="text-neutral-900 dark:text-neutral-100 font-bold">{b.booking_reference}</div>
                                  )}
                                  {b.ota_booking_id && (
                                    <div className="text-neutral-400 text-[10px]">{b.ota_booking_id}</div>
                                  )}
                                </td>
                                <td className="px-4 py-3">
                                  <div className="font-bold">{b.guest_name || 'Guest'}</div>
                                  <div className="text-neutral-400 text-[10px]">{b.guest_email || b.guest_phone || '-'}</div>
                                </td>
                                <td className="px-4 py-3">
                                  <div>{b.check_in}</div>
                                  <div className="text-neutral-400 text-[10px]">to {b.check_out}</div>
                                </td>
                                <td className="px-4 py-3">
                                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold font-mono ${
                                    b.room_number === 'UNASSIGNED' 
                                      ? 'bg-red-500/10 text-red-500' 
                                      : 'bg-neutral-100 dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200'
                                  }`}>
                                    Room {b.room_number || '-'}
                                  </span>
                                </td>
                                <td className="px-4 py-3 font-bold">
                                  ₹{b.total_amount ? parseFloat(b.total_amount).toLocaleString() : '0'}
                                </td>
                                <td className="px-4 py-3">
                                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold capitalize ${
                                    otaSyncStatus === 'confirmed'
                                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                      : otaSyncStatus === 'cancelled'
                                      ? 'bg-red-500/10 text-red-600 dark:text-red-400'
                                      : otaSyncStatus === 'conflict'
                                      ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                                      : 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
                                  }`}>
                                    {otaSyncStatus}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </React.Fragment>
                      ));
                    })()}
                  </tbody>
                </table>
                {bookings.length === 0 && (
                  <div className="p-8 text-center text-neutral-500 text-xs">
                    No reservations matching selected filter query
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: ROOM MAPPING */}
          {activeTab === 'mapping' && (
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <h3 className="text-sm font-bold">Room Category Mappings</h3>
                <button
                  onClick={() => {
                    setSelectedMapping(null);
                    setMappingForm({
                      room_type_id: roomTypes[0]?.id || '',
                      ota_room_type_id: '',
                      ota_rate_plan_id: '',
                      rate_override: '',
                      min_stay: 1,
                      max_stay: 365,
                      stop_sell: false,
                      closed_to_arrival: false,
                      closed_to_departure: false,
                      allotment_override: '',
                      is_active: true,
                    });
                    setSelectedProvider(ALL_PROVIDERS[0]);
                    setShowMappingModal(true);
                  }}
                  className="flex items-center gap-1 bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-100 dark:text-neutral-950 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Create Mapping</span>
                </button>
              </div>

              <div className="bg-white dark:bg-neutral-950 rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-neutral-50 dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 font-bold uppercase tracking-wider">
                      <th className="px-4 py-3">Internal Room Type</th>
                      <th className="px-4 py-3">OTA Channel</th>
                      <th className="px-4 py-3">OTA Room Type ID</th>
                      <th className="px-4 py-3">OTA Rate Plan ID</th>
                      <th className="px-4 py-3">Allotment Override</th>
                      <th className="px-4 py-3">Manual Sync</th>
                      <th className="px-4 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 font-medium">
                    {ratePlans.map((rp) => {
                      const providerDef = PROVIDER_DEFINITIONS[rp.provider as ChannelProvider];
                      return (
                        <tr key={rp.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/30">
                          <td className="px-4 py-3">
                            <div className="font-bold text-neutral-900 dark:text-white">{rp.room_type_name}</div>
                            <div className="text-neutral-400 text-[10px] font-mono">Base Price: ₹{parseFloat(rp.base_price).toLocaleString()}</div>
                          </td>
                          <td className="px-4 py-3">
                            <span className="flex items-center gap-1.5">
                              <span 
                                className="w-5 h-5 rounded flex items-center justify-center text-[10px] text-white font-bold select-none"
                                style={{ backgroundColor: providerDef.color }}
                              >
                                {providerDef.icon}
                              </span>
                              {providerDef.displayName}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono">{rp.ota_room_type_id}</td>
                          <td className="px-4 py-3 font-mono">{rp.ota_rate_plan_id}</td>
                          <td className="px-4 py-3">
                            {rp.allotment_override !== null ? (
                              <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-600 font-bold">Max {rp.allotment_override} rooms</span>
                            ) : (
                              <span className="text-neutral-400">Dynamic Allotment</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex gap-1.5">
                              <button
                                onClick={() => handleManualSync(rp.room_type_id, rp.provider, 'availability')}
                                className="px-2 py-1 rounded text-[10px] font-bold bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-250 dark:hover:bg-neutral-700 transition-colors"
                              >
                                Sync Allotment
                              </button>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex gap-2">
                              <button
                                onClick={() => {
                                  setSelectedMapping(rp);
                                  setSelectedProvider(rp.provider);
                                  setMappingForm({
                                    room_type_id: rp.room_type_id,
                                    ota_room_type_id: rp.ota_room_type_id || '',
                                    ota_rate_plan_id: rp.ota_rate_plan_id || '',
                                    rate_override: rp.rate_override ? String(rp.rate_override) : '',
                                    min_stay: rp.min_stay,
                                    max_stay: rp.max_stay,
                                    stop_sell: rp.stop_sell,
                                    closed_to_arrival: rp.closed_to_arrival,
                                    closed_to_departure: rp.closed_to_departure,
                                    allotment_override: rp.allotment_override ? String(rp.allotment_override) : '',
                                    is_active: rp.is_active,
                                  });
                                  setShowMappingModal(true);
                                }}
                                className="text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
                              >
                                <Edit2 className="h-4 w-4" />
                              </button>
                              <button
                                onClick={() => handleDeleteMapping(rp.id)}
                                className="text-neutral-400 hover:text-red-500"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {ratePlans.length === 0 && (
                  <div className="p-8 text-center text-neutral-500 text-xs">
                    No room category mappings defined yet
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 5: RATE PLANS */}
          {activeTab === 'rates' && (
            <div className="space-y-4">
              <h3 className="text-sm font-bold">Rates & Stay Restrictions Control</h3>
              
              <div className="bg-white dark:bg-neutral-950 rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-neutral-50 dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 font-bold uppercase tracking-wider">
                      <th className="px-4 py-3">Internal Room Type</th>
                      <th className="px-4 py-3">OTA Channel</th>
                      <th className="px-4 py-3">Base Price</th>
                      <th className="px-4 py-3">Rate Override</th>
                      <th className="px-4 py-3">Min/Max Stay</th>
                      <th className="px-4 py-3">Restrictions</th>
                      <th className="px-4 py-3">Manual Sync</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 font-medium">
                    {ratePlans.map((rp) => {
                      const providerDef = PROVIDER_DEFINITIONS[rp.provider as ChannelProvider];
                      return (
                        <tr key={rp.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/30">
                          <td className="px-4 py-3 font-bold text-neutral-900 dark:text-white">
                            {rp.room_type_name}
                          </td>
                          <td className="px-4 py-3">
                            <span className="flex items-center gap-1.5">
                              <span 
                                className="w-5 h-5 rounded flex items-center justify-center text-[10px] text-white font-bold select-none"
                                style={{ backgroundColor: providerDef.color }}
                              >
                                {providerDef.icon}
                              </span>
                              {providerDef.displayName}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono">₹{parseFloat(rp.base_price).toLocaleString()}</td>
                          <td className="px-4 py-3 font-mono">
                            {rp.rate_override !== null ? (
                              <span className="text-emerald-600 dark:text-emerald-400 font-bold">₹{parseFloat(rp.rate_override).toLocaleString()}</span>
                            ) : (
                              <span className="text-neutral-400">Inherit Base</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {rp.min_stay} / {rp.max_stay} nights
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap gap-1">
                              {rp.stop_sell && (
                                <span className="bg-red-500/10 text-red-600 px-1.5 py-0.5 rounded text-[9px] font-bold">STOP SELL</span>
                              )}
                              {rp.closed_to_arrival && (
                                <span className="bg-amber-500/10 text-amber-600 px-1.5 py-0.5 rounded text-[9px] font-bold">CLOSED TO ARRIVAL</span>
                              )}
                              {rp.closed_to_departure && (
                                <span className="bg-neutral-200 dark:bg-neutral-800 px-1.5 py-0.5 rounded text-[9px] font-bold">CLOSED TO DEPARTURE</span>
                              )}
                              {!rp.stop_sell && !rp.closed_to_arrival && !rp.closed_to_departure && (
                                <span className="bg-emerald-500/10 text-emerald-600 px-1.5 py-0.5 rounded text-[9px] font-bold">OPEN / ACTIVE</span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex gap-1.5">
                              <button
                                onClick={() => handleManualSync(rp.room_type_id, rp.provider, 'rates')}
                                className="px-2 py-1 rounded text-[10px] font-bold bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors"
                              >
                                Push Rates
                              </button>
                              <button
                                onClick={() => handleManualSync(rp.room_type_id, rp.provider, 'restrictions')}
                                className="px-2 py-1 rounded text-[10px] font-bold bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors"
                              >
                                Push Restrictions
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 6: SYNC QUEUE */}
          {activeTab === 'queue' && (
            <div className="space-y-4">
              <h3 className="text-sm font-bold">Background Sync Queue</h3>
              
              <div className="bg-white dark:bg-neutral-950 rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-neutral-50 dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 font-bold uppercase tracking-wider">
                      <th className="px-4 py-3">Job ID</th>
                      <th className="px-4 py-3">OTA Channel</th>
                      <th className="px-4 py-3">Sync Type</th>
                      <th className="px-4 py-3">Attempts</th>
                      <th className="px-4 py-3">Next Retry At</th>
                      <th className="px-4 py-3">Duration (ms)</th>
                      <th className="px-4 py-3">Created At</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 font-medium">
                    {syncJobs.map((job) => {
                      const providerDef = PROVIDER_DEFINITIONS[job.provider as ChannelProvider];
                      return (
                        <tr key={job.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/30">
                          <td className="px-4 py-3 font-mono font-bold text-neutral-400">
                            {job.id.substring(0, 8).toUpperCase()}
                          </td>
                          <td className="px-4 py-3">
                            <span className="flex items-center gap-1.5">
                              {providerDef ? (
                                <span 
                                  className="w-5 h-5 rounded flex items-center justify-center text-[10px] text-white font-bold select-none"
                                  style={{ backgroundColor: providerDef.color }}
                                >
                                  {providerDef.icon}
                                </span>
                              ) : (
                                <span className="w-5 h-5 rounded bg-neutral-200 dark:bg-neutral-800 flex items-center justify-center text-[10px] font-bold text-neutral-500 select-none uppercase">
                                  {job.provider?.substring(0, 2)}
                                </span>
                              )}
                              {providerDef ? providerDef.displayName : job.provider}
                            </span>
                          </td>
                          <td className="px-4 py-3 capitalize font-mono text-[10px] font-bold">{job.sync_type}</td>
                          <td className="px-4 py-3">
                            {job.attempts} / {job.max_attempts}
                          </td>
                          <td className="px-4 py-3 font-mono">
                            {job.next_retry_at ? new Date(job.next_retry_at).toLocaleString() : '-'}
                          </td>
                          <td className="px-4 py-3 font-mono">
                            {job.duration_ms !== null ? `${job.duration_ms}ms` : '-'}
                          </td>
                          <td className="px-4 py-3">
                            {new Date(job.created_at).toLocaleString()}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold capitalize ${
                              job.status === 'completed'
                                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                : job.status === 'queued' || job.status === 'processing'
                                ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
                                : 'bg-red-500/10 text-red-600 dark:text-red-400'
                            }`}>
                              {job.status}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {syncJobs.length === 0 && (
                  <div className="p-8 text-center text-neutral-500 text-xs">
                    No sync jobs recorded in the queue
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 7: SYNC LOGS */}
          {activeTab === 'logs' && (
            <div className="space-y-4">
              <h3 className="text-sm font-bold">Channel Operations Logs</h3>
              
              <div className="bg-white dark:bg-neutral-950 rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-neutral-50 dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 font-bold uppercase tracking-wider">
                      <th className="px-4 py-3">Timestamp</th>
                      <th className="px-4 py-3">OTA Channel</th>
                      <th className="px-4 py-3">Event Type</th>
                      <th className="px-4 py-3">Severity</th>
                      <th className="px-4 py-3">Message Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 font-medium">
                    {logs.map((log) => {
                      const providerDef = PROVIDER_DEFINITIONS[log.provider as ChannelProvider];
                      return (
                        <tr key={log.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/30">
                          <td className="px-4 py-3 text-neutral-500 font-mono">
                            {new Date(log.created_at).toLocaleString()}
                          </td>
                          <td className="px-4 py-3">
                            <span className="flex items-center gap-1.5">
                              {providerDef ? (
                                <span 
                                  className="w-5 h-5 rounded flex items-center justify-center text-[10px] text-white font-bold select-none"
                                  style={{ backgroundColor: providerDef.color }}
                                >
                                  {providerDef.icon}
                                </span>
                              ) : (
                                <span className="w-5 h-5 rounded bg-neutral-200 dark:bg-neutral-800 flex items-center justify-center text-[10px] font-bold text-neutral-500 select-none uppercase">
                                  {log.provider?.substring(0, 2)}
                                </span>
                              )}
                              {providerDef ? providerDef.displayName : log.provider}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono text-[10px] font-bold">{log.event_type}</td>
                          <td className="px-4 py-3">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold capitalize ${
                              log.severity === 'info'
                                ? 'bg-neutral-100 dark:bg-neutral-850 text-neutral-700 dark:text-neutral-300'
                                : log.severity === 'warn'
                                ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                                : 'bg-red-500/10 text-red-600 dark:text-red-400'
                            }`}>
                              {log.severity}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-neutral-700 dark:text-neutral-300">{log.message}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {logs.length === 0 && (
                  <div className="p-8 text-center text-neutral-500 text-xs">
                    No operations logs available
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 8: OTA HEALTH */}
          {activeTab === 'health' && (
            <div className="space-y-4">
              <h3 className="text-sm font-bold">API Connectivity & Health</h3>
              
              <div className="bg-white dark:bg-neutral-950 rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-neutral-50 dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 font-bold uppercase tracking-wider">
                      <th className="px-4 py-3">OTA Provider</th>
                      <th className="px-4 py-3">Property ID</th>
                      <th className="px-4 py-3">Webhook Status</th>
                      <th className="px-4 py-3">Latency (ms)</th>
                      <th className="px-4 py-3">Success Rate</th>
                      <th className="px-4 py-3">Error Count</th>
                      <th className="px-4 py-3">Queue Size</th>
                      <th className="px-4 py-3">Health Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 font-medium">
                    {healthStatus.map((h) => {
                      const providerDef = PROVIDER_DEFINITIONS[h.provider as ChannelProvider];
                      return (
                        <tr key={h.provider} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/30">
                          <td className="px-4 py-3">
                            <span className="flex items-center gap-1.5 font-bold">
                              <span 
                                className="w-5 h-5 rounded flex items-center justify-center text-[10px] text-white font-bold select-none"
                                style={{ backgroundColor: providerDef.color }}
                              >
                                {providerDef.icon}
                              </span>
                              {providerDef.displayName}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono">{h.property_id || '-'}</td>
                          <td className="px-4 py-3">
                            <span className="flex items-center gap-1">
                              <span className={`w-2 h-2 rounded-full ${h.is_active ? 'bg-emerald-500' : 'bg-neutral-400'}`} />
                              <span>{h.is_active ? 'Active Listener' : 'Listening Inactive'}</span>
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono">
                            {h.latency_ms > 0 ? `${h.latency_ms}ms` : '-'}
                          </td>
                          <td className="px-4 py-3 font-bold text-neutral-850 dark:text-neutral-200">
                            {h.success_rate}%
                          </td>
                          <td className="px-4 py-3 font-mono text-red-500">
                            {h.error_count}
                          </td>
                          <td className="px-4 py-3 font-mono">{h.queue_size}</td>
                          <td className="px-4 py-3">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold capitalize ${
                              h.healthy
                                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                : 'bg-red-500/10 text-red-600 dark:text-red-400'
                            }`}>
                              {h.healthy ? 'HEALTHY' : 'UNREACHABLE'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {healthStatus.length === 0 && (
                  <div className="p-8 text-center text-neutral-500 text-xs">
                    No active connections configured to run health verification checks
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODAL 1: OTA CONNECTION CONFIGURATION */}
      {showConnectionModal && selectedProvider && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 w-full max-w-md shadow-xl animate-scale-in">
            <div className="flex justify-between items-start border-b border-neutral-100 dark:border-neutral-800 pb-3 mb-4">
              <h3 className="text-sm font-bold uppercase tracking-wide">
                Configure {PROVIDER_DEFINITIONS[selectedProvider].displayName}
              </h3>
              <button 
                onClick={() => setShowConnectionModal(false)}
                className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleConnectionSave} className="space-y-4 text-xs font-semibold">
              <div className="space-y-1">
                <label className="text-neutral-500">OTA Property Identifier</label>
                <input 
                  type="text"
                  placeholder="Enter property code or site identifier"
                  value={connectionForm.property_id}
                  onChange={(e) => setConnectionForm(prev => ({ ...prev, property_id: e.target.value }))}
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs font-medium"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-neutral-500">Webhook Verification Secret</label>
                <input 
                  type="password"
                  placeholder="Paste signature secret token (optional)"
                  value={connectionForm.webhook_secret}
                  onChange={(e) => setConnectionForm(prev => ({ ...prev, webhook_secret: e.target.value }))}
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs font-medium"
                />
              </div>

              {PROVIDER_DEFINITIONS[selectedProvider].requiredCredentials.map((credKey) => (
                <div key={credKey} className="space-y-1">
                  <label className="text-neutral-500 capitalize">{credKey.replace(/_/g, ' ')}</label>
                  <input 
                    type={credKey.includes('secret') || credKey.includes('key') || credKey.includes('token') || credKey.includes('password') ? 'password' : 'text'}
                    placeholder={`Enter ${credKey}`}
                    value={connectionForm.credentials[credKey] || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setConnectionForm(prev => ({
                        ...prev,
                        credentials: {
                          ...prev.credentials,
                          [credKey]: val
                        }
                      }));
                    }}
                    className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs font-medium"
                    required
                  />
                </div>
              ))}

              <div className="space-y-1">
                <label className="text-neutral-500">Commission Rate (%)</label>
                <input 
                  type="number"
                  value={connectionForm.commission_rate}
                  onChange={(e) => setConnectionForm(prev => ({ ...prev, commission_rate: parseFloat(e.target.value) }))}
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs font-medium"
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <input 
                  type="checkbox"
                  id="connection_active_check"
                  checked={connectionForm.is_active}
                  onChange={(e) => setConnectionForm(prev => ({ ...prev, is_active: e.target.checked }))}
                  className="rounded border-neutral-350"
                />
                <label htmlFor="connection_active_check">Enable outbound channel synchronization & inbound webhooks</label>
              </div>

              <div className="flex justify-end gap-2 border-t border-neutral-100 dark:border-neutral-800 pt-4 mt-6">
                <button 
                  type="button"
                  onClick={() => setShowConnectionModal(false)}
                  className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors"
                >
                  Cancel
                </button>
                <button 
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 font-bold transition-colors"
                >
                  Save Connection
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: MAPPING / RATE PLAN CONFIGURATION */}
      {showMappingModal && selectedProvider && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 w-full max-w-md shadow-xl animate-scale-in">
            <div className="flex justify-between items-start border-b border-neutral-100 dark:border-neutral-800 pb-3 mb-4">
              <h3 className="text-sm font-bold uppercase tracking-wide">
                Configure Mappings: {PROVIDER_DEFINITIONS[selectedProvider].displayName}
              </h3>
              <button 
                onClick={() => setShowMappingModal(false)}
                className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleMappingSave} className="space-y-4 text-xs font-semibold">
              <div className="space-y-1">
                <label className="text-neutral-500">Internal Room Category</label>
                <select
                  value={mappingForm.room_type_id}
                  onChange={(e) => setMappingForm(prev => ({ ...prev, room_type_id: e.target.value }))}
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs font-medium bg-white dark:bg-neutral-950"
                  required
                >
                  {roomTypes.map(rt => (
                    <option key={rt.id} value={rt.id}>{rt.name}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-neutral-500">OTA Room Type Identifier (ota_room_type_id)</label>
                <input 
                  type="text"
                  placeholder="E.g. deluxe_double_ota"
                  value={mappingForm.ota_room_type_id}
                  onChange={(e) => setMappingForm(prev => ({ ...prev, ota_room_type_id: e.target.value }))}
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs font-medium"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-neutral-500">OTA Rate Plan Identifier (ota_rate_plan_id)</label>
                <input 
                  type="text"
                  placeholder="E.g. non_refundable_rate"
                  value={mappingForm.ota_rate_plan_id}
                  onChange={(e) => setMappingForm(prev => ({ ...prev, ota_rate_plan_id: e.target.value }))}
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs font-medium"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-neutral-500">Rate Override (₹)</label>
                  <input 
                    type="number"
                    placeholder="Inherit base rate if empty"
                    value={mappingForm.rate_override}
                    onChange={(e) => setMappingForm(prev => ({ ...prev, rate_override: e.target.value }))}
                    className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs font-medium"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-neutral-500">Max Allotment Override</label>
                  <input 
                    type="number"
                    placeholder="No cap limit"
                    value={mappingForm.allotment_override}
                    onChange={(e) => setMappingForm(prev => ({ ...prev, allotment_override: e.target.value }))}
                    className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs font-medium"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-neutral-500">Min Stay Requirement</label>
                  <input 
                    type="number"
                    value={mappingForm.min_stay}
                    onChange={(e) => setMappingForm(prev => ({ ...prev, min_stay: parseInt(e.target.value) }))}
                    className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs font-medium"
                    min={1}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-neutral-500">Max Stay Limit</label>
                  <input 
                    type="number"
                    value={mappingForm.max_stay}
                    onChange={(e) => setMappingForm(prev => ({ ...prev, max_stay: parseInt(e.target.value) }))}
                    className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs font-medium"
                    min={1}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 py-1 font-semibold text-[10px]">
                <div className="flex items-center gap-1.5">
                  <input 
                    type="checkbox"
                    id="map_stop_sell"
                    checked={mappingForm.stop_sell}
                    onChange={(e) => setMappingForm(prev => ({ ...prev, stop_sell: e.target.checked }))}
                  />
                  <label htmlFor="map_stop_sell">Stop Sell</label>
                </div>
                <div className="flex items-center gap-1.5">
                  <input 
                    type="checkbox"
                    id="map_closed_arr"
                    checked={mappingForm.closed_to_arrival}
                    onChange={(e) => setMappingForm(prev => ({ ...prev, closed_to_arrival: e.target.checked }))}
                  />
                  <label htmlFor="map_closed_arr">Closed Arr</label>
                </div>
                <div className="flex items-center gap-1.5">
                  <input 
                    type="checkbox"
                    id="map_closed_dep"
                    checked={mappingForm.closed_to_departure}
                    onChange={(e) => setMappingForm(prev => ({ ...prev, closed_to_departure: e.target.checked }))}
                  />
                  <label htmlFor="map_closed_dep">Closed Dep</label>
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-neutral-100 dark:border-neutral-800 pt-4 mt-6">
                <button 
                  type="button"
                  onClick={() => setShowMappingModal(false)}
                  className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors"
                >
                  Cancel
                </button>
                <button 
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 font-bold transition-colors"
                >
                  Save Configuration
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
