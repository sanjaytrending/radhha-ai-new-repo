'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import {
  Users, RefreshCw, Loader2, Plus, X, Search,
  Filter, Sliders, Play, Eye, Trash2, ChevronRight,
  Layers, Tag, UserCheck, Settings
} from 'lucide-react';

interface Segment {
  id: string;
  name: string;
  description: string | null;
  criteria: Record<string, any>;
  is_dynamic: boolean;
  member_count: number;
  created_at: string;
}

interface SegmentMember {
  id: string;
  guest_id: string;
  guest_name: string;
  guest_email: string;
  created_at: string;
}

const initialCriteria = {
  min_stays: 0, min_spend: 0, last_visit_days: 0,
  vip_only: false, returning_only: false, occasion_type: '',
  booking_source: '', min_bookings: 0,
};

export default function SegmentsPage() {
  const { data: session } = useSession();
  const hotelId = (session?.user as any)?.hotel_id;

  const [segments, setSegments] = useState<Segment[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [segmentName, setSegmentName] = useState('');
  const [segmentDesc, setSegmentDesc] = useState('');
  const [isDynamic, setIsDynamic] = useState(true);
  const [criteria, setCriteria] = useState(initialCriteria);
  const [evaluating, setEvaluating] = useState(false);
  const [autoRunning, setAutoRunning] = useState(false);
  const [viewMembers, setViewMembers] = useState<string | null>(null);
  const [members, setMembers] = useState<SegmentMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [autoResult, setAutoResult] = useState<{ segment_name: string; matched: number }[] | null>(null);

  const fetchSegments = useCallback(async () => {
    if (!hotelId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/segments?hotel_id=${hotelId}`);
      const data = await res.json();
      if (data.success) setSegments(data.segments);
    } catch (err) {
      console.error('[Segments] Fetch failed:', err);
    } finally {
      setLoading(false);
    }
  }, [hotelId]);

  useEffect(() => { fetchSegments(); }, [fetchSegments]);

  const createSegment = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/segments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create', name: segmentName, description: segmentDesc,
          criteria, is_dynamic: isDynamic, hotel_id: hotelId,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setShowCreateModal(false);
        setSegmentName('');
        setSegmentDesc('');
        setCriteria(initialCriteria);
        setIsDynamic(true);
        fetchSegments();
      }
    } catch (err) {
      console.error('[Segments] Create failed:', err);
    } finally {
      setSaving(false);
    }
  };

  const evaluateSegment = async (id: string) => {
    setEvaluating(true);
    try {
      const res = await fetch('/api/segments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'evaluate', id, hotel_id: hotelId }),
      });
      const data = await res.json();
      if (data.success) fetchSegments();
    } catch (err) {
      console.error('[Segments] Evaluate failed:', err);
    } finally {
      setEvaluating(false);
    }
  };

  const deleteSegment = async (id: string) => {
    try {
      const res = await fetch('/api/segments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', id, hotel_id: hotelId }),
      });
      const data = await res.json();
      if (data.success) fetchSegments();
    } catch (err) {
      console.error('[Segments] Delete failed:', err);
    }
  };

  const viewSegmentMembers = async (id: string) => {
    setViewMembers(id);
    setMembersLoading(true);
    try {
      const res = await fetch(`/api/segments?hotel_id=${hotelId}&segment_id=${id}`);
      const data = await res.json();
      if (data.success) setMembers(data.guests);
    } catch (err) {
      console.error('[Segments] Fetch members failed:', err);
    } finally {
      setMembersLoading(false);
    }
  };

  const runAutoSegment = async () => {
    setAutoRunning(true);
    setAutoResult(null);
    try {
      const res = await fetch('/api/segments/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hotel_id: hotelId }),
      });
      const data = await res.json();
      if (data.success) {
        setAutoResult(data.results);
        fetchSegments();
      }
    } catch (err) {
      console.error('[Segments] Auto evaluate failed:', err);
    } finally {
      setAutoRunning(false);
    }
  };

  const getCriteriaSummary = (c: Record<string, any>): string => {
    const parts: string[] = [];
    if (c.min_stays > 0) parts.push(`≥${c.min_stays} stays`);
    if (c.min_spend > 0) parts.push(`₹${c.min_spend}+ spend`);
    if (c.last_visit_days > 0) parts.push(`visited ≤${c.last_visit_days}d`);
    if (c.vip_only) parts.push('VIP only');
    if (c.returning_only) parts.push('Returning');
    if (c.occasion_type) parts.push(c.occasion_type);
    if (c.booking_source) parts.push(`Source: ${c.booking_source}`);
    if (c.min_bookings > 0) parts.push(`≥${c.min_bookings} bookings`);
    return parts.length > 0 ? parts.join(', ') : 'No criteria';
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Guest Segments</h1>
          <p className="text-xs text-neutral-500 mt-0.5">Create and manage dynamic guest segments for targeted engagement.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={runAutoSegment} disabled={autoRunning}
            className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900 px-3 py-2 text-xs font-semibold transition-colors">
            <Play className="h-3.5 w-3.5" /> {autoRunning ? 'Evaluating...' : 'Run All'}
          </button>
          <button onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2 text-xs font-semibold transition-colors">
            <Plus className="h-3.5 w-3.5" /> Create Segment
          </button>
          <button onClick={fetchSegments} className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-2 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors">
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Auto-segment result toast */}
      {autoResult && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-950/20 p-4">
          <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300 mb-2">Auto-segment Complete</p>
          <div className="space-y-1">
            {autoResult.map((r, i) => (
              <div key={i} className="flex items-center justify-between text-xs text-emerald-700 dark:text-emerald-400">
                <span>{r.segment_name}</span>
                <span className="font-bold">{r.matched} guests</span>
              </div>
            ))}
          </div>
          <button onClick={() => setAutoResult(null)} className="mt-2 text-xs text-emerald-600 hover:underline">Dismiss</button>
        </div>
      )}

      {/* Segments Grid */}
      {loading ? (
        <div className="flex h-48 items-center justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-neutral-400" />
        </div>
      ) : segments.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-48 gap-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950">
          <Layers className="h-8 w-8 text-neutral-300" />
          <p className="text-sm text-neutral-500">No segments yet. Create your first segment to group guests.</p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {segments.map((segment) => (
            <div key={segment.id} className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs hover:border-indigo-500/30 transition-colors">
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Tag className="h-4 w-4 text-indigo-500" />
                  <h3 className="font-bold text-sm text-neutral-900 dark:text-white">{segment.name}</h3>
                </div>
                <div className="flex gap-1">
                  <button onClick={() => evaluateSegment(segment.id)} disabled={evaluating}
                    className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-900 rounded" title="Evaluate">
                    <Play className="h-3.5 w-3.5 text-neutral-400 hover:text-indigo-600" />
                  </button>
                  <button onClick={() => viewSegmentMembers(segment.id)}
                    className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-900 rounded" title="View Members">
                    <Eye className="h-3.5 w-3.5 text-neutral-400 hover:text-indigo-600" />
                  </button>
                  <button onClick={() => deleteSegment(segment.id)}
                    className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-900 rounded" title="Delete">
                    <Trash2 className="h-3.5 w-3.5 text-neutral-400 hover:text-rose-600" />
                  </button>
                </div>
              </div>
              {segment.description && (
                <p className="text-xs text-neutral-500 mb-2">{segment.description}</p>
              )}
              <div className="flex items-center gap-2 mb-3">
                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  segment.is_dynamic
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/30 dark:text-blue-400'
                    : 'bg-neutral-50 text-neutral-600 dark:bg-neutral-900 dark:text-neutral-400'
                }`}>
                  {segment.is_dynamic ? 'Dynamic' : 'Static'}
                </span>
                <span className="inline-flex items-center gap-1 text-xs text-neutral-500">
                  <Users className="h-3 w-3" /> {segment.member_count}
                </span>
              </div>
              <div className="text-[10px] text-neutral-400 bg-neutral-50 dark:bg-neutral-900/50 rounded-lg px-2 py-1.5">
                {getCriteriaSummary(segment.criteria)}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Segment Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-950 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-6 w-full max-w-lg mx-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold">Create Segment</h3>
              <button onClick={() => setShowCreateModal(false)} className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-900 rounded-lg">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Name</label>
                <input value={segmentName} onChange={e => setSegmentName(e.target.value)}
                  className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm mt-1" />
              </div>
              <div>
                <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Description</label>
                <textarea value={segmentDesc} onChange={e => setSegmentDesc(e.target.value)} rows={2}
                  className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm mt-1" />
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" id="isDynamic" checked={isDynamic} onChange={e => setIsDynamic(e.target.checked)}
                  className="rounded border-neutral-300" />
                <label htmlFor="isDynamic" className="text-sm font-medium">Dynamic segment (auto-updates)</label>
              </div>

              <div className="border-t border-neutral-200 dark:border-neutral-800 pt-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-3">Criteria</h4>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-semibold text-neutral-400">Min Stays</label>
                    <input type="number" min={0} value={criteria.min_stays}
                      onChange={e => setCriteria(p => ({ ...p, min_stays: parseInt(e.target.value) || 0 }))}
                      className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-2 py-1.5 text-xs mt-0.5" />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold text-neutral-400">Min Spend (₹)</label>
                    <input type="number" min={0} value={criteria.min_spend}
                      onChange={e => setCriteria(p => ({ ...p, min_spend: parseInt(e.target.value) || 0 }))}
                      className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-2 py-1.5 text-xs mt-0.5" />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold text-neutral-400">Last Visit (days)</label>
                    <input type="number" min={0} value={criteria.last_visit_days}
                      onChange={e => setCriteria(p => ({ ...p, last_visit_days: parseInt(e.target.value) || 0 }))}
                      className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-2 py-1.5 text-xs mt-0.5" />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold text-neutral-400">Min Bookings</label>
                    <input type="number" min={0} value={criteria.min_bookings}
                      onChange={e => setCriteria(p => ({ ...p, min_bookings: parseInt(e.target.value) || 0 }))}
                      className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-2 py-1.5 text-xs mt-0.5" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 mt-3">
                  <div>
                    <label className="text-[10px] font-semibold text-neutral-400">Occasion Type</label>
                    <select value={criteria.occasion_type}
                      onChange={e => setCriteria(p => ({ ...p, occasion_type: e.target.value }))}
                      className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-2 py-1.5 text-xs mt-0.5">
                      <option value="">Any</option>
                      <option value="birthday">Birthday</option>
                      <option value="anniversary">Anniversary</option>
                      <option value="honeymoon">Honeymoon</option>
                      <option value="wedding">Wedding</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold text-neutral-400">Booking Source</label>
                    <select value={criteria.booking_source}
                      onChange={e => setCriteria(p => ({ ...p, booking_source: e.target.value }))}
                      className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-2 py-1.5 text-xs mt-0.5">
                      <option value="">Any</option>
                      <option value="direct">Direct</option>
                      <option value="whatsapp">WhatsApp</option>
                      <option value="ota">OTA</option>
                      <option value="website">Website</option>
                    </select>
                  </div>
                </div>
                <div className="flex gap-4 mt-3">
                  <label className="flex items-center gap-1.5 text-xs">
                    <input type="checkbox" checked={criteria.vip_only}
                      onChange={e => setCriteria(p => ({ ...p, vip_only: e.target.checked }))} />
                    VIP Only
                  </label>
                  <label className="flex items-center gap-1.5 text-xs">
                    <input type="checkbox" checked={criteria.returning_only}
                      onChange={e => setCriteria(p => ({ ...p, returning_only: e.target.checked }))} />
                    Returning Only
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button onClick={() => setShowCreateModal(false)} className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-4 py-2 text-xs font-semibold">Cancel</button>
                <button onClick={createSegment} disabled={saving || !segmentName}
                  className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-semibold disabled:opacity-50">
                  {saving ? 'Creating...' : 'Create Segment'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* View Members Modal */}
      {viewMembers && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-950 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-6 w-full max-w-lg mx-4 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold">Segment Members</h3>
              <button onClick={() => setViewMembers(null)} className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-900 rounded-lg">
                <X className="h-4 w-4" />
              </button>
            </div>
            {membersLoading ? (
              <div className="flex h-32 items-center justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-neutral-400" />
              </div>
            ) : members.length === 0 ? (
              <p className="text-sm text-neutral-500 py-8 text-center">No members in this segment. Run evaluation first.</p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {members.map((m) => (
                  <div key={m.id} className="flex items-center justify-between rounded-lg border border-neutral-200 dark:border-neutral-800 px-3 py-2">
                    <div>
                      <div className="text-sm font-semibold text-neutral-900 dark:text-white">{m.guest_name}</div>
                      <div className="text-[10px] text-neutral-400">{m.guest_email}</div>
                    </div>
                    <UserCheck className="h-4 w-4 text-emerald-500" />
                  </div>
                ))}
              </div>
            )}
            <div className="flex justify-end mt-4">
              <button onClick={() => setViewMembers(null)} className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-4 py-2 text-xs font-semibold">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
