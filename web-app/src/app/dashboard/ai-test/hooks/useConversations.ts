'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { Conversation } from '../types';

interface UseConversationsReturn {
  conversations: Conversation[];
  loading: boolean;
  error: string | null;
  fetchConversations: () => Promise<void>;
  createConversation: (guestName: string) => Promise<string | null>;
  updateConversation: (id: string, updates: Partial<Conversation>) => Promise<boolean>;
  deleteConversation: (id: string) => Promise<boolean>;
  duplicateConversation: (id: string) => Promise<string | null>;
}

export function useConversations(hotelId: string | undefined): UseConversationsReturn {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const fetchRef = useRef<number>(0);

  const fetchConversations = useCallback(async () => {
    if (!hotelId) return;
    const thisFetch = ++fetchRef.current;
    
    try {
      const res = await fetch(`/api/chat/conversations?hotel_id=${hotelId}`);
      const data = await res.json();
      // Only update if this is still the latest fetch
      if (thisFetch === fetchRef.current) {
        if (data.success) {
          setConversations(data.conversations || []);
          setError(null);
        } else {
          setError(data.error?.message || 'Failed to fetch conversations');
        }
      }
    } catch (err: any) {
      if (thisFetch === fetchRef.current) {
        setError(err.message || 'Failed to fetch conversations');
      }
    } finally {
      if (thisFetch === fetchRef.current) {
        setLoading(false);
      }
    }
  }, [hotelId]);

  const createConversation = useCallback(async (guestName: string): Promise<string | null> => {
    if (!hotelId) return null;
    try {
      const res = await fetch('/api/chat/message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotel_id: hotelId,
          guest_name: guestName,
          message: 'New conversation started',
          sender_type: 'staff',
          sender_name: guestName,
          is_ai_console: true,
        }),
      });
      const data = await res.json();
      if (data.conversation_id) {
        await fetchConversations();
        return data.conversation_id;
      }
      return null;
    } catch (err) {
      console.error('[useConversations] Create failed:', err);
      return null;
    }
  }, [hotelId, fetchConversations]);

  const updateConversation = useCallback(async (
    id: string,
    updates: Partial<Conversation>
  ): Promise<boolean> => {
    // Optimistic update
    setConversations(prev =>
      prev.map(c => (c.id === id ? { ...c, ...updates } : c))
    );

    try {
      const res = await fetch(`/api/chat/conversations/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      const data = await res.json();
      if (!data.success) {
        // Rollback on failure — refetch
        await fetchConversations();
        return false;
      }
      return true;
    } catch (err) {
      // Rollback on error
      await fetchConversations();
      return false;
    }
  }, [fetchConversations]);

  const deleteConversation = useCallback(async (id: string): Promise<boolean> => {
    // Optimistic removal
    setConversations(prev => prev.filter(c => c.id !== id));

    try {
      const res = await fetch(`/api/chat/conversations/${id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!data.success) {
        await fetchConversations();
        return false;
      }
      return true;
    } catch (err) {
      await fetchConversations();
      return false;
    }
  }, [fetchConversations]);

  const duplicateConversation = useCallback(async (id: string): Promise<string | null> => {
    try {
      const res = await fetch('/api/chat/conversations/duplicate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversation_id: id }),
      });
      const data = await res.json();
      if (data.success) {
        await fetchConversations();
        return data.conversation?.id || null;
      }
      return null;
    } catch (err) {
      console.error('[useConversations] Duplicate failed:', err);
      return null;
    }
  }, [fetchConversations]);

  useEffect(() => {
    if (!hotelId) {
      setLoading(false);
      return;
    }
    fetchConversations();
    const interval = setInterval(fetchConversations, 15000);
    return () => clearInterval(interval);
  }, [fetchConversations, hotelId]);

  return {
    conversations,
    loading,
    error,
    fetchConversations,
    createConversation,
    updateConversation,
    deleteConversation,
    duplicateConversation,
  };
}
