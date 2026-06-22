'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Search, User, Calendar, MessageSquare, DoorOpen, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';

interface SearchResult {
  guests: any[];
  bookings: any[];
  conversations: any[];
  rooms: any[];
}

export function CommandPalette({ hotelId }: { hotelId: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult>({ guests: [], bookings: [], conversations: [], rooms: [] });
  const [loading, setLoading] = useState(false);
  
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);

  // Trigger command palette on Ctrl+K or Cmd+K
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Autofocus input on open
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 50);
      setQuery('');
      setResults({ guests: [], bookings: [], conversations: [], rooms: [] });
    }
  }, [isOpen]);

  // Reactive debounced search fetcher
  useEffect(() => {
    if (query.trim().length === 0) {
      setResults({ guests: [], bookings: [], conversations: [], rooms: [] });
      return;
    }

    const delayDebounceFn = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/dashboard/search?hotel_id=${hotelId}&q=${encodeURIComponent(query)}`);
        const data = await res.json();
        if (data.success) {
          setResults(data.results);
        }
      } catch (err) {
        console.error('[Search Query Fail]:', err);
      } finally {
        setLoading(false);
      }
    }, 300);

    return () => clearTimeout(delayDebounceFn);
  }, [query, hotelId]);

  const navigateTo = (path: string) => {
    setIsOpen(false);
    router.push(path);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh]">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-neutral-900/60 backdrop-blur-xs"
            onClick={() => setIsOpen(false)}
          />

          {/* Palette Box */}
          <motion.div
            initial={{ scale: 0.97, opacity: 0, y: -20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.97, opacity: 0, y: -20 }}
            transition={{ duration: 0.15 }}
            className="relative w-full max-w-2xl overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-2xl text-neutral-800 dark:text-neutral-200"
          >
            {/* Input Wrapper */}
            <div className="flex items-center border-b border-neutral-200 dark:border-neutral-800 px-4 py-3">
              <Search className="mr-3 h-5 w-5 text-neutral-400 dark:text-neutral-600" />
              <input
                ref={inputRef}
                type="text"
                placeholder="Search guests, bookings, conversations, rooms... (Esc to close)"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full bg-transparent text-sm focus:outline-hidden placeholder-neutral-400 dark:placeholder-neutral-600"
              />
              <button onClick={() => setIsOpen(false)} className="text-neutral-400 hover:text-neutral-600">
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Results Panel */}
            <div className="max-h-[50vh] overflow-y-auto p-4 space-y-4">
              {loading && <p className="text-center text-xs text-neutral-500">Searching...</p>}

              {!loading && query.trim().length === 0 && (
                <p className="text-center text-xs text-neutral-500">Type a keyword to begin global search.</p>
              )}

              {!loading && query.trim().length > 0 && 
               results.guests.length === 0 && 
               results.bookings.length === 0 && 
               results.conversations.length === 0 && 
               results.rooms.length === 0 && (
                <p className="text-center text-xs text-neutral-500">No matching results found.</p>
              )}

              {/* Guests Results */}
              {results.guests.length > 0 && (
                <div>
                  <h3 className="flex items-center text-xs font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-600 mb-2">
                    <User className="mr-1.5 h-3.5 w-3.5" /> Guests
                  </h3>
                  <div className="space-y-1">
                    {results.guests.map((g) => (
                      <button
                        key={g.id}
                        onClick={() => navigateTo(`/dashboard/guests/${g.id}`)}
                        className="flex w-full items-center justify-between rounded-md px-3 py-2 text-sm text-left hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors"
                      >
                        <span>{g.name}</span>
                        <span className="text-xs text-neutral-500">{g.phone || g.email || 'No Contact'}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Bookings Results */}
              {results.bookings.length > 0 && (
                <div>
                  <h3 className="flex items-center text-xs font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-600 mb-2">
                    <Calendar className="mr-1.5 h-3.5 w-3.5" /> Bookings
                  </h3>
                  <div className="space-y-1">
                    {results.bookings.map((b) => (
                      <button
                        key={b.id}
                        onClick={() => navigateTo(`/dashboard/bookings/calendar`)}
                        className="flex w-full items-center justify-between rounded-md px-3 py-2 text-sm text-left hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors"
                      >
                        <span className="font-mono">{b.booking_reference}</span>
                        <span className="text-xs text-neutral-500">Status: {b.status}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Conversations Results */}
              {results.conversations.length > 0 && (
                <div>
                  <h3 className="flex items-center text-xs font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-600 mb-2">
                    <MessageSquare className="mr-1.5 h-3.5 w-3.5" /> Live Chats
                  </h3>
                  <div className="space-y-1">
                    {results.conversations.map((c) => (
                      <button
                        key={c.id}
                        onClick={() => navigateTo(`/dashboard/chats?id=${c.id}`)}
                        className="flex w-full items-center justify-between rounded-md px-3 py-2 text-sm text-left hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors"
                      >
                        <span>{c.guest_name}</span>
                        <span className="text-xs text-neutral-500">{c.platform.toUpperCase()} ({c.responder_mode})</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Rooms Results */}
              {results.rooms.length > 0 && (
                <div>
                  <h3 className="flex items-center text-xs font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-600 mb-2">
                    <DoorOpen className="mr-1.5 h-3.5 w-3.5" /> Rooms
                  </h3>
                  <div className="space-y-1">
                    {results.rooms.map((r) => (
                      <button
                        key={r.id}
                        onClick={() => navigateTo(`/dashboard/bookings/calendar`)}
                        className="flex w-full items-center justify-between rounded-md px-3 py-2 text-sm text-left hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors"
                      >
                        <span>Room {r.room_number}</span>
                        <span className="text-xs text-neutral-500">{r.room_type_name} ({r.status})</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            
            {/* Footer tips */}
            <div className="flex items-center justify-between border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950/50 px-4 py-2.5 text-[10px] text-neutral-400">
              <div className="flex gap-3">
                <span><kbd className="bg-neutral-200 dark:bg-neutral-850 px-1 py-0.5 rounded-sm text-[9px]">Ctrl+Shift+D</kbd> Overview</span>
                <span><kbd className="bg-neutral-200 dark:bg-neutral-850 px-1 py-0.5 rounded-sm text-[9px]">Ctrl+Shift+C</kbd> Calendar</span>
                <span><kbd className="bg-neutral-200 dark:bg-neutral-850 px-1 py-0.5 rounded-sm text-[9px]">Ctrl+Shift+L</kbd> Chats</span>
              </div>
              <div>Press Esc to exit</div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
