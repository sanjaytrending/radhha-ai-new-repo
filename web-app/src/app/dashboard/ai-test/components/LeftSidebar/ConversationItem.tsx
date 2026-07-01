'use client';

import { useState, useRef, useEffect } from 'react';
import { Conversation } from '../../types';
import {
  Star, Archive, Pin, Trash2, Copy, Edit3,
  Smartphone, Globe, Bot, User, MoreHorizontal
} from 'lucide-react';

interface ConversationItemProps {
  conversation: Conversation;
  isSelected: boolean;
  onSelect: () => void;
  onFavorite: (id: string, favorite: boolean) => void;
  onArchive: (id: string) => void;
  onPin: (id: string, pinned: boolean) => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  onRename: (id: string, title: string) => void;
}

export function ConversationItem({
  conversation,
  isSelected,
  onSelect,
  onFavorite,
  onArchive,
  onPin,
  onDelete,
  onDuplicate,
  onRename,
}: ConversationItemProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [newTitle, setNewTitle] = useState(conversation.title || conversation.guest_name || '');
  const menuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const initials = (conversation.guest_name || '?')
    .split(' ')
    .map(n => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  const formatTime = (ts: string) => {
    const d = new Date(ts);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 1) return 'now';
    if (diffMins < 60) return `${diffMins}m`;
    if (diffMins < 1440) return `${Math.floor(diffMins / 60)}h`;
    return d.toLocaleDateString();
  };

  const statusColor = (status: string) => {
    if (status === 'active' || status === 'ai_handling' || status === 'resolved') return 'bg-emerald-500';
    if (status === 'waiting_for_staff' || status === 'waiting_for_guest') return 'bg-amber-500';
    return 'bg-neutral-400';
  };

  // Close menu on outside click
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    if (menuOpen) {
      document.addEventListener('mousedown', handleClick);
    }
    return () => document.removeEventListener('mousedown', handleClick);
  }, [menuOpen]);

  useEffect(() => {
    if (renaming && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [renaming]);

  const handleRenameSubmit = () => {
    if (newTitle.trim() && newTitle !== (conversation.title || conversation.guest_name)) {
      onRename(conversation.id, newTitle.trim());
    }
    setRenaming(false);
  };

  return (
    <div
      className={`group relative w-full text-left px-4 py-3 border-b border-neutral-100 dark:border-neutral-900/60 transition-colors cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-900/40 ${
        isSelected
          ? 'bg-indigo-50/50 dark:bg-indigo-950/20 border-l-2 border-l-indigo-500'
          : ''
      }`}
      onClick={onSelect}
    >
      <div className="flex items-start gap-3">
        {/* Avatar */}
        <div className="relative flex-shrink-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-neutral-200 dark:bg-neutral-800 text-[10px] font-bold text-neutral-600 dark:text-neutral-300">
            {initials}
          </div>
          <div className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white dark:border-neutral-950 ${statusColor(conversation.status)}`} />
        </div>

        <div className="flex-1 min-w-0">
          {/* Title row */}
          <div className="flex items-center justify-between gap-2">
            {renaming ? (
              <input
                ref={inputRef}
                value={newTitle}
                onChange={e => setNewTitle(e.target.value)}
                onBlur={handleRenameSubmit}
                onKeyDown={e => {
                  if (e.key === 'Enter') handleRenameSubmit();
                  if (e.key === 'Escape') setRenaming(false);
                }}
                className="flex-1 text-xs font-bold bg-transparent border-b border-indigo-500 outline-none text-neutral-900 dark:text-white"
                onClick={e => e.stopPropagation()}
              />
            ) : (
              <span className="text-xs font-bold text-neutral-900 dark:text-white truncate">
                {conversation.title || conversation.guest_name}
              </span>
            )}
            <span className="text-[9px] text-neutral-400 shrink-0">
              {formatTime(conversation.updated_at)}
            </span>
          </div>

          {/* Last message preview */}
          <div className="flex items-center gap-1.5 mt-0.5">
            {conversation.platform === 'whatsapp'
              ? <Smartphone className="h-2.5 w-2.5 text-emerald-500 shrink-0" />
              : <Globe className="h-2.5 w-2.5 text-blue-500 shrink-0" />
            }
            <span className="text-[10px] text-neutral-400 truncate">
              {conversation.last_message?.substring(0, 50) || 'No messages'}
            </span>
          </div>

          {/* Badges */}
          <div className="flex items-center gap-1.5 mt-1">
            <span className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[8px] font-bold uppercase ${
              conversation.responder_mode === 'ai'
                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-900 dark:text-neutral-400'
            }`}>
              {conversation.responder_mode === 'ai' ? 'AI' : 'Staff'}
            </span>
            <span className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[8px] font-bold uppercase ${
              conversation.status === 'active' || conversation.status === 'ai_handling' || conversation.status === 'resolved'
                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                : conversation.status === 'waiting_for_staff' || conversation.status === 'waiting_for_guest'
                  ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                  : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-900 dark:text-neutral-400'
            }`}>
              {conversation.status === 'ai_handling' ? 'AI' : conversation.status === 'human_handling' ? 'Staff' : conversation.status === 'waiting_for_staff' ? 'Pending' : conversation.status}
            </span>
          </div>
        </div>

        {/* Context Menu Trigger */}
        <div className="relative" ref={menuRef}>
          <button
            onClick={e => {
              e.stopPropagation();
              setMenuOpen(!menuOpen);
            }}
            className="opacity-0 group-hover:opacity-100 rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-all"
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 top-6 z-50 w-44 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-xl py-1 animate-in fade-in slide-in-from-top-1">
              <button
                onClick={e => { e.stopPropagation(); setRenaming(true); setMenuOpen(false); }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors"
              >
                <Edit3 className="h-3.5 w-3.5 text-neutral-400" />
                Rename
              </button>
              <button
                onClick={e => { e.stopPropagation(); onFavorite(conversation.id, !conversation.is_favorite); setMenuOpen(false); }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors"
              >
                <Star className={`h-3.5 w-3.5 ${conversation.is_favorite ? 'text-amber-400 fill-amber-400' : 'text-neutral-400'}`} />
                {conversation.is_favorite ? 'Remove Favorite' : 'Add to Favorites'}
              </button>
              <button
                onClick={e => { e.stopPropagation(); onPin(conversation.id, !conversation.is_pinned); setMenuOpen(false); }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors"
              >
                <Pin className={`h-3.5 w-3.5 ${conversation.is_pinned ? 'text-indigo-500' : 'text-neutral-400'}`} />
                {conversation.is_pinned ? 'Unpin' : 'Pin to Top'}
              </button>
              <button
                onClick={e => { e.stopPropagation(); onArchive(conversation.id); setMenuOpen(false); }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors"
              >
                <Archive className="h-3.5 w-3.5 text-neutral-400" />
                Archive
              </button>
              <button
                onClick={e => { e.stopPropagation(); onDuplicate(conversation.id); setMenuOpen(false); }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors"
              >
                <Copy className="h-3.5 w-3.5 text-neutral-400" />
                Duplicate
              </button>
              <div className="border-t border-neutral-100 dark:border-neutral-800 my-1" />
              <button
                onClick={e => { e.stopPropagation(); onDelete(conversation.id); setMenuOpen(false); }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
