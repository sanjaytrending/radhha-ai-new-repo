'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Search, X, Building2, Users, UserCheck, CalendarCheck, MessageSquare,
  Loader2, ArrowRight, Command
} from 'lucide-react';

interface SearchResults {
  hotels: any[];
  users: any[];
  guests: any[];
  bookings: any[];
  conversations: any[];
}

const CATEGORY_CONFIG = [
  { key: 'hotels', label: 'Hotels', icon: Building2, color: 'text-blue-500', href: (item: any) => `/super-admin/hotels` },
  { key: 'users', label: 'Users', icon: Users, color: 'text-violet-500', href: () => `/super-admin/hotels` },
  { key: 'guests', label: 'Guests', icon: UserCheck, color: 'text-emerald-500', href: () => `/super-admin/hotels` },
  { key: 'bookings', label: 'Bookings', icon: CalendarCheck, color: 'text-amber-500', href: () => `/super-admin/hotels` },
  { key: 'conversations', label: 'Conversations', icon: MessageSquare, color: 'text-pink-500', href: () => `/super-admin/hotels` },
] as const;

export default function EnterpriseSearch() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Global Cmd+K / Ctrl+K listener
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  // Focus input when modal opens
  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 50);
    } else {
      setQuery('');
      setResults(null);
      setSelectedIndex(0);
    }
  }, [open]);

  // Debounced search
  const performSearch = useCallback(async (q: string) => {
    if (q.length < 2) {
      setResults(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`/api/super-admin/search?q=${encodeURIComponent(q)}&limit=8`);
      const data = await res.json();
      if (data.success) {
        setResults(data.results);
        setSelectedIndex(0);
      }
    } catch (err) {
      console.error('[EnterpriseSearch]', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => performSearch(query), 250);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [query, performSearch]);

  // Flatten results for keyboard navigation
  const flatItems: { category: string; item: any; href: string }[] = [];
  if (results) {
    for (const cat of CATEGORY_CONFIG) {
      const items = results[cat.key as keyof SearchResults] || [];
      for (const item of items) {
        flatItems.push({ category: cat.key, item, href: cat.href(item) });
      }
    }
  }

  // Keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((i) => Math.min(i + 1, flatItems.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && flatItems[selectedIndex]) {
      e.preventDefault();
      router.push(flatItems[selectedIndex].href);
      setOpen(false);
    }
  };

  const totalResults = flatItems.length;

  return (
    <>
      {/* Trigger button */}
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 px-3 py-2 text-xs text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 transition-colors shadow-sm"
      >
        <Search className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Search platform...</span>
        <kbd className="hidden sm:inline-flex items-center gap-0.5 rounded border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 px-1.5 py-0.5 font-mono text-[10px]">
          <Command className="h-2.5 w-2.5" />K
        </kbd>
      </button>

      {/* Modal overlay */}
      <AnimatePresence>
        {open && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm"
              onClick={() => setOpen(false)}
            />

            {/* Palette */}
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: -10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: -10 }}
              transition={{ duration: 0.15, ease: 'easeOut' }}
              className="fixed inset-x-0 top-[15vh] z-50 mx-auto w-full max-w-xl"
            >
              <div className="mx-4 overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-2xl">
                {/* Search input */}
                <div className="flex items-center gap-3 border-b border-neutral-100 dark:border-neutral-800 px-4 py-3">
                  <Search className="h-5 w-5 text-neutral-400 shrink-0" />
                  <input
                    ref={inputRef}
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Search hotels, guests, bookings, users..."
                    className="flex-1 bg-transparent text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none"
                  />
                  {loading && <Loader2 className="h-4 w-4 animate-spin text-neutral-400" />}
                  <button onClick={() => setOpen(false)} className="rounded-lg p-1 hover:bg-neutral-100 dark:hover:bg-neutral-800">
                    <X className="h-4 w-4 text-neutral-400" />
                  </button>
                </div>

                {/* Results */}
                <div className="max-h-[50vh] overflow-y-auto">
                  {query.length >= 2 && !loading && totalResults === 0 && (
                    <div className="px-4 py-8 text-center text-sm text-neutral-400">
                      No results for &ldquo;{query}&rdquo;
                    </div>
                  )}

                  {query.length < 2 && !loading && (
                    <div className="px-4 py-8 text-center text-sm text-neutral-400">
                      Type at least 2 characters to search
                    </div>
                  )}

                  {results && CATEGORY_CONFIG.map((cat) => {
                    const items = results[cat.key as keyof SearchResults] || [];
                    if (items.length === 0) return null;
                    const Icon = cat.icon;

                    return (
                      <div key={cat.key}>
                        <div className="sticky top-0 z-10 bg-neutral-50/90 dark:bg-neutral-900/90 backdrop-blur-sm px-4 py-2 text-[10px] uppercase tracking-widest font-bold text-neutral-400">
                          <div className="flex items-center gap-1.5">
                            <Icon className={`h-3 w-3 ${cat.color}`} />
                            {cat.label}
                            <span className="ml-auto text-neutral-300 dark:text-neutral-600">{items.length}</span>
                          </div>
                        </div>
                        {items.map((item: any, i: number) => {
                          const globalIdx = flatItems.findIndex(
                            (fi) => fi.category === cat.key && fi.item === item
                          );
                          const isSelected = globalIdx === selectedIndex;

                          return (
                            <button
                              key={item.id}
                              onClick={() => {
                                router.push(cat.href(item));
                                setOpen(false);
                              }}
                              onMouseEnter={() => setSelectedIndex(globalIdx)}
                              className={`flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm transition-colors ${
                                isSelected
                                  ? 'bg-neutral-100 dark:bg-neutral-800'
                                  : 'hover:bg-neutral-50 dark:hover:bg-neutral-900'
                              }`}
                            >
                              <div className="flex-1 min-w-0">
                                <div className="font-medium text-neutral-900 dark:text-neutral-100 truncate">
                                  {item.name || item.booking_reference || item.guest_name || item.email || item.id}
                                </div>
                                <div className="text-xs text-neutral-400 truncate">
                                  {renderSubtitle(cat.key, item)}
                                </div>
                              </div>
                              {item.status && (
                                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                                  item.status === 'active' || item.status === 'confirmed'
                                    ? 'bg-green-50 text-green-600 dark:bg-green-900/30 dark:text-green-400'
                                    : item.status === 'suspended' || item.status === 'cancelled' || item.status === 'failed'
                                    ? 'bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-400'
                                    : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400'
                                }`}>
                                  {item.status}
                                </span>
                              )}
                              <ArrowRight className={`h-3.5 w-3.5 shrink-0 transition-opacity ${isSelected ? 'opacity-100 text-neutral-400' : 'opacity-0'}`} />
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>

                {/* Footer */}
                <div className="flex items-center justify-between border-t border-neutral-100 dark:border-neutral-800 px-4 py-2 text-[10px] text-neutral-400">
                  <div className="flex items-center gap-3">
                    <span className="flex items-center gap-1"><kbd className="rounded border border-neutral-200 dark:border-neutral-700 px-1 font-mono">↑↓</kbd> Navigate</span>
                    <span className="flex items-center gap-1"><kbd className="rounded border border-neutral-200 dark:border-neutral-700 px-1 font-mono">↵</kbd> Open</span>
                    <span className="flex items-center gap-1"><kbd className="rounded border border-neutral-200 dark:border-neutral-700 px-1 font-mono">esc</kbd> Close</span>
                  </div>
                  {totalResults > 0 && (
                    <span>{totalResults} result{totalResults !== 1 ? 's' : ''}</span>
                  )}
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}

function renderSubtitle(category: string, item: any): string {
  switch (category) {
    case 'hotels':
      return item.slug ? `/${item.slug}` : item.id;
    case 'users':
      return [item.role, item.hotel_name].filter(Boolean).join(' · ');
    case 'guests':
      return [item.phone, item.hotel_name].filter(Boolean).join(' · ');
    case 'bookings':
      return [item.guest_name, item.hotel_name, item.check_in ? `Check-in: ${item.check_in}` : ''].filter(Boolean).join(' · ');
    case 'conversations':
      return [item.guest_name, item.platform, item.hotel_name].filter(Boolean).join(' · ');
    default:
      return '';
  }
}
