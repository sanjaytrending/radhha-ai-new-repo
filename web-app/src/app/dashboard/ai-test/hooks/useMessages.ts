'use client';

import { useState, useCallback, useRef } from 'react';
import { Message } from '../types';

interface UseMessagesReturn {
  messages: Message[];
  loading: boolean;
  sending: boolean;
  error: string | null;
  loadMessages: (conversationId: string, hotelId: string) => Promise<void>;
  sendMessage: (hotelId: string, conversationId: string, message: string, senderName: string) => Promise<Message | null>;
  addOptimisticMessage: (msg: Message) => void;
  addIncomingMessage: (msg: Message) => void;
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>;
  clearMessages: () => void;
  deleteMessage: (messageId: string) => Promise<boolean>;
  editMessage: (messageId: string, newMessage: string) => Promise<boolean>;
}

export function useMessages(): UseMessagesReturn {
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fetchRef = useRef(0);

  const loadMessages = useCallback(async (conversationId: string, hotelId: string) => {
    const thisFetch = ++fetchRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/chat/messages?conversation_id=${conversationId}&hotel_id=${hotelId}`);
      const data = await res.json();
      // Only update if this is still the latest fetch
      if (thisFetch === fetchRef.current) {
        if (data.success) {
          setMessages(data.messages || []);
        } else {
          setError(data.error || 'Failed to load messages');
        }
      }
    } catch (err: any) {
      if (thisFetch === fetchRef.current) {
        setError(err.message || 'Failed to load messages');
      }
    } finally {
      if (thisFetch === fetchRef.current) {
        setLoading(false);
      }
    }
  }, []);

  const sendMessage = useCallback(async (
    hotelId: string,
    conversationId: string,
    message: string,
    senderName: string
  ): Promise<Message | null> => {
    console.log('[AI-TRACE] [STEP 2] React state updated (sending=true)');
    setSending(true);
    setError(null);

    // Add optimistic message immediately
    const optimisticId = `optimistic-${Date.now()}`;
    const optimisticMsg: Message = {
      id: optimisticId,
      conversation_id: conversationId,
      sender_type: 'staff',
      sender_name: senderName,
      message,
      media_url: null,
      timestamp: new Date().toISOString(),
    };
    setMessages(prev => [...prev, optimisticMsg]);
    console.log('[AI-TRACE] [STEP 3] Message appended optimistically');

    try {
      console.log(`[AI-TRACE] [STEP 4] POST request sent to /api/conversations/${conversationId}/messages`);
      const res = await fetch(`/api/conversations/${conversationId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotel_id: hotelId,
          message,
          sender_type: 'staff',
          sender_name: senderName,
          is_ai_console: true,
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || 'Failed to send message');
      }

      const data = await res.json();
      // Replace optimistic message with real one
      if (data.message) {
        setMessages(prev => prev.map(m => m.id === optimisticId ? data.message : m));
      }
      return data.message || null;
    } catch (err: any) {
      // Remove optimistic message on failure
      setMessages(prev => prev.filter(m => m.id !== optimisticId));
      // Add error message
      const errorMsg: Message = {
        id: `error-${Date.now()}`,
        conversation_id: conversationId,
        sender_type: 'ai',
        sender_name: 'System',
        message: `⚠️ Error: ${err.message}`,
        media_url: null,
        timestamp: new Date().toISOString(),
      };
      setMessages(prev => [...prev, errorMsg]);
      setError(err.message);
      return null;
    } finally {
      setSending(false);
    }
  }, []);

  const deleteMessage = useCallback(async (messageId: string): Promise<boolean> => {
    // Optimistic delete
    setMessages(prev => prev.filter(m => m.id !== messageId));

    try {
      const res = await fetch(`/api/chat/messages/${messageId}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      return data.success;
    } catch (err) {
      console.error('[useMessages] Delete failed:', err);
      return false;
    }
  }, []);

  const editMessage = useCallback(async (messageId: string, newMessage: string): Promise<boolean> => {
    // Optimistic update
    setMessages(prev => prev.map(m => m.id === messageId ? { ...m, message: newMessage } : m));

    try {
      const res = await fetch(`/api/chat/messages/${messageId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: newMessage }),
      });
      const data = await res.json();
      return data.success;
    } catch (err) {
      console.error('[useMessages] Edit failed:', err);
      return false;
    }
  }, []);

  const addOptimisticMessage = useCallback((msg: Message) => {
    setMessages(prev => [...prev, msg]);
  }, []);

  const addIncomingMessage = useCallback((msg: Message) => {
    console.log('[AI-TRACE] [STEP 18] Frontend received event: new_message');
    setMessages(prev => {
      if (prev.some(m => m.id === msg.id)) return prev;
      console.log('[AI-TRACE] [STEP 19] Message rendered (state updated)');
      return [...prev, msg];
    });
  }, []);

  const clearMessages = useCallback(() => {
    setMessages([]);
    setError(null);
  }, []);

  return {
    messages,
    loading,
    sending,
    error,
    loadMessages,
    sendMessage,
    addOptimisticMessage,
    addIncomingMessage,
    setMessages,
    clearMessages,
    deleteMessage,
    editMessage,
  };
}
