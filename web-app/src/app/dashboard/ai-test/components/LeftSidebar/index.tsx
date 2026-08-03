'use client';

import { useState } from 'react';
import { Conversation } from '../../types';
import { ConversationList } from './ConversationList';
import { SidebarFooter } from './SidebarFooter';
import { Plus, Search, PanelLeftClose, Bot, MessageSquare, Loader2, Filter } from 'lucide-react';

interface LeftSidebarProps {
  conversations: Conversation[];
  loading: boolean;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  selectedConvId: string | null;
  onSelectConversation: (conv: Conversation) => void;
  onNewConversation: () => void;
  onToggleSidebar: () => void;
  onFavorite: (id: string, favorite: boolean) => void;
  onArchive: (id: string) => void;
  onPin: (id: string, pinned: boolean) => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  onRename: (id: string, title: string) => void;
}

export function LeftSidebar({
  conversations,
  loading,
  searchQuery,
  onSearchChange,
  selectedConvId,
  onSelectConversation,
  onNewConversation,
  onToggleSidebar,
  onFavorite,
  onArchive,
  onPin,
  onDelete,
  onDuplicate,
  onRename,
}: LeftSidebarProps) {
  const [filter, setFilter] = useState<'active' | 'waiting' | 'resolved' | 'archived' | 'test' | 'all'>('active');

  // Filter conversations: show non-archived by default
  const filteredByStatus = conversations.filter(c => {
    // Test/Dev conversations tab
    if (filter === 'test') {
      return (c as any).is_test_dev === true;
    }
    // Omit test/dev conversations from all other filters
    if ((c as any).is_test_dev === true) {
      return false;
    }

    if (filter === 'active') {
      return !c.is_archived && ['active', 'new', 'ai_handling', 'human_handling'].includes(c.status);
    }
    if (filter === 'waiting') {
      return !c.is_archived && ['waiting_for_staff', 'waiting_for_guest'].includes(c.status);
    }
    if (filter === 'resolved') {
      return !c.is_archived && ['resolved', 'closed'].includes(c.status);
    }
    if (filter === 'archived') {
      return c.is_archived;
    }
    if (filter === 'all') {
      return !c.is_archived;
    }
    return true;
  });

  const activeConversations = conversations.filter(c => !c.is_archived && !(c as any).is_test_dev);
  
  // Filter by search
  const filtered = searchQuery
    ? filteredByStatus.filter(c => {
        const q = searchQuery.toLowerCase();
        return (
          (c.title || c.guest_name).toLowerCase().includes(q) ||
          c.guest_phone?.includes(q) ||
          c.last_message?.toLowerCase().includes(q)
        );
      })
    : filteredByStatus;

  return (
    <div className="flex flex-col h-full min-h-0 bg-white dark:bg-neutral-950 border-r border-neutral-200 dark:border-neutral-800 overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 px-4 py-3 shrink-0">
        <div className="flex items-center gap-2">
          <Bot className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
          <span className="text-sm font-bold text-neutral-900 dark:text-white">
            AI Operations
          </span>
        </div>
        <button
          onClick={onToggleSidebar}
          className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors"
          title="Close sidebar"
        >
          <PanelLeftClose className="h-4 w-4" />
        </button>
      </div>

      {/* New Conversation */}
      <div className="p-3 shrink-0">
        <button
          onClick={onNewConversation}
          className="w-full flex items-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2 text-xs font-bold transition-colors"
        >
          <Plus className="h-4 w-4" />
          New Conversation
        </button>
      </div>

      {/* Dropdown Filters and Search */}
      <div className="px-3 pb-2 space-y-2 shrink-0">
        <div className="relative flex items-center gap-2">
          <Filter className="h-3.5 w-3.5 text-neutral-400 shrink-0" />
          <select
            value={filter}
            onChange={e => setFilter(e.target.value as any)}
            className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg px-2.5 py-1.5 text-xs text-neutral-700 dark:text-neutral-300 outline-none focus:ring-1 focus:ring-indigo-500/30"
          >
            <option value="active">🟢 Active</option>
            <option value="waiting">🟡 Waiting for Guest</option>
            <option value="resolved">Resolved</option>
            <option value="archived">Archived</option>
            <option value="test">🔬 Test / Dev Conversations</option>
            <option value="all">All Conversations</option>
          </select>
        </div>

        <div className="relative">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-neutral-400" />
          <input
            type="text"
            placeholder="Search conversations..."
            value={searchQuery}
            onChange={e => onSearchChange(e.target.value)}
            className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg pl-9 pr-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500/50 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400"
          />
        </div>
      </div>

      {/* Conversation List */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {loading ? (
          <div className="flex h-32 items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-neutral-400" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 gap-2 text-neutral-400 px-4">
            <MessageSquare className="h-8 w-8 opacity-30" />
            <p className="text-xs text-center">
              {searchQuery ? 'No conversations match your search' : 'No conversations yet'}
            </p>
            {!searchQuery && (
              <p className="text-[10px] text-neutral-500 text-center">
                Start a new conversation to begin
              </p>
            )}
          </div>
        ) : (
          <ConversationList
            conversations={filtered}
            selectedConvId={selectedConvId}
            onSelect={onSelectConversation}
            onFavorite={onFavorite}
            onArchive={onArchive}
            onPin={onPin}
            onDelete={onDelete}
            onDuplicate={onDuplicate}
            onRename={onRename}
          />
        )}
      </div>

      {/* Footer Stats */}
      <SidebarFooter conversations={activeConversations} />
    </div>
  );
}
