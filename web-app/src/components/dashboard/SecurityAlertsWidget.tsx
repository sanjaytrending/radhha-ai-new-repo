'use client';

import React, { useState, useEffect } from 'react';
import { ShieldAlert, ShieldCheck, RefreshCw, CheckCircle, Clock, Globe } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { getSocketClient } from '@/lib/socket/client';

interface SecurityEvent {
  id: string;
  hotel_id: string | null;
  user_id: string | null;
  event_type: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  ip_address: string;
  details: Record<string, any>;
  resolved: boolean;
  resolved_at: string | null;
  resolved_by: string | null;
  created_at: string;
}

export default function SecurityAlertsWidget({
  hotelId,
  sessionToken,
  userRole
}: {
  hotelId: string;
  sessionToken: string;
  userRole: string;
}) {
  const [events, setEvents] = useState<SecurityEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Check if role is authorized
  const isAuthorized = userRole === 'Hotel Admin' || userRole === 'Super Admin';

  const loadEvents = async () => {
    try {
      setLoading(true);
      setError(null);
      
      const res = await fetch(`/api/security/events?limit=10&resolved=false`);
      if (!res.ok) {
        if (res.status === 403) {
          setError('Access Denied: You do not have permission to view security alerts.');
          return;
        }
        throw new Error(`Failed to load security alerts: ${res.statusText}`);
      }

      const data = await res.json();
      if (data.success) {
        setEvents(data.events);
      } else {
        throw new Error(data.error || 'Failed to load security alerts.');
      }
    } catch (err: any) {
      console.error('[Load Security Events Fail]:', err);
      setError(err.message || 'Failed to fetch security events.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isAuthorized) {
      setLoading(false);
      return;
    }

    loadEvents();
  }, [isAuthorized]);

  useEffect(() => {
    if (!isAuthorized || !sessionToken) return;

    // Connect to Socket.IO and register security event listener
    const socket = getSocketClient(sessionToken);
    if (!socket.connected) {
      socket.connect();
    }

    const handleNewSecurityAlert = (payload: any) => {
      // Structure the new event
      const newEvent: SecurityEvent = {
        id: payload.id || `local_${Date.now()}`,
        hotel_id: hotelId,
        user_id: payload.user_id || null,
        event_type: payload.event_type,
        severity: payload.severity || 'low',
        ip_address: payload.ip_address || '127.0.0.1',
        details: payload.details || {},
        resolved: false,
        resolved_at: null,
        resolved_by: null,
        created_at: payload.created_at || new Date().toISOString()
      };

      // Add to front of events list
      setEvents((prev) => [newEvent, ...prev.filter(e => e.id !== newEvent.id)].slice(0, 15));
    };

    socket.on('security_alert', handleNewSecurityAlert);

    return () => {
      socket.off('security_alert', handleNewSecurityAlert);
    };
  }, [isAuthorized, sessionToken, hotelId]);

  const handleResolve = async (eventId: string) => {
    setResolvingId(eventId);
    try {
      const res = await fetch('/api/security/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId })
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || 'Failed to resolve event');
      }

      // Optimistically update list to remove or mark resolved
      setEvents((prev) => prev.filter((e) => e.id !== eventId));
    } catch (err: any) {
      console.error('[Resolve Security Event Fail]:', err);
      alert(`Error resolving incident: ${err.message}`);
    } finally {
      setResolvingId(null);
    }
  };

  if (!isAuthorized) {
    return null; // Don't render anything if not an Admin
  }

  const getSeverityBadgeClass = (severity: string) => {
    switch (severity) {
      case 'critical':
        return 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20 animate-pulse';
      case 'high':
        return 'bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/20';
      case 'medium':
        return 'bg-yellow-500/10 text-yellow-600 dark:text-yellow-400 border-yellow-500/20';
      default:
        return 'bg-neutral-500/10 text-neutral-600 dark:text-neutral-400 border-neutral-500/20';
    }
  };

  const getEventName = (type: string) => {
    return type
      .split('_')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  };

  return (
    <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-900 pb-3">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-red-500" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">
            Security Incident Alerts
          </h2>
        </div>
        <button
          onClick={loadEvents}
          disabled={loading}
          className="p-1 rounded hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors text-neutral-400 hover:text-neutral-600"
          title="Refresh alerts"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {error && (
        <div className="text-center py-4 text-xs font-mono text-red-500 border border-red-200/50 bg-red-50/30 rounded-lg">
          {error}
        </div>
      )}

      {loading && events.length === 0 ? (
        <div className="flex items-center justify-center py-8 text-[11px] text-neutral-400 font-mono">
          Loading property security stream...
        </div>
      ) : events.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-8 text-center border border-dashed border-neutral-200 dark:border-neutral-800 rounded-lg">
          <ShieldCheck className="h-8 w-8 text-emerald-500 mb-2" />
          <p className="text-xs font-medium text-neutral-700 dark:text-neutral-300">No active incidents</p>
          <p className="text-[10px] text-neutral-400 mt-1 max-w-[200px]">
            Your multi-tenant perimeter and rate limiters are actively shielding the property.
          </p>
        </div>
      ) : (
        <div className="space-y-2 max-h-[350px] overflow-y-auto pr-1">
          <AnimatePresence initial={false}>
            {events.map((event) => (
              <motion.div
                key={event.id}
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2 }}
                className="flex items-start justify-between p-3 rounded-lg border border-neutral-100 dark:border-neutral-900/60 bg-neutral-50/30 dark:bg-neutral-900/10 text-xs gap-3"
              >
                <div className="flex-1 space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-neutral-900 dark:text-white">
                      {getEventName(event.event_type)}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold uppercase ${getSeverityBadgeClass(
                        event.severity
                      )}`}
                    >
                      {event.severity}
                    </span>
                  </div>

                  {/* Details summary */}
                  <p className="text-[11px] text-neutral-500 leading-normal break-words font-mono">
                    {event.details?.reason || event.details?.details || JSON.stringify(event.details)}
                  </p>

                  {/* Telemetry info */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-neutral-400 font-mono">
                    <span className="flex items-center gap-1">
                      <Globe className="h-3 w-3" /> {event.ip_address}
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3" /> {new Date(event.created_at).toLocaleTimeString()}
                    </span>
                  </div>
                </div>

                {/* Actions */}
                <button
                  onClick={() => handleResolve(event.id)}
                  disabled={resolvingId === event.id}
                  className="shrink-0 flex items-center gap-1 border border-neutral-200 dark:border-neutral-800 hover:border-emerald-500/30 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/20 text-neutral-500 hover:text-emerald-600 dark:hover:text-emerald-400 px-2 py-1 rounded transition-colors text-[10px] font-medium"
                >
                  <CheckCircle className="h-3 w-3" />
                  {resolvingId === event.id ? 'Resolving...' : 'Resolve'}
                </button>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
