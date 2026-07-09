'use client';

import React, { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { 
  Building2, 
  Search, 
  SlidersHorizontal, 
  MapPin, 
  User, 
  Users, 
  Home, 
  Database, 
  Cpu, 
  Calendar, 
  Clock, 
  MoreVertical, 
  Activity, 
  X, 
  Settings, 
  ShieldCheck, 
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  Save,
  RotateCcw,
  RefreshCw,
  FolderLock
} from 'lucide-react';

interface Hotel {
  id: string;
  name: string;
  address: string;
  settings: any;
  status: string;
  logo_url: string | null;
  brand_color: string;
  timezone: string;
  current_plan: string;
  subscription_status: string;
  trial_ends_at: string | null;
  current_period_start: string;
  current_period_end: string;
  storage_bytes: string;
  room_count: string;
  staff_count: string;
  ai_tokens_used: string;
  owner_name: string | null;
  owner_email: string | null;
  last_login: string | null;
}

interface Plan {
  id: string;
  name: string;
  max_rooms: number;
  max_staff: number;
  max_ai_tokens: number;
  max_whatsapp_messages: number;
  max_storage_bytes: number;
}

export default function HotelsManagement() {
  const router = useRouter();
  const { update } = useSession();

  // Search & Filters state
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [search, setSearch] = useState('');
  const [selectedPlan, setSelectedPlan] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');
  const [sortField, setSortField] = useState('name');
  const [sortOrder, setSortOrder] = useState('asc');

  // Pagination
  const [limit] = useState(10);
  const [offset, setOffset] = useState(0);
  const [totalCount, setTotalCount] = useState(0);

  // States
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // Active Modals
  const [selectedHotel, setSelectedHotel] = useState<Hotel | null>(null);
  const [showActionsModal, setShowActionsModal] = useState(false);
  const [showOverrideModal, setShowOverrideModal] = useState(false);
  const [showBrandingModal, setShowBrandingModal] = useState(false);

  // Action variables
  const [extendDays, setExtendDays] = useState('30');
  const [actionReason, setActionReason] = useState('');

  // Branding inputs
  const [logoInput, setLogoInput] = useState('');
  const [colorInput, setColorInput] = useState('');
  const [timezoneInput, setTimezoneInput] = useState('');

  // Limit overrides inputs
  const [roomsInput, setRoomsInput] = useState('');
  const [staffInput, setStaffInput] = useState('');
  const [aiTokensInput, setAiTokensInput] = useState('');
  const [waMessagesInput, setWaMessagesInput] = useState('');
  const [storageGBInput, setStorageGBInput] = useState('');

  // Fetch hotels list
  const fetchHotels = async () => {
    setLoading(true);
    try {
      const query = new URLSearchParams({
        search,
        plan: selectedPlan,
        status: selectedStatus,
        limit: limit.toString(),
        offset: offset.toString(),
        sortField,
        sortOrder
      });

      const res = await fetch(`/api/super-admin/hotels?${query.toString()}`);
      if (!res.ok) throw new Error('Failed to load hotels list');
      const data = await res.json();
      setHotels(data.hotels);
      setPlans(data.plans);
      setTotalCount(data.pagination.total);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHotels();
  }, [search, selectedPlan, selectedStatus, offset, sortField, sortOrder, refreshTrigger]);

  const triggerRefresh = () => {
    setRefreshTrigger(prev => prev + 1);
  };

  // Impersonate Hotel Administrator
  const handleImpersonate = async (hotel: Hotel) => {
    if (!confirm(`Are you sure you want to log in as hotel: ${hotel.name}?`)) return;
    setActionLoading(true);
    try {
      const res = await fetch('/api/super-admin/impersonate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          action: 'impersonate', 
          hotelId: hotel.id,
          reason: actionReason || 'Platform support assistance'
        })
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to initialize impersonation');
      }

      const payload = await res.json();

      // Trigger client-side next-auth update
      await update({
        action: 'impersonate',
        hotelId: hotel.id,
        targetUserId: payload.targetUserId,
        hotelName: payload.hotelName
      });

      // Redirect to the hotel workspace
      router.push('/dashboard');
    } catch (err: any) {
      alert(`Impersonation Error: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  };

  // General Post Action helper
  const handlePostAction = async (actionType: string, extraBody = {}) => {
    if (!selectedHotel) return;
    setActionLoading(true);
    try {
      const res = await fetch('/api/super-admin/hotels/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotelId: selectedHotel.id,
          action: actionType,
          reason: actionReason || 'Platform admin optimization',
          ...extraBody
        })
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Action failed to execute');
      }

      alert('Operation completed successfully.');
      setShowActionsModal(false);
      setShowOverrideModal(false);
      setShowBrandingModal(false);
      setActionReason('');
      triggerRefresh();
    } catch (err: any) {
      alert(`Error: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  };

  const getInitials = (name: string) => {
    return name ? name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase() : 'HT';
  };

  const formatBytes = (bytes: string) => {
    const b = parseInt(bytes || '0', 10);
    if (b === 0) return '0 Bytes';
    const k = 1024;
    const dm = 2;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(b) / Math.log(k));
    return parseFloat((b / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
  };

  // Set limits fields on open
  const openLimitsModal = (hotel: Hotel) => {
    setSelectedHotel(hotel);
    setRoomsInput(hotel.settings?.max_rooms_override || '');
    setStaffInput(hotel.settings?.max_staff_override || '');
    setAiTokensInput(hotel.settings?.max_ai_tokens_override || '');
    setWaMessagesInput(hotel.settings?.max_whatsapp_messages_override || '');
    setStorageGBInput(hotel.settings?.max_storage_bytes_override ? (parseInt(hotel.settings.max_storage_bytes_override) / (1024 * 1024 * 1024)).toString() : '');
    setShowOverrideModal(true);
  };

  // Set branding inputs on open
  const openBrandingModal = (hotel: Hotel) => {
    setSelectedHotel(hotel);
    setLogoInput(hotel.logo_url || '');
    setColorInput(hotel.brand_color || '#6366f1');
    setTimezoneInput(hotel.timezone || 'UTC');
    setShowBrandingModal(true);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Title */}
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Hotels Management</h2>
        <p className="text-sm text-neutral-500">Monitor SaaS settings, change plans, override limits, and impersonate hotel contexts.</p>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-5 rounded-2xl shadow-2xs">
        <div className="relative flex-1 min-w-[280px]">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-neutral-400" />
          <input
            type="text"
            placeholder="Search hotel name, location, admin owner email..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setOffset(0); }}
            className="w-full pl-10 pr-4 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm focus:outline-hidden focus:border-neutral-900 dark:focus:border-white transition-all"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Plan Filter */}
          <select
            value={selectedPlan}
            onChange={(e) => { setSelectedPlan(e.target.value); setOffset(0); }}
            className="border border-neutral-200 dark:border-neutral-800 rounded-xl px-3 py-2 text-sm bg-neutral-50 dark:bg-neutral-950"
          >
            <option value="">All Plans</option>
            <option value="trial">Trial</option>
            <option value="starter">Starter</option>
            <option value="professional">Professional</option>
            <option value="enterprise">Enterprise</option>
            <option value="custom">Custom</option>
          </select>

          {/* Status Filter */}
          <select
            value={selectedStatus}
            onChange={(e) => { setSelectedStatus(e.target.value); setOffset(0); }}
            className="border border-neutral-200 dark:border-neutral-800 rounded-xl px-3 py-2 text-sm bg-neutral-50 dark:bg-neutral-950"
          >
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="expired">Expired</option>
            <option value="archived">Archived</option>
          </select>
        </div>
      </div>

      {/* Hotels Table */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/50 text-xs font-bold text-neutral-500 uppercase">
                <th className="px-6 py-4">Hotel Profile</th>
                <th className="px-6 py-4">Owner & Location</th>
                <th className="px-6 py-4">Plan & Expiry</th>
                <th className="px-6 py-4 text-center">Status</th>
                <th className="px-6 py-4 text-center">Rooms / Staff</th>
                <th className="px-6 py-4">Usage (Tokens/Files)</th>
                <th className="px-6 py-4">Last Login</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={8} className="text-center py-20 text-neutral-400">
                    <RefreshCw className="h-6 w-6 animate-spin mx-auto mb-2 text-neutral-300" />
                    Fetching hotel index...
                  </td>
                </tr>
              ) : hotels.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-20 text-neutral-400 font-medium">
                    No hotels registered matching the parameters.
                  </td>
                </tr>
              ) : (
                hotels.map((hotel) => (
                  <tr key={hotel.id} className="hover:bg-neutral-50/40 dark:hover:bg-neutral-850/40 transition-colors">
                    {/* Logo & Name */}
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        {hotel.logo_url ? (
                          <img 
                            src={hotel.logo_url} 
                            alt={hotel.name} 
                            className="h-10 w-10 rounded-xl object-cover border border-neutral-200 dark:border-neutral-800 shadow-2xs"
                          />
                        ) : (
                          <div 
                            className="h-10 w-10 rounded-xl flex items-center justify-center font-bold text-xs shadow-2xs text-white"
                            style={{ backgroundColor: hotel.brand_color || '#6366f1' }}
                          >
                            {getInitials(hotel.name)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-neutral-900 dark:text-white truncate max-w-[180px]">{hotel.name}</p>
                          <span className="text-[9px] uppercase font-mono text-neutral-400 block tracking-wider mt-0.5">ID: {hotel.id.substring(0, 8)}...</span>
                        </div>
                      </div>
                    </td>

                    {/* Owner & Location */}
                    <td className="px-6 py-4">
                      <div className="space-y-1">
                        {hotel.owner_name ? (
                          <span className="text-xs font-medium text-neutral-900 dark:text-neutral-200 flex items-center gap-1">
                            <User className="h-3.5 w-3.5 text-neutral-400" /> {hotel.owner_name}
                          </span>
                        ) : (
                          <span className="text-xs italic text-neutral-400 block">No Admin Owner</span>
                        )}
                        {hotel.owner_email && (
                          <span className="text-[11px] text-neutral-400 block">{hotel.owner_email}</span>
                        )}
                        <span className="text-[10px] text-neutral-500 flex items-center gap-1 mt-1">
                          <MapPin className="h-3 w-3" /> {hotel.address || 'India'}
                        </span>
                      </div>
                    </td>

                    {/* Subscription & Expiry */}
                    <td className="px-6 py-4">
                      <div className="space-y-1">
                        <span className="inline-block bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-300 font-mono text-[10px] px-2 py-0.5 rounded font-bold uppercase">
                          {hotel.current_plan}
                        </span>
                        <p className="text-xs text-neutral-400 flex items-center gap-1 font-medium">
                          <Calendar className="h-3.5 w-3.5" />
                          {hotel.current_period_end ? new Date(hotel.current_period_end).toLocaleDateString() : 'N/A'}
                        </p>
                      </div>
                    </td>

                    {/* Status badge */}
                    <td className="px-6 py-4 text-center">
                      <span className={`inline-block px-2.5 py-1 rounded-full text-xs font-semibold capitalize ${
                        hotel.status === 'active' 
                          ? 'bg-green-150 text-green-800 dark:bg-green-950/40 dark:text-green-400' 
                          : hotel.status === 'suspended'
                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-400'
                          : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-850 dark:text-neutral-400'
                      }`}>
                        {hotel.status}
                      </span>
                    </td>

                    {/* Rooms / Staff */}
                    <td className="px-6 py-4 text-center">
                      <div className="space-y-1">
                        <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 flex items-center justify-center gap-1">
                          <Home className="h-3.5 w-3.5 text-neutral-400" /> {hotel.room_count} Rooms
                        </span>
                        <span className="text-[10px] text-neutral-400 flex items-center justify-center gap-1">
                          <Users className="h-3 w-3" /> {hotel.staff_count} Staff
                        </span>
                      </div>
                    </td>

                    {/* Usage (AI / Storage) */}
                    <td className="px-6 py-4">
                      <div className="space-y-1 text-xs">
                        <span className="flex items-center gap-1 font-medium">
                          <Cpu className="h-3.5 w-3.5 text-neutral-400" />
                          {parseInt(hotel.ai_tokens_used).toLocaleString()} Tokens
                        </span>
                        <span className="flex items-center gap-1 text-[11px] text-neutral-400 font-mono">
                          <Database className="h-3.5 w-3.5 text-neutral-400" />
                          {formatBytes(hotel.storage_bytes)}
                        </span>
                      </div>
                    </td>

                    {/* Last Login */}
                    <td className="px-6 py-4 text-neutral-400 font-mono text-[11px]">
                      {hotel.last_login ? (
                        <span className="flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" />
                          {new Date(hotel.last_login).toLocaleDateString()}
                        </span>
                      ) : (
                        'Never'
                      )}
                    </td>

                    {/* Action trigger */}
                    <td className="px-6 py-4 text-right">
                      <button
                        onClick={() => { setSelectedHotel(hotel); setShowActionsModal(true); }}
                        className="rounded-lg p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500 transition-colors"
                      >
                        <Settings className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination controls */}
        <div className="flex items-center justify-between border-t border-neutral-100 dark:border-neutral-800 px-6 py-4 bg-neutral-50/50 dark:bg-neutral-900/20 text-xs">
          <span className="text-neutral-500">
            Showing <strong>{offset + 1}</strong> to <strong>{Math.min(offset + limit, totalCount)}</strong> of <strong>{totalCount}</strong> hotels
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setOffset(prev => Math.max(0, prev - limit))}
              disabled={offset === 0}
              className="border border-neutral-200 dark:border-neutral-800 rounded-lg p-2 bg-white dark:bg-neutral-950 disabled:opacity-50"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setOffset(prev => (prev + limit < totalCount ? prev + limit : prev))}
              disabled={offset + limit >= totalCount}
              className="border border-neutral-200 dark:border-neutral-800 rounded-lg p-2 bg-white dark:bg-neutral-950 disabled:opacity-50"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* ========================================== */}
      {/* 1. OPERATIONS ACTION MODAL                 */}
      {/* ========================================== */}
      {showActionsModal && selectedHotel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/60 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-6 animate-fade-in">
            <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-4">
              <div>
                <h3 className="text-lg font-bold text-neutral-900 dark:text-white">Admin Operations</h3>
                <p className="text-xs text-neutral-400 mt-1">Actions for hotel: <strong>{selectedHotel.name}</strong></p>
              </div>
              <button 
                onClick={() => { setShowActionsModal(false); setActionReason(''); }}
                className="text-neutral-400 hover:text-neutral-500"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Action Reason input */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-neutral-400 uppercase tracking-wider block">Auditable Action Reason</label>
              <input
                type="text"
                placeholder="Reason for change (required for audit logging)..."
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                className="w-full px-3.5 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm focus:outline-hidden focus:border-neutral-950 dark:focus:border-white"
              />
            </div>

            {/* Operations Grid */}
            <div className="grid grid-cols-2 gap-3.5">
              {/* Login As (Impersonation) */}
              <button
                onClick={() => handleImpersonate(selectedHotel)}
                disabled={actionLoading || !actionReason}
                className="flex items-center justify-center gap-2 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl p-3.5 text-xs font-semibold disabled:opacity-50 transition-all text-neutral-800 dark:text-neutral-200 shadow-2xs"
              >
                <ExternalLink className="h-4 w-4" />
                Login As Hotel
              </button>

              {/* Reset Usage */}
              <button
                onClick={() => handlePostAction('reset-usage')}
                disabled={actionLoading || !actionReason}
                className="flex items-center justify-center gap-2 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl p-3.5 text-xs font-semibold disabled:opacity-50 transition-all text-amber-600 shadow-2xs"
                title="Shift billing period to current timestamp to reset usage records without deletion"
              >
                <RotateCcw className="h-4 w-4" />
                Reset Usage (New Cycle)
              </button>

              {/* Status Toggles: Suspend / Activate */}
              {selectedHotel.status === 'active' ? (
                <button
                  onClick={() => handlePostAction('suspend')}
                  disabled={actionLoading || !actionReason}
                  className="flex items-center justify-center gap-2 bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400 rounded-xl p-3.5 text-xs font-semibold disabled:opacity-50 transition-all shadow-2xs"
                >
                  <ShieldAlert className="h-4 w-4" />
                  Suspend Hotel
                </button>
              ) : (
                <button
                  onClick={() => handlePostAction('activate')}
                  disabled={actionLoading || !actionReason}
                  className="flex items-center justify-center gap-2 bg-green-50 hover:bg-green-100 text-green-700 dark:bg-green-950/40 dark:text-green-400 rounded-xl p-3.5 text-xs font-semibold disabled:opacity-50 transition-all shadow-2xs"
                >
                  <ShieldCheck className="h-4 w-4" />
                  Activate Hotel
                </button>
              )}

              {/* Archive / Restore */}
              {selectedHotel.status !== 'archived' ? (
                <button
                  onClick={() => handlePostAction('archive')}
                  disabled={actionLoading || !actionReason}
                  className="flex items-center justify-center gap-2 bg-neutral-150 hover:bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200 rounded-xl p-3.5 text-xs font-semibold disabled:opacity-50 transition-all shadow-2xs"
                >
                  <FolderLock className="h-4 w-4" />
                  Archive Hotel
                </button>
              ) : (
                <button
                  onClick={() => handlePostAction('restore')}
                  disabled={actionLoading || !actionReason}
                  className="flex items-center justify-center gap-2 bg-neutral-900 hover:opacity-90 text-white dark:bg-white dark:text-neutral-950 rounded-xl p-3.5 text-xs font-semibold disabled:opacity-50 transition-all shadow-2xs"
                >
                  <RotateCcw className="h-4 w-4" />
                  Restore Archived
                </button>
              )}
            </div>

            <div className="border-t border-neutral-100 dark:border-neutral-800/80 pt-4 flex flex-col gap-3">
              <span className="text-xs font-bold text-neutral-400 uppercase tracking-wider block">Subscription & Custom Changes</span>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  onClick={() => { setShowActionsModal(false); openLimitsModal(selectedHotel); }}
                  className="text-xs border border-neutral-200 dark:border-neutral-800 rounded-xl px-4.5 py-2.5 hover:bg-neutral-50 font-semibold"
                >
                  Override Limits
                </button>
                <button
                  onClick={() => { setShowActionsModal(false); openBrandingModal(selectedHotel); }}
                  className="text-xs border border-neutral-200 dark:border-neutral-800 rounded-xl px-4.5 py-2.5 hover:bg-neutral-50 font-semibold"
                >
                  Update Branding & Settings
                </button>
              </div>

              {/* Change Plan Selection */}
              <div className="mt-3 grid grid-cols-2 gap-3.5 items-end">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block">Upgrade/Downgrade Plan</label>
                  <select
                    id="plan-selector"
                    onChange={(e) => {
                      const selectedVal = e.target.value;
                      if (!selectedVal) return;
                      const planObj = plans.find(p => p.name === selectedVal);
                      if (planObj) {
                        handlePostAction(selectedVal === 'starter' || selectedVal === 'trial' ? 'downgrade' : 'upgrade', {
                          planId: planObj.id,
                          planType: planObj.name
                        });
                      }
                    }}
                    disabled={actionLoading || !actionReason}
                    className="border border-neutral-200 dark:border-neutral-800 rounded-xl p-2.5 text-xs bg-neutral-50 dark:bg-neutral-950 w-full"
                  >
                    <option value="">Select Plan...</option>
                    {plans.map(p => (
                      <option key={p.id} value={p.name}>{p.name.toUpperCase()}</option>
                    ))}
                  </select>
                </div>

                {/* Extend subscription days */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block">Extend Subscription (Days)</label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      value={extendDays}
                      onChange={(e) => setExtendDays(e.target.value)}
                      className="border border-neutral-200 dark:border-neutral-800 rounded-xl px-2 py-1.5 text-xs bg-neutral-50 dark:bg-neutral-950 w-16"
                    />
                    <button
                      onClick={() => handlePostAction('extend', { days: extendDays })}
                      disabled={actionLoading || !actionReason}
                      className="bg-neutral-900 hover:opacity-90 text-white dark:bg-white dark:text-neutral-950 rounded-xl px-3 text-xs font-semibold py-1.5"
                    >
                      Apply
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {!actionReason && (
              <p className="text-[11px] text-rose-600 font-medium">※ Please write an auditable reason above to enable management operations.</p>
            )}
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* 2. LIMIT OVERRIDES MODAL                   */}
      {/* ========================================== */}
      {showOverrideModal && selectedHotel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/60 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-6">
            <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-4">
              <div>
                <h3 className="text-lg font-bold">Custom Limit Overrides</h3>
                <p className="text-xs text-neutral-400 mt-1">Specify custom parameter overrides for: <strong>{selectedHotel.name}</strong></p>
              </div>
              <button onClick={() => { setShowOverrideModal(false); setActionReason(''); }} className="text-neutral-400">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-neutral-400 block">Max Rooms</label>
                  <input
                    type="number"
                    value={roomsInput}
                    onChange={(e) => setRoomsInput(e.target.value)}
                    placeholder="Plan default"
                    className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-neutral-400 block">Max Staff Count</label>
                  <input
                    type="number"
                    value={staffInput}
                    onChange={(e) => setStaffInput(e.target.value)}
                    placeholder="Plan default"
                    className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-neutral-400 block">Monthly AI Tokens</label>
                  <input
                    type="number"
                    value={aiTokensInput}
                    onChange={(e) => setAiTokensInput(e.target.value)}
                    placeholder="Plan default"
                    className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-neutral-400 block">WhatsApp Messages</label>
                  <input
                    type="number"
                    value={waMessagesInput}
                    onChange={(e) => setWaMessagesInput(e.target.value)}
                    placeholder="Plan default"
                    className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-neutral-400 block">Storage Limit (GB)</label>
                <input
                  type="number"
                  value={storageGBInput}
                  onChange={(e) => setStorageGBInput(e.target.value)}
                  placeholder="Plan default"
                  className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm"
                />
              </div>

              <div className="space-y-1.5 border-t border-neutral-100 dark:border-neutral-800/80 pt-4">
                <label className="text-xs font-bold text-neutral-400 uppercase tracking-wider block">Auditable Reason</label>
                <input
                  type="text"
                  placeholder="Justification for limit override (required)..."
                  value={actionReason}
                  onChange={(e) => setActionReason(e.target.value)}
                  className="w-full px-3.5 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 border-t border-neutral-100 dark:border-neutral-800/80 pt-4">
              <button 
                onClick={() => { setShowOverrideModal(false); setActionReason(''); }}
                className="border border-neutral-200 dark:border-neutral-800 rounded-xl px-4.5 py-2 text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={() => handlePostAction('change-limits', {
                  maxRoomsOverride: roomsInput ? parseInt(roomsInput, 10) : null,
                  maxStaffOverride: staffInput ? parseInt(staffInput, 10) : null,
                  maxAiTokensOverride: aiTokensInput ? parseInt(aiTokensInput, 10) : null,
                  maxWhatsappMessagesOverride: waMessagesInput ? parseInt(waMessagesInput, 10) : null,
                  maxStorageBytesOverride: storageGBInput ? parseFloat(storageGBInput) * 1024 * 1024 * 1024 : null
                })}
                disabled={actionLoading || !actionReason}
                className="bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 rounded-xl px-4.5 py-2 text-sm font-semibold hover:opacity-90 disabled:opacity-50 flex items-center gap-2"
              >
                <Save className="h-4 w-4" />
                Save Overrides
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* 3. BRANDING & SETTINGS MODAL               */}
      {/* ========================================== */}
      {showBrandingModal && selectedHotel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/60 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-6">
            <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-4">
              <div>
                <h3 className="text-lg font-bold">Branding & Settings</h3>
                <p className="text-xs text-neutral-400 mt-1">Configure hotel portal branding settings: <strong>{selectedHotel.name}</strong></p>
              </div>
              <button onClick={() => { setShowBrandingModal(false); setActionReason(''); }} className="text-neutral-400">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-neutral-400 block">Hotel Logo URL</label>
                <input
                  type="text"
                  placeholder="https://example.com/logo.png"
                  value={logoInput}
                  onChange={(e) => setLogoInput(e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-neutral-400 block">Brand Color</label>
                  <div className="flex gap-2">
                    <input
                      type="color"
                      value={colorInput}
                      onChange={(e) => setColorInput(e.target.value)}
                      className="border border-neutral-200 dark:border-neutral-800 rounded-lg p-0.5 w-10 h-10 bg-white dark:bg-neutral-950"
                    />
                    <input
                      type="text"
                      value={colorInput}
                      onChange={(e) => setColorInput(e.target.value)}
                      className="flex-1 px-3 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-neutral-400 block">Timezone</label>
                  <input
                    type="text"
                    value={timezoneInput}
                    onChange={(e) => setTimezoneInput(e.target.value)}
                    placeholder="UTC or Asia/Kolkata"
                    className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1.5 border-t border-neutral-100 dark:border-neutral-800/80 pt-4">
                <label className="text-xs font-bold text-neutral-400 uppercase tracking-wider block">Auditable Reason</label>
                <input
                  type="text"
                  placeholder="Justification for branding change (required)..."
                  value={actionReason}
                  onChange={(e) => setActionReason(e.target.value)}
                  className="w-full px-3.5 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 border-t border-neutral-100 dark:border-neutral-800/80 pt-4">
              <button 
                onClick={() => { setShowBrandingModal(false); setActionReason(''); }}
                className="border border-neutral-200 dark:border-neutral-800 rounded-xl px-4.5 py-2 text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={() => handlePostAction('update-branding', {
                  logoUrl: logoInput || null,
                  brandColor: colorInput,
                  timezone: timezoneInput || 'UTC'
                })}
                disabled={actionLoading || !actionReason}
                className="bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 rounded-xl px-4.5 py-2 text-sm font-semibold hover:opacity-90 disabled:opacity-50 flex items-center gap-2"
              >
                <Save className="h-4 w-4" />
                Save Branding
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
