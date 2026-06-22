'use client';

import React, { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { 
  User, 
  Mail, 
  Phone, 
  Calendar, 
  Clock, 
  MessageSquare, 
  ArrowLeft, 
  ExternalLink,
  Plus,
  ShieldAlert,
  CheckCircle2,
  HelpCircle
} from 'lucide-react';

interface Guest {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  created_at: string;
}

interface TimelineEvent {
  event_type: 'guest_created' | 'booking_created' | 'conversation_started';
  title: string;
  description: string;
  timestamp: string;
  metadata?: {
    booking_id?: string;
    conversation_id?: string;
  };
}

export default function GuestProfile() {
  const params = useParams();
  const router = useRouter();
  const guestId = params.id as string;

  const [guest, setGuest] = useState<Guest | null>(null);
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadGuestData() {
      try {
        setLoading(true);
        setError(null);
        
        const res = await fetch(`/api/guests/${guestId}/timeline`);
        const data = await res.json();
        
        if (!res.ok) {
          throw new Error(data.error || 'Failed to load guest timeline.');
        }

        if (data.success) {
          setGuest(data.guest);
          setTimeline(data.timeline);
        }
      } catch (err: any) {
        console.error('[Load Guest CRM Failed]:', err);
        setError(err.message || 'An error occurred while fetching data.');
      } finally {
        setLoading(false);
      }
    }

    if (guestId) {
      loadGuestData();
    }
  }, [guestId]);

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  const formatDateTime = (dateStr: string) => {
    const d = new Date(dateStr);
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const getEventIcon = (type: TimelineEvent['event_type']) => {
    switch (type) {
      case 'guest_created':
        return (
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/60 shadow-xs">
            <User className="h-4 w-4" />
          </div>
        );
      case 'booking_created':
        return (
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-100 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400 border border-blue-200 dark:border-blue-900/60 shadow-xs">
            <Calendar className="h-4 w-4" />
          </div>
        );
      case 'conversation_started':
        return (
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-purple-100 text-purple-600 dark:bg-purple-950/50 dark:text-purple-400 border border-purple-200 dark:border-purple-900/60 shadow-xs">
            <MessageSquare className="h-4 w-4" />
          </div>
        );
      default:
        return (
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-neutral-100 text-neutral-600 dark:bg-neutral-900 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-800 shadow-xs">
            <HelpCircle className="h-4 w-4" />
          </div>
        );
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-neutral-500 font-mono">
        Loading guest CRM records...
      </div>
    );
  }

  if (error || !guest) {
    return (
      <div className="space-y-4">
        <button
          onClick={() => router.back()}
          className="flex items-center gap-2 text-xs font-semibold text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Dashboard
        </button>
        <div className="rounded-xl border border-red-200 bg-red-50/50 dark:border-red-950 dark:bg-red-950/20 p-6 text-center">
          <ShieldAlert className="mx-auto h-8 w-8 text-red-500" />
          <h2 className="text-sm font-bold text-red-800 dark:text-red-300 mt-2">Error Loading Guest CRM</h2>
          <p className="text-xs text-neutral-500 mt-1">{error || 'Guest records could not be resolved.'}</p>
        </div>
      </div>
    );
  }

  const staysCount = timeline.filter((e) => e.event_type === 'booking_created').length;

  return (
    <div className="space-y-8 max-w-4xl mx-auto">
      {/* Back Button */}
      <div>
        <button
          onClick={() => router.back()}
          className="inline-flex items-center gap-2 text-xs font-semibold text-neutral-500 hover:text-neutral-900 dark:hover:text-white transition-colors"
        >
          <ArrowLeft className="h-4 w-4" /> Back to List
        </button>
      </div>

      {/* Profile Detail Card */}
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-6 sm:p-8 shadow-xs relative overflow-hidden">
        {/* Glow */}
        <div className="absolute right-0 top-0 -mr-16 -mt-16 w-48 h-48 bg-neutral-100 dark:bg-neutral-900 rounded-full blur-3xl opacity-50 pointer-events-none" />

        <div className="flex flex-col gap-6 sm:flex-row sm:items-center justify-between relative z-10">
          <div className="flex items-center gap-5">
            {/* Initials Avatar */}
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 text-xl font-bold font-mono">
              {getInitials(guest.name)}
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-white">{guest.name}</h1>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-xs text-neutral-500">
                <span className="font-mono">ID: {guest.id.slice(0, 8)}...</span>
                <span>•</span>
                <span>Registered {new Date(guest.created_at).toLocaleDateString()}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => router.push(`/dashboard/bookings/calendar?guest_id=${guest.id}`)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900 px-3.5 py-2 text-xs font-semibold transition-colors"
            >
              <Plus className="h-3.5 w-3.5" /> Book Room
            </button>
          </div>
        </div>

        {/* Info Grid */}
        <div className="grid gap-4 mt-8 pt-8 border-t border-neutral-100 dark:border-neutral-900 sm:grid-cols-3">
          <div className="flex items-center gap-3 rounded-xl bg-neutral-50/50 dark:bg-neutral-900/30 p-4 border border-neutral-100/50 dark:border-neutral-900/50">
            <Mail className="h-5 w-5 text-neutral-400 shrink-0" />
            <div className="min-w-0">
              <span className="text-[10px] font-semibold uppercase text-neutral-400 block">Email Address</span>
              <span className="text-xs font-medium text-neutral-800 dark:text-neutral-200 truncate block mt-0.5" title={guest.email || 'No email'}>
                {guest.email || 'No email registered'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-xl bg-neutral-50/50 dark:bg-neutral-900/30 p-4 border border-neutral-100/50 dark:border-neutral-900/50">
            <Phone className="h-5 w-5 text-neutral-400 shrink-0" />
            <div className="min-w-0">
              <span className="text-[10px] font-semibold uppercase text-neutral-400 block">WhatsApp / Phone</span>
              <span className="text-xs font-mono font-medium text-neutral-800 dark:text-neutral-200 truncate block mt-0.5" title={guest.phone || 'No phone'}>
                {guest.phone || 'No phone registered'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-xl bg-neutral-50/50 dark:bg-neutral-900/30 p-4 border border-neutral-100/50 dark:border-neutral-900/50">
            <Calendar className="h-5 w-5 text-neutral-400 shrink-0" />
            <div className="min-w-0">
              <span className="text-[10px] font-semibold uppercase text-neutral-400 block">Total Reservations</span>
              <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200 block mt-0.5">
                {staysCount} stay{staysCount === 1 ? '' : 's'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Guest Activity Timeline Section */}
      <div className="space-y-6">
        <div>
          <h2 className="text-lg font-bold tracking-tight">Activity History</h2>
          <p className="text-xs text-neutral-500">Chronological vertical guest timeline audit from messaging and booking channels.</p>
        </div>

        {/* Timeline List */}
        <div className="relative border-l border-neutral-200 dark:border-neutral-800 ml-4 pl-8 space-y-8 py-2">
          {timeline.length === 0 ? (
            <div className="text-center py-6 text-neutral-500 text-xs">No activity timeline items recorded.</div>
          ) : (
            timeline.map((event, index) => (
              <motion.div
                key={index}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.05 }}
                className="relative"
              >
                {/* Vertical marker circle */}
                <div className="absolute -left-[48px] top-1">
                  {getEventIcon(event.event_type)}
                </div>

                {/* Event Card */}
                <div className="group rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs transition-shadow hover:shadow-md">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center justify-between">
                    <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">
                      {event.title}
                    </h3>
                    <div className="flex items-center gap-1.5 text-[10px] font-mono text-neutral-400">
                      <Clock className="h-3 w-3" />
                      <span>{formatDateTime(event.timestamp)}</span>
                    </div>
                  </div>
                  
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed mt-2">
                    {event.description}
                  </p>

                  {/* Contextual Action Buttons */}
                  {event.event_type === 'booking_created' && event.metadata?.booking_id && (
                    <div className="mt-4 flex gap-2">
                      <button
                        onClick={() => router.push('/dashboard/bookings/calendar')}
                        className="inline-flex items-center gap-1 rounded-lg border border-neutral-100 hover:bg-neutral-50 dark:border-neutral-900 dark:hover:bg-neutral-900/60 px-2.5 py-1 text-[10px] font-semibold text-neutral-600 dark:text-neutral-400 transition-colors"
                      >
                        Calendar View <ExternalLink className="h-3 w-3" />
                      </button>
                    </div>
                  )}

                  {event.event_type === 'conversation_started' && event.metadata?.conversation_id && (
                    <div className="mt-4 flex gap-2">
                      <button
                        onClick={() => router.push(`/dashboard/chats`)}
                        className="inline-flex items-center gap-1 rounded-lg border border-neutral-100 hover:bg-neutral-50 dark:border-neutral-900 dark:hover:bg-neutral-900/60 px-2.5 py-1 text-[10px] font-semibold text-neutral-600 dark:text-neutral-400 transition-colors"
                      >
                        Open Live Chat <ExternalLink className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>
              </motion.div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
