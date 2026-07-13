'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import StatusBadge from '@/components/ui/StatusBadge';
import {
  LifeBuoy, Search, Filter, RefreshCw, Loader2, Plus, X, Send,
  AlertTriangle, ChevronDown, ChevronUp, MessageSquare, UserCheck,
  CheckCircle, Clock, ArrowUpRight
} from 'lucide-react';

interface Ticket {
  id: string; hotel_id: string; hotel_name: string;
  subject: string; description: string; category: string;
  priority: string; status: string; assigned_to: string | null;
  assigned_email: string | null; internal_notes: string | null;
  sla_deadline: string | null; created_at: string;
}

const PRIORITY_COLORS: Record<string, string> = {
  low: 'text-green-500', medium: 'text-yellow-500', high: 'text-orange-500',
  urgent: 'text-red-500', critical: 'text-red-600',
};

const STATUS_VARIANTS: Record<string, 'warning' | 'info' | 'success' | 'error' | 'neutral'> = {
  open: 'warning', assigned: 'info', in_progress: 'info', waiting: 'warning',
  resolved: 'success', closed: 'neutral', escalated: 'error',
};

export default function SupportPage() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [messages, setMessages] = useState<any[]>([]);
  const [newMessage, setNewMessage] = useState('');

  const hotelId = '';

  const fetchTickets = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      if (priorityFilter) params.set('priority', priorityFilter);
      if (search) params.set('search', search);
      params.set('limit', '100');

      const res = await fetch(`/api/super-admin/support?${params}`);
      const data = await res.json();
      if (data.success) { setTickets(data.tickets); setStats(data.stats); }
    } catch (err) {
      console.error('[Support]', err);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, priorityFilter, search]);

  useEffect(() => { fetchTickets(); }, [fetchTickets]);

  const loadMessages = async (ticketId: string) => {
    try {
      const res = await fetch(`/api/super-admin/support?ticket_id=${ticketId}`);
      // Messages would be from a separate endpoint in production
    } catch (err) { console.error(err); }
  };

  const handleAction = async (action: string, payload: any) => {
    try {
      const res = await fetch('/api/super-admin/support', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...payload }),
      });
      const data = await res.json();
      if (data.success) fetchTickets();
    } catch (err) { console.error(err); }
  };

  const statCards = [
    { label: 'Open', value: stats?.open_count || 0, color: 'text-yellow-500', icon: Clock },
    { label: 'Assigned', value: stats?.assigned_count || 0, color: 'text-blue-500', icon: UserCheck },
    { label: 'Urgent', value: stats?.urgent_count || 0, color: 'text-red-500', icon: AlertTriangle },
    { label: 'Resolved', value: stats?.resolved_count || 0, color: 'text-green-500', icon: CheckCircle },
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Support Center</h1>
          <p className="text-xs text-neutral-500 mt-0.5">Manage support tickets across all hotels</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={fetchTickets} className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-2 hover:bg-neutral-50 dark:hover:bg-neutral-900">
            <RefreshCw className="h-4 w-4" />
          </button>
          <button onClick={() => setShowCreate(true)} className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2 text-xs font-semibold flex items-center gap-1.5">
            <Plus className="h-3.5 w-3.5" /> New Ticket
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        {statCards.map((card, i) => (
          <div key={i} className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 shadow-xs">
            <div className="flex items-center justify-between text-neutral-400 mb-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider">{card.label}</span>
              <card.icon className={`h-4 w-4 ${card.color}`} />
            </div>
            <div className={`text-2xl font-bold ${card.color}`}>{card.value}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-neutral-400" />
          <input type="text" placeholder="Search tickets or hotels..." value={search} onChange={e => setSearch(e.target.value)}
            className="w-full bg-transparent pl-9 pr-4 py-2 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-neutral-400" />
        </div>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
          className="bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2 focus:outline-none">
          <option value="">All Status</option>
          <option value="open">Open</option>
          <option value="assigned">Assigned</option>
          <option value="in_progress">In Progress</option>
          <option value="waiting">Waiting</option>
          <option value="resolved">Resolved</option>
          <option value="closed">Closed</option>
          <option value="escalated">Escalated</option>
        </select>
        <select value={priorityFilter} onChange={e => setPriorityFilter(e.target.value)}
          className="bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2 focus:outline-none">
          <option value="">All Priority</option>
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
          <option value="urgent">Urgent</option>
          <option value="critical">Critical</option>
        </select>
      </div>

      {loading ? (
        <div className="flex h-48 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-neutral-400" /><span className="ml-2 text-sm text-neutral-500">Loading tickets...</span></div>
      ) : tickets.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-48 gap-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950">
          <LifeBuoy className="h-8 w-8 text-neutral-300" />
          <p className="text-sm text-neutral-500">No support tickets found</p>
        </div>
      ) : (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/30 text-neutral-400">
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Subject</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Hotel</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Category</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Priority</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Status</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Assigned</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Created</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
                {tickets.map((ticket) => (
                  <React.Fragment key={ticket.id}>
                    <tr className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/20 transition-colors cursor-pointer"
                      onClick={() => setExpandedId(expandedId === ticket.id ? null : ticket.id)}>
                      <td className="px-4 py-3 font-medium text-neutral-900 dark:text-white">{ticket.subject}</td>
                      <td className="px-4 py-3 text-neutral-600 dark:text-neutral-400">{ticket.hotel_name}</td>
                      <td className="px-4 py-3"><span className="rounded-full bg-neutral-100 dark:bg-neutral-900 px-2 py-0.5 text-[10px] font-medium">{ticket.category}</span></td>
                      <td className="px-4 py-3"><span className={`font-semibold text-[11px] ${PRIORITY_COLORS[ticket.priority] || ''}`}>{ticket.priority}</span></td>
                      <td className="px-4 py-3"><StatusBadge variant={STATUS_VARIANTS[ticket.status]}>{ticket.status}</StatusBadge></td>
                      <td className="px-4 py-3 text-neutral-500">{ticket.assigned_email || '—'}</td>
                      <td className="px-4 py-3 text-neutral-500 font-mono text-[11px]">{new Date(ticket.created_at).toLocaleDateString()}</td>
                      <td className="px-4 py-3">
                        <div className="flex gap-1" onClick={e => e.stopPropagation()}>
                          {ticket.status === 'open' && (
                            <button onClick={() => handleAction('assign', { ticket_id: ticket.id, assigned_to: null })}
                              className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-2 py-1 text-[10px] font-semibold hover:bg-neutral-50 dark:hover:bg-neutral-900">
                              Assign
                            </button>
                          )}
                          {(ticket.status === 'assigned' || ticket.status === 'in_progress') && (
                            <button onClick={() => handleAction('update-status', { ticket_id: ticket.id, status: 'resolved' })}
                              className="rounded-lg bg-green-600 text-white px-2 py-1 text-[10px] font-semibold hover:bg-green-700">
                              Resolve
                            </button>
                          )}
                          {ticket.status !== 'closed' && ticket.status !== 'resolved' && (
                            <button onClick={() => handleAction('update-status', { ticket_id: ticket.id, status: 'escalated' })}
                              className="rounded-lg bg-red-600 text-white px-2 py-1 text-[10px] font-semibold hover:bg-red-700">
                              Escalate
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    {expandedId === ticket.id && (
                      <tr>
                        <td colSpan={8} className="px-4 py-4 bg-neutral-50/30 dark:bg-neutral-900/10">
                          <div className="text-xs text-neutral-600 dark:text-neutral-400 mb-3">{ticket.description}</div>
                          <div className="flex gap-2 mb-3">
                            <input type="text" value={newMessage} onChange={e => setNewMessage(e.target.value)}
                              placeholder="Add a message..." className="flex-1 bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-1.5 text-xs" />
                            <button onClick={() => { handleAction('add-message', { ticket_id: ticket.id, message: newMessage }); setNewMessage(''); }}
                              className="rounded-lg bg-indigo-600 text-white px-3 py-1.5 text-xs font-semibold flex items-center gap-1">
                              <Send className="h-3 w-3" /> Send
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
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
              <h3 className="text-sm font-bold">Create Support Ticket</h3>
              <button onClick={() => setShowCreate(false)} className="p-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-900"><X className="h-4 w-4" /></button>
            </div>
            <p className="text-xs text-neutral-500 mb-4">This will create a support ticket for the selected hotel.</p>
            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-semibold text-neutral-400 uppercase block mb-1">Subject</label>
                <input type="text" id="create-subject" className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm" placeholder="Brief subject" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-neutral-400 uppercase block mb-1">Description</label>
                <textarea id="create-desc" rows={3} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm" placeholder="Describe the issue..." />
              </div>
              <div className="flex gap-2">
                <div className="flex-1">
                  <label className="text-[11px] font-semibold text-neutral-400 uppercase block mb-1">Priority</label>
                  <select id="create-priority" className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm">
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
                <div className="flex-1">
                  <label className="text-[11px] font-semibold text-neutral-400 uppercase block mb-1">Category</label>
                  <select id="create-category" className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm">
                    <option value="general">General</option>
                    <option value="billing">Billing</option>
                    <option value="technical">Technical</option>
                    <option value="feature">Feature Request</option>
                    <option value="account">Account</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-6">
              <button onClick={() => setShowCreate(false)} className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-4 py-2 text-xs font-semibold">Cancel</button>
              <button onClick={() => {
                const subject = (document.getElementById('create-subject') as HTMLInputElement)?.value;
                const desc = (document.getElementById('create-desc') as HTMLTextAreaElement)?.value;
                const priority = (document.getElementById('create-priority') as HTMLSelectElement)?.value;
                const category = (document.getElementById('create-category') as HTMLSelectElement)?.value;
                if (subject && desc) {
                  handleAction('create', { subject, description: desc, priority, category, hotel_id: hotelId || '00000000-0000-0000-0000-000000000000' });
                  setShowCreate(false);
                }
              }} className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-semibold">
                Create Ticket
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}</AnimatePresence>
    </div>
  );
}
