'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Bell, Check, X, ShieldAlert, Sparkles, Calendar, MessageCircle } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { getSocketClient } from '@/lib/socket/client';

interface NotificationItem {
  id: string;
  message: string;
  type: 'takeover_request' | 'new_booking' | 'user_alert' | 'escalation';
  read: boolean;
  created_at: string;
}

export function NotificationCenter({ hotelId, sessionToken }: { hotelId: string; sessionToken: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Load initial notifications list
  useEffect(() => {
    async function loadNotifications() {
      try {
        const res = await fetch(`/api/dashboard/notifications?hotel_id=${hotelId}`);
        const data = await res.json();
        if (data.success) {
          setNotifications(data.notifications);
        }
      } catch (err) {
        console.error('[Load Notifications Fail]:', err);
      }
    }
    loadNotifications();
  }, [hotelId]);

  // Hook Socket.IO events for real-time notifications updates
  useEffect(() => {
    if (!sessionToken) return;

    const socket = getSocketClient(sessionToken);
    if (!socket.connected) {
      socket.connect();
    }

    const handleNewBooking = (payload: any) => {
      const newNotif: NotificationItem = {
        id: `local_${Date.now()}`,
        message: `New booking reference ${payload.booking_reference} created for Room ${payload.room_number}. Total: $${payload.total_amount}`,
        type: 'new_booking',
        read: false,
        created_at: new Date().toISOString(),
      };
      setNotifications((prev) => [newNotif, ...prev]);
    };

    const handleEscalation = (payload: any) => {
      const newNotif: NotificationItem = {
        id: `local_${Date.now()}`,
        message: `Human takeover escalation for guest ${payload.guest_name}. Reason: ${payload.reason}`,
        type: 'escalation',
        read: false,
        created_at: new Date().toISOString(),
      };
      setNotifications((prev) => [newNotif, ...prev]);
    };

    socket.on('booking_created', handleNewBooking);
    socket.on('escalation', handleEscalation);

    // Close popover when clicking outside
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);

    return () => {
      socket.off('booking_created', handleNewBooking);
      socket.off('escalation', handleEscalation);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [sessionToken]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const markAsRead = async (id: string) => {
    // Pessimistic state update
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));

    if (id.startsWith('local_')) return;

    try {
      await fetch('/api/dashboard/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hotel_id: hotelId, notification_id: id }),
      });
    } catch (err) {
      console.error('[Mark Read Fail]:', err);
    }
  };

  const markAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));

    try {
      await fetch('/api/dashboard/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hotel_id: hotelId, mark_all_read: true }),
      });
    } catch (err) {
      console.error('[Mark All Read Fail]:', err);
    }
  };

  const getIcon = (type: string) => {
    switch (type) {
      case 'escalation':
      case 'takeover_request':
        return <ShieldAlert className="h-4 w-4 text-red-500" />;
      case 'new_booking':
        return <Calendar className="h-4 w-4 text-emerald-500" />;
      case 'user_alert':
        return <MessageCircle className="h-4 w-4 text-blue-500" />;
      default:
        return <Sparkles className="h-4 w-4 text-neutral-500" />;
    }
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen((prev) => !prev)}
        className="relative rounded-lg p-2 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-700 dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-neutral-200 transition-colors"
      >
        <Bell className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[9px] font-bold text-white ring-2 ring-white dark:ring-neutral-950">
            {unreadCount}
          </span>
        )}
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }}
            transition={{ duration: 0.15 }}
            className="absolute right-0 mt-2 w-80 overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 px-4 py-3 bg-neutral-50 dark:bg-neutral-950/50">
              <span className="text-sm font-semibold">Notifications</span>
              {unreadCount > 0 && (
                <button
                  onClick={markAllRead}
                  className="flex items-center text-xs text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200"
                >
                  <Check className="mr-1 h-3.5 w-3.5" /> Mark all read
                </button>
              )}
            </div>

            {/* List */}
            <div className="max-h-60 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-900">
              {notifications.length === 0 ? (
                <div className="p-4 text-center text-xs text-neutral-500">No alerts or notifications.</div>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`flex items-start gap-3 p-3 transition-colors ${
                      n.read ? 'bg-transparent' : 'bg-neutral-50/50 dark:bg-neutral-900/30'
                    }`}
                  >
                    <div className="mt-0.5">{getIcon(n.type)}</div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium leading-relaxed break-words text-neutral-800 dark:text-neutral-200">
                        {n.message}
                      </p>
                      <span className="text-[10px] text-neutral-400">
                        {new Date(n.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    {!n.read && (
                      <button
                        onClick={() => markAsRead(n.id)}
                        className="text-neutral-300 hover:text-neutral-600 dark:text-neutral-700 dark:hover:text-neutral-400"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
