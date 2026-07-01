'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import { Message } from '../types';

interface UseSocketReturn {
  socketConnected: boolean;
  isAiTyping: boolean;
  pipelineStep: string | null;
  streamingText: string;
  initSocket: (hotelId: string) => Promise<void>;
  disconnectSocket: () => void;
  handleNewMessage: (conversationId: string, handler: (msg: Message) => void) => void;
  handleTyping: (conversationId: string, handler: (isTyping: boolean) => void) => void;
  handlePipeline: (handler: (step: string) => void) => void;
}

export function useSocket(): UseSocketReturn {
  const [socketConnected, setSocketConnected] = useState(false);
  const [isAiTyping, setIsAiTyping] = useState(false);
  const [pipelineStep, setPipelineStep] = useState<string | null>(null);
  const [streamingText, setStreamingText] = useState('');

  const socketRef = useRef<Socket | null>(null);
  const newMessageHandlersRef = useRef<Map<string, (msg: Message) => void>>(new Map());
  const typingHandlersRef = useRef<Map<string, (isTyping: boolean) => void>>(new Map());
  const pipelineHandlersRef = useRef<((step: string) => void)[]>([]);

  const initSocket = useCallback(async (hotelId: string) => {
    console.log('[useSocket] initSocket called with hotelId:', hotelId);
    if (socketRef.current?.connected) {
      console.log('[useSocket] socket already connected');
      return;
    }

    const socketUrl = process.env.NEXT_PUBLIC_SOCKET_SERVER_URL || 'http://localhost:4000';
    console.log('[useSocket] socketUrl:', socketUrl);

    try {
      console.log('[useSocket] fetching socket token...');
      const tokenRes = await fetch('/api/auth/socket-token');
      console.log('[useSocket] tokenRes status:', tokenRes.status);
      if (!tokenRes.ok) throw new Error(`Socket token fetch failed: ${tokenRes.status}`);
      const tokenData = await tokenRes.json();
      console.log('[useSocket] tokenData success:', tokenData.success, 'hasToken:', !!tokenData.token);
      if (!tokenData.success || !tokenData.token) {
        console.warn('[useSocket] tokenData missing token or success is false');
        return;
      }

      console.log('[useSocket] initializing socket.io client...');
      const socket = io(socketUrl, {
        transports: ['websocket'],
        auth: { token: tokenData.token },
      });
      socketRef.current = socket;

      socket.on('connect', () => {
        console.log('[useSocket] socket connected successfully');
        setSocketConnected(true);
      });
      socket.on('disconnect', (reason) => {
        console.log('[useSocket] socket disconnected:', reason);
        setSocketConnected(false);
      });
      socket.on('connect_error', (err) => {
        console.error('[useSocket] socket connect error:', err);
      });

      socket.on('chat_stream', (data: any) => {
        console.log('[useSocket] chat_stream event received:', data);
        if (data.text !== undefined) {
          setStreamingText(data.text);
        } else if (data.chunk) {
          setStreamingText(prev => prev + data.chunk);
        }
      });

      socket.on('new_message', (data: any) => {
        console.log('[useSocket] new_message event received:', data);
        setStreamingText('');
        const handler = newMessageHandlersRef.current.get(data.conversation_id);
        if (handler && data.message) {
          handler(data.message);
        }
      });

      socket.on('typing_indicator', (data: any) => {
        console.log('[useSocket] typing_indicator event received:', data);
        if (data.is_typing) {
          setStreamingText('');
        }
        const handler = typingHandlersRef.current.get(data.conversation_id);
        if (handler) {
          handler(data.is_typing);
          if (!data.is_typing) setIsAiTyping(false);
        }
      });

      socket.on('pipeline', (data: any) => {
        console.log('[useSocket] pipeline event received:', data);
        setPipelineStep(data.step || null);
        pipelineHandlersRef.current.forEach(h => h(data.step));
      });

    } catch (err) {
      console.error('[useSocket] Init failed:', err);
    }
  }, []);

  const disconnectSocket = useCallback(() => {
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
    setSocketConnected(false);
    setIsAiTyping(false);
  }, []);

  const handleNewMessage = useCallback((conversationId: string, handler: (msg: Message) => void) => {
    newMessageHandlersRef.current.set(conversationId, handler);
  }, []);

  const handleTyping = useCallback((conversationId: string, handler: (isTyping: boolean) => void) => {
    typingHandlersRef.current.set(conversationId, handler);
  }, []);

  const handlePipeline = useCallback((handler: (step: string) => void) => {
    pipelineHandlersRef.current.push(handler);
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
    };
  }, []);

  return {
    socketConnected,
    isAiTyping,
    pipelineStep,
    streamingText,
    initSocket,
    disconnectSocket,
    handleNewMessage,
    handleTyping,
    handlePipeline,
  };
}
