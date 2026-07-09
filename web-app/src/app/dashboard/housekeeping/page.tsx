'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  RefreshCw,
  Loader2,
  CheckCircle2,
  XCircle,
  ClipboardCheck,
  Wrench,
  AlertTriangle,
  Clock,
  UserCheck,
  Calendar,
  ArrowUpRight,
  ChevronDown,
  PaintBucket,
  DoorOpen,
  ShieldCheck,
  Gauge,
  Ban,
  ClipboardList,
  Timer,
  Users,
  Building2
} from 'lucide-react';
import StatusBadge from '@/components/ui/StatusBadge';

/* ---------- Types ---------- */

type RoomStatus = 'clean' | 'dirty' | 'occupied' | 'inspected' | 'out-of-order';

interface HousekeepingRoom {
  id: string;
  room_number: string;
  room_type: string;
  floor: number;
  status: RoomStatus;
  assigned_staff: string | null;
  cleaned_at: string | null;
  inspected_at: string | null;
  inspected_by: string | null;
  inspection_approved: boolean | null;
  notes: string | null;
}

interface MaintenanceTicket {
  id: string;
  title: string;
  description: string;
  category: string;
  priority: 'urgent' | 'high' | 'medium' | 'low';
  status: 'open' | 'assigned' | 'in-progress' | 'resolved' | 'closed';
  room_number: string | null;
  assigned_tech: string | null;
  created_at: string;
  resolved_at: string | null;
  sla_deadline: string | null;
}

interface StaffMember {
  id: string;
  name: string;
  role: string;
}

/* ---------- Helpers ---------- */

const STATUS_META: Record<RoomStatus, { label: string; variant: 'success' | 'warning' | 'error' | 'info' | 'brand' | 'neutral'; icon: React.ReactNode }> = {
  clean: { label: 'Clean', variant: 'success', icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
  dirty: { label: 'Dirty', variant: 'error', icon: <XCircle className="h-3.5 w-3.5" /> },
  occupied: { label: 'Occupied', variant: 'info', icon: <DoorOpen className="h-3.5 w-3.5" /> },
  inspected: { label: 'Inspected', variant: 'brand', icon: <ClipboardCheck className="h-3.5 w-3.5" /> },
  'out-of-order': { label: 'Out of Order', variant: 'neutral', icon: <Ban className="h-3.5 w-3.5" /> },
};

const PRIORITY_META: Record<MaintenanceTicket['priority'], { label: string; variant: 'error' | 'warning' | 'neutral' | 'success'; color: string }> = {
  urgent: { label: 'Urgent', variant: 'error', color: 'text-rose-600 dark:text-rose-400' },
  high: { label: 'High', variant: 'warning', color: 'text-orange-600 dark:text-orange-400' },
  medium: { label: 'Medium', variant: 'neutral', color: 'text-amber-600 dark:text-amber-400' },
  low: { label: 'Low', variant: 'success', color: 'text-emerald-600 dark:text-emerald-400' },
};

const TICKET_STATUS_META: Record<MaintenanceTicket['status'], { label: string; variant: 'neutral' | 'info' | 'warning' | 'success' | 'error' }> = {
  open: { label: 'Open', variant: 'neutral' },
  assigned: { label: 'Assigned', variant: 'info' },
  'in-progress': { label: 'In Progress', variant: 'warning' },
  resolved: { label: 'Resolved', variant: 'success' },
  closed: { label: 'Closed', variant: 'error' },
};

const formatDate = (dateStr: string | null) => {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

const formatTimeSince = (dateStr: string) => {
  const diffMs = Date.now() - new Date(dateStr).getTime();
  const hours = Math.floor(diffMs / 3600000);
  if (hours < 1) return `${Math.floor(diffMs / 60000)}m`;
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h`;
};

const getInitials = (name: string) => name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);

const AVATAR_COLORS = [
  'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300',
  'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
  'bg-pink-100 text-pink-700 dark:bg-pink-950 dark:text-pink-300',
  'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
];
const avatarColor = (name: string) => AVATAR_COLORS[name.charCodeAt(0) % AVATAR_COLORS.length];

/* ---------- Page Component ---------- */

export default function HousekeepingPage() {
  const { data: session } = useSession();
  const hotelId = (session?.user as any)?.hotel_id;

  const [activeTab, setActiveTab] = useState<'housekeeping' | 'maintenance'>('housekeeping');

  /* Housekeeping state */
  const [rooms, setRooms] = useState<HousekeepingRoom[]>([]);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [hkLoading, setHkLoading] = useState(true);

  /* Maintenance state */
  const [tickets, setTickets] = useState<MaintenanceTicket[]>([]);
  const [techList, setTechList] = useState<StaffMember[]>([]);
  const [mtLoading, setMtLoading] = useState(true);

  /* Action loading */
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  /* Assign modals */
  const [assignRoom, setAssignRoom] = useState<string | null>(null);
  const [assignStaff, setAssignStaff] = useState('');
  const [assignTicket, setAssignTicket] = useState<string | null>(null);
  const [assignTech, setAssignTech] = useState('');

  const fetchHousekeeping = useCallback(async () => {
    if (!hotelId) return;
    try {
      setHkLoading(true);
      const [roomsRes, staffRes] = await Promise.all([
        fetch(`/api/journey/housekeeping?hotel_id=${hotelId}`),
        fetch(`/api/journey/housekeeping/staff?hotel_id=${hotelId}`),
      ]);
      const roomsData = await roomsRes.json();
      if (roomsData.success) setRooms(roomsData.rooms || []);
      const staffData = await staffRes.json();
      if (staffData.success) setStaffList(staffData.staff || []);
    } catch (err) {
      console.error('[Housekeeping] Fetch failed:', err);
    } finally {
      setHkLoading(false);
    }
  }, [hotelId]);

  const fetchMaintenance = useCallback(async () => {
    if (!hotelId) return;
    try {
      setMtLoading(true);
      const [ticketsRes, techRes] = await Promise.all([
        fetch(`/api/journey/maintenance?hotel_id=${hotelId}`),
        fetch(`/api/journey/maintenance/techs?hotel_id=${hotelId}`),
      ]);
      const ticketsData = await ticketsRes.json();
      if (ticketsData.success) setTickets(ticketsData.tickets || []);
      const techData = await techRes.json();
      if (techData.success) setTechList(techData.techs || []);
    } catch (err) {
      console.error('[Maintenance] Fetch failed:', err);
    } finally {
      setMtLoading(false);
    }
  }, [hotelId]);

  useEffect(() => { fetchHousekeeping(); }, [fetchHousekeeping]);
  useEffect(() => { fetchMaintenance(); }, [fetchMaintenance]);

  /* Actions */
  const performAction = async (endpoint: string, body: Record<string, any>, actionId: string) => {
    setActionLoading(actionId);
    try {
      const res = await fetch(endpoint, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hotel_id: hotelId, ...body }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Action failed');
      await Promise.all([fetchHousekeeping(), fetchMaintenance()]);
    } catch (err: any) {
      console.error(`[Action ${actionId}]`, err);
      alert(err.message || 'Action failed');
    } finally {
      setActionLoading(null);
    }
  };

  const handleAssignStaff = async () => {
    if (!assignRoom || !assignStaff) return;
    await performAction('/api/journey/housekeeping', { action: 'assign', room_id: assignRoom, staff_id: assignStaff }, `assign-${assignRoom}`);
    setAssignRoom(null);
    setAssignStaff('');
  };

  const handleAssignTech = async () => {
    if (!assignTicket || !assignTech) return;
    await performAction('/api/journey/maintenance', { action: 'assign', ticket_id: assignTicket, tech_id: assignTech }, `assign-${assignTicket}`);
    setAssignTicket(null);
    setAssignTech('');
  };

  /* Derived stats */
  const cleanRooms = rooms.filter(r => r.status === 'clean');
  const dirtyRooms = rooms.filter(r => r.status === 'dirty');
  const inspectedRooms = rooms.filter(r => r.status === 'inspected');
  const outOfOrderRooms = rooms.filter(r => r.status === 'out-of-order');
  const occupiedRooms = rooms.filter(r => r.status === 'occupied');
  const pendingInspection = rooms.filter(r => r.status === 'clean' && !r.inspected_at);

  const openTickets = tickets.filter(t => t.status === 'open' || t.status === 'assigned');
  const urgentTickets = tickets.filter(t => t.priority === 'urgent' && t.status !== 'resolved' && t.status !== 'closed');
  const overdueTickets = tickets.filter(t => t.sla_deadline && new Date(t.sla_deadline) < new Date() && t.status !== 'resolved' && t.status !== 'closed');
  const inProgressTickets = tickets.filter(t => t.status === 'in-progress');

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Housekeeping & Maintenance</h1>
          <p className="text-xs text-neutral-500 mt-0.5">Manage room readiness, cleaning assignments, and maintenance work orders.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => { fetchHousekeeping(); fetchMaintenance(); }}
            className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-2 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-neutral-200 dark:border-neutral-800">
        <nav className="flex space-x-6">
          {[
            { id: 'housekeeping' as const, label: 'Housekeeping', icon: <PaintBucket className="h-4 w-4" /> },
            { id: 'maintenance' as const, label: 'Maintenance', icon: <Wrench className="h-4 w-4" /> },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`pb-3 px-1 text-xs font-bold tracking-wider transition-all duration-200 border-b-2 flex items-center gap-2 ${
                activeTab === tab.id
                  ? 'border-neutral-900 dark:border-white text-neutral-900 dark:text-white'
                  : 'border-transparent text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </nav>
      </div>

      <AnimatePresence mode="wait">
        {activeTab === 'housekeeping' ? (
          <motion.div
            key="housekeeping"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="space-y-6"
          >
            {/* HK Stats */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {[
                { label: 'Clean Rooms', value: cleanRooms.length, icon: <CheckCircle2 className="h-4 w-4" />, color: 'text-emerald-600 dark:text-emerald-400' },
                { label: 'Dirty Rooms', value: dirtyRooms.length, icon: <XCircle className="h-4 w-4" />, color: 'text-rose-600 dark:text-rose-400' },
                { label: 'Occupied', value: occupiedRooms.length, icon: <DoorOpen className="h-4 w-4" />, color: 'text-blue-600 dark:text-blue-400' },
                { label: 'Inspected', value: inspectedRooms.length, icon: <ClipboardCheck className="h-4 w-4" />, color: 'text-indigo-600 dark:text-indigo-400' },
                { label: 'Pending Insp.', value: pendingInspection.length, icon: <Gauge className="h-4 w-4" />, color: 'text-amber-600 dark:text-amber-400' },
              ].map((card, i) => (
                <div key={i} className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 shadow-xs">
                  <div className="flex items-center justify-between text-neutral-400 mb-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wider">{card.label}</span>
                    <span className={card.color}>{card.icon}</span>
                  </div>
                  <div className={`text-2xl font-bold ${card.color}`}>{card.value}</div>
                </div>
              ))}
            </div>

            {/* Room Status Grid */}
            {hkLoading ? (
              <div className="flex h-48 items-center justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-neutral-400" />
                <span className="ml-2 text-sm text-neutral-500">Loading rooms…</span>
              </div>
            ) : rooms.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-48 gap-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950">
                <DoorOpen className="h-8 w-8 text-neutral-300" />
                <p className="text-sm text-neutral-500">No rooms found. Add rooms in property settings.</p>
              </div>
            ) : (
              <>
                {/* Room Cards */}
                <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 shadow-xs">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-4">Room Cleaning Status</h2>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {rooms.map((room) => {
                      const meta = STATUS_META[room.status];
                      return (
                        <div
                          key={room.id}
                          className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-3 space-y-2 hover:bg-neutral-50 dark:hover:bg-neutral-900/30 transition-colors"
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-neutral-900 dark:text-white">{room.room_number}</span>
                              <span className="text-[10px] text-neutral-400 font-mono">{room.room_type}</span>
                            </div>
                            <StatusBadge variant={meta.variant} showDot>
                              {meta.icon} {meta.label}
                            </StatusBadge>
                          </div>
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-neutral-400">Floor {room.floor}</span>
                            {room.assigned_staff && (
                              <span className="text-neutral-600 dark:text-neutral-400 flex items-center gap-1">
                                <UserCheck className="h-3 w-3" />
                                {room.assigned_staff}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 pt-1 border-t border-neutral-100 dark:border-neutral-900">
                            {room.status === 'dirty' && (
                              <>
                                <button
                                  onClick={() => { setAssignRoom(room.id); setAssignStaff(''); }}
                                  className="flex-1 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white px-2 py-1 text-[10px] font-bold transition-colors"
                                >
                                  Assign Cleaner
                                </button>
                                <button
                                  onClick={() => performAction('/api/journey/housekeeping', { action: 'complete', room_id: room.id }, `complete-${room.id}`)}
                                  disabled={actionLoading === `complete-${room.id}`}
                                  className="flex-1 rounded-md border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900 px-2 py-1 text-[10px] font-semibold transition-colors disabled:opacity-40"
                                >
                                  {actionLoading === `complete-${room.id}` ? '…' : 'Mark Clean'}
                                </button>
                              </>
                            )}
                            {room.status === 'clean' && !room.inspected_at && (
                              <button
                                onClick={() => performAction('/api/journey/housekeeping', { action: 'inspect', room_id: room.id }, `inspect-${room.id}`)}
                                disabled={actionLoading === `inspect-${room.id}`}
                                className="w-full rounded-md bg-amber-600 hover:bg-amber-700 text-white px-2 py-1 text-[10px] font-bold transition-colors disabled:opacity-40"
                              >
                                {actionLoading === `inspect-${room.id}` ? '…' : 'Request Inspection'}
                              </button>
                            )}
                            {room.status === 'inspected' && (
                              <div className="flex w-full gap-1">
                                <button
                                  onClick={() => performAction('/api/journey/housekeeping', { action: 'approve', room_id: room.id }, `approve-${room.id}`)}
                                  disabled={actionLoading === `approve-${room.id}`}
                                  className="flex-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-1 text-[10px] font-bold transition-colors disabled:opacity-40"
                                >
                                  {actionLoading === `approve-${room.id}` ? '…' : 'Approve'}
                                </button>
                                <button
                                  onClick={() => performAction('/api/journey/housekeeping', { action: 'reject', room_id: room.id }, `reject-${room.id}`)}
                                  disabled={actionLoading === `reject-${room.id}`}
                                  className="flex-1 rounded-md border border-rose-300 dark:border-rose-800 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950 px-2 py-1 text-[10px] font-semibold transition-colors disabled:opacity-40"
                                >
                                  {actionLoading === `reject-${room.id}` ? '…' : 'Reject'}
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Cleaning Assignments */}
                {staffList.length > 0 && (
                  <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-xs">
                    <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800">
                      <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-2">
                        <Users className="h-3.5 w-3.5" />
                        Staff Cleaning Assignments
                      </h2>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/30 text-neutral-400">
                            <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Staff</th>
                            <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Assigned Rooms</th>
                            <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Completed</th>
                            <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Pending</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
                          {staffList.map((staff) => {
                            const assigned = rooms.filter(r => r.assigned_staff === staff.name);
                            const completed = assigned.filter(r => r.status === 'clean' || r.status === 'inspected');
                            const pending = assigned.filter(r => r.status === 'dirty');
                            return (
                              <tr key={staff.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/20 transition-colors">
                                <td className="px-4 py-3">
                                  <div className="flex items-center gap-2">
                                    <div className={`flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-bold ${avatarColor(staff.name)}`}>
                                      {getInitials(staff.name)}
                                    </div>
                                    <div>
                                      <div className="font-semibold text-neutral-900 dark:text-white text-xs">{staff.name}</div>
                                      <div className="text-[10px] text-neutral-400">{staff.role}</div>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-4 py-3 font-mono text-neutral-600 dark:text-neutral-300">{assigned.length}</td>
                                <td className="px-4 py-3">
                                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{completed.length}</span>
                                </td>
                                <td className="px-4 py-3">
                                  {pending.length > 0 ? (
                                    <span className="text-amber-600 dark:text-amber-400 font-semibold">{pending.length}</span>
                                  ) : (
                                    <span className="text-neutral-400">—</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </>
            )}
          </motion.div>
        ) : (
          <motion.div
            key="maintenance"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="space-y-6"
          >
            {/* MT Stats */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: 'Open Tickets', value: openTickets.length, icon: <ClipboardList className="h-4 w-4" />, color: 'text-neutral-600 dark:text-neutral-400' },
                { label: 'Urgent', value: urgentTickets.length, icon: <AlertTriangle className="h-4 w-4" />, color: 'text-rose-600 dark:text-rose-400' },
                { label: 'Overdue SLA', value: overdueTickets.length, icon: <Timer className="h-4 w-4" />, color: 'text-orange-600 dark:text-orange-400' },
                { label: 'In Progress', value: inProgressTickets.length, icon: <Wrench className="h-4 w-4" />, color: 'text-blue-600 dark:text-blue-400' },
              ].map((card, i) => (
                <div key={i} className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 shadow-xs">
                  <div className="flex items-center justify-between text-neutral-400 mb-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wider">{card.label}</span>
                    <span className={card.color}>{card.icon}</span>
                  </div>
                  <div className={`text-2xl font-bold ${card.color}`}>{card.value}</div>
                </div>
              ))}
            </div>

            {/* Tickets Table */}
            {mtLoading ? (
              <div className="flex h-48 items-center justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-neutral-400" />
                <span className="ml-2 text-sm text-neutral-500">Loading maintenance tickets…</span>
              </div>
            ) : tickets.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-48 gap-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950">
                <Wrench className="h-8 w-8 text-neutral-300" />
                <p className="text-sm text-neutral-500">No maintenance tickets. All clear!</p>
              </div>
            ) : (
              <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-xs overflow-hidden">
                <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-2">
                    <ClipboardList className="h-3.5 w-3.5" />
                    Maintenance Work Orders
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/30 text-neutral-400">
                        <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Ticket</th>
                        <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Priority</th>
                        <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Category</th>
                        <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Status</th>
                        <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Room</th>
                        <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Technician</th>
                        <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">SLA</th>
                        <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
                      {tickets.map((ticket) => {
                        const pMeta = PRIORITY_META[ticket.priority];
                        const sMeta = TICKET_STATUS_META[ticket.status];
                        const isOverdue = ticket.sla_deadline && new Date(ticket.sla_deadline) < new Date() && ticket.status !== 'resolved' && ticket.status !== 'closed';
                        return (
                          <tr key={ticket.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/20 transition-colors">
                            <td className="px-4 py-3">
                              <div>
                                <div className="font-semibold text-neutral-900 dark:text-white text-xs">{ticket.title}</div>
                                <div className="text-[10px] text-neutral-400 font-mono mt-0.5">#{ticket.id.slice(0, 8)}</div>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-1.5">
                                <span className={`h-2 w-2 rounded-full ${pMeta.variant === 'error' ? 'bg-rose-500' : pMeta.variant === 'warning' ? 'bg-orange-500' : pMeta.variant === 'neutral' ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                                <span className={`font-semibold text-[11px] ${pMeta.color}`}>{pMeta.label}</span>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-neutral-500">{ticket.category}</td>
                            <td className="px-4 py-3">
                              <StatusBadge variant={sMeta.variant}>{sMeta.label}</StatusBadge>
                            </td>
                            <td className="px-4 py-3 font-mono text-neutral-500">{ticket.room_number || '—'}</td>
                            <td className="px-4 py-3">
                              {ticket.assigned_tech ? (
                                <span className="flex items-center gap-1 text-neutral-600 dark:text-neutral-300">
                                  <UserCheck className="h-3 w-3" />
                                  {ticket.assigned_tech}
                                </span>
                              ) : (
                                <button
                                  onClick={() => { setAssignTicket(ticket.id); setAssignTech(''); }}
                                  className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline text-[11px]"
                                >
                                  Assign
                                </button>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-1.5">
                                <Clock className="h-3 w-3 text-neutral-400" />
                                <span className={`font-mono text-[11px] ${isOverdue ? 'text-rose-600 dark:text-rose-400 font-bold' : 'text-neutral-500'}`}>
                                  {formatTimeSince(ticket.created_at)}
                                </span>
                                {isOverdue && <AlertTriangle className="h-3 w-3 text-rose-500" />}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-1">
                                {(ticket.status === 'open' || ticket.status === 'assigned') && (
                                  <button
                                    onClick={() => performAction('/api/journey/maintenance', { action: 'resolve', ticket_id: ticket.id }, `resolve-${ticket.id}`)}
                                    disabled={actionLoading === `resolve-${ticket.id}`}
                                    className="rounded-md border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950 px-2 py-1 text-[10px] font-semibold transition-colors disabled:opacity-40"
                                  >
                                    {actionLoading === `resolve-${ticket.id}` ? '…' : 'Resolve'}
                                  </button>
                                )}
                                {ticket.status === 'resolved' && (
                                  <button
                                    onClick={() => performAction('/api/journey/maintenance', { action: 'close', ticket_id: ticket.id }, `close-${ticket.id}`)}
                                    disabled={actionLoading === `close-${ticket.id}`}
                                    className="rounded-md border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900 px-2 py-1 text-[10px] font-semibold transition-colors disabled:opacity-40"
                                  >
                                    {actionLoading === `close-${ticket.id}` ? '…' : 'Close'}
                                  </button>
                                )}
                                {ticket.assigned_tech && ticket.status !== 'resolved' && ticket.status !== 'closed' && (
                                  <StatusBadge variant="info" showDot>{ticket.status === 'assigned' ? 'Assigned' : 'In Progress'}</StatusBadge>
                                )}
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

            {/* Preventive Maintenance Schedule */}
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 shadow-xs">
              <div className="flex items-center gap-2 border-b border-neutral-100 dark:border-neutral-900 pb-3 mb-3">
                <Calendar className="h-4 w-4 text-neutral-400" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Preventive Maintenance Schedule</h2>
              </div>
              <div className="flex flex-col items-center justify-center py-8 gap-3">
                <Building2 className="h-8 w-8 text-neutral-300" />
                <p className="text-xs text-neutral-500">Scheduled preventive maintenance tasks will appear here.</p>
                <p className="text-[10px] text-neutral-400 font-mono">Configure recurring maintenance cycles in Settings.</p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Assign Cleaner Modal */}
      <AnimatePresence>
        {assignRoom && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setAssignRoom(null)}
              className="absolute inset-0 bg-black/40 backdrop-blur-xs"
            />
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-sm bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 shadow-xl space-y-4"
            >
              <h3 className="text-sm font-bold">Assign Cleaner</h3>
              <p className="text-xs text-neutral-400">Select a staff member for room cleaning.</p>
              <select
                value={assignStaff}
                onChange={e => setAssignStaff(e.target.value)}
                className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2 focus:outline-none"
              >
                <option value="">Choose staff…</option>
                {staffList.map(s => (
                  <option key={s.id} value={s.id}>{s.name} ({s.role})</option>
                ))}
              </select>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setAssignRoom(null)}
                  className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-4 py-2 text-xs font-semibold hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleAssignStaff}
                  disabled={!assignStaff}
                  className="rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 px-4 py-2 text-xs font-bold transition-colors disabled:opacity-40"
                >
                  Assign
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Assign Technician Modal */}
      <AnimatePresence>
        {assignTicket && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setAssignTicket(null)}
              className="absolute inset-0 bg-black/40 backdrop-blur-xs"
            />
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-sm bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 shadow-xl space-y-4"
            >
              <h3 className="text-sm font-bold">Assign Technician</h3>
              <p className="text-xs text-neutral-400">Choose a technician for this maintenance ticket.</p>
              <select
                value={assignTech}
                onChange={e => setAssignTech(e.target.value)}
                className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2 focus:outline-none"
              >
                <option value="">Choose technician…</option>
                {techList.map(t => (
                  <option key={t.id} value={t.id}>{t.name} ({t.role})</option>
                ))}
              </select>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setAssignTicket(null)}
                  className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-4 py-2 text-xs font-semibold hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleAssignTech}
                  disabled={!assignTech}
                  className="rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 px-4 py-2 text-xs font-bold transition-colors disabled:opacity-40"
                >
                  Assign
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
