'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { io, Socket } from 'socket.io-client';
import {
  MessageSquare, Search, User, Send, Bot,
  UserCheck, AlertTriangle, RefreshCw,
  Smartphone, Globe, ArrowLeft, Loader2,
  ChevronLeft, ChevronRight, BarChart2
} from 'lucide-react';

interface Conversation {
  id: string;
  guest_id: string;
  guest_name: string;
  guest_phone: string | null;
  responder_mode: 'ai' | 'human';
  status: string;
  escalation_status: string;
  platform: 'webchat' | 'whatsapp';
  created_at: string;
  updated_at: string;
  last_message?: string;
  unread_count?: number;
  is_test_dev?: boolean;
}

interface Message {
  id: string;
  sender_type: 'guest' | 'ai' | 'staff';
  sender_name: string;
  message: string;
  timestamp: string;
  delivery_status: string;
  meta?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    cost?: number;
    intent_classified?: string;
    source?: string;
    [key: string]: any;
  };
}

const STATUS_COLORS: Record<string, string> = {
  new: 'bg-blue-500',
  active: 'bg-emerald-500',
  waiting_for_staff: 'bg-amber-500',
  human_handling: 'bg-purple-500',
  resolved: 'bg-neutral-400',
  closed: 'bg-neutral-600',
};

const STATUS_LABELS: Record<string, string> = {
  new: 'New',
  active: 'Active',
  waiting_for_staff: 'Needs Staff',
  human_handling: 'Human',
  ai_handling: 'AI',
  resolved: 'Resolved',
  closed: 'Closed',
};

// Friendly labels for live AI pipeline steps emitted over the socket (Item 4).
const PIPELINE_LABELS: Record<string, string> = {
  understanding: 'JJ Nexus is understanding your message…',
  knowledge_search: 'Searching hotel knowledge…',
  generating_response: 'Composing a reply…',
  calling_tools: 'Checking live hotel systems…',
};

export default function ChatsPage() {
  const { data: session } = useSession();
  const router = useRouter();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedConv, setSelectedConv] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [sendText, setSendText] = useState('');
  const [sending, setSending] = useState(false);
  const [takingOver, setTakingOver] = useState(false);
  const [socketConnected, setSocketConnected] = useState(false);

  // Live pipeline / typing indicators for the selected conversation (Item 4)
  const [aiTyping, setAiTyping] = useState(false);
  const [pipelineStep, setPipelineStep] = useState<string | null>(null);
  
  // Server-side search & filtering states
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('active'); // active, waiting_for_guest, waiting_for_staff, resolved, archived, test_dev
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [sortBy, setSortBy] = useState('updated_at');
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');

  const [mobileView, setMobileView] = useState<'list' | 'chat'>('list');

  const socketRef = useRef<Socket | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const hotelId = (session?.user as any)?.hotel_id;

  // Gate developer telemetry under NEXT_PUBLIC_DEV_MODE
  const isDevMode = process.env.NEXT_PUBLIC_DEV_MODE === 'true';

  // Fetch conversations with server-side pagination, search, and filtering parameters
  const fetchConversations = useCallback(async () => {
    if (!hotelId) return;
    try {
      const queryParams = new URLSearchParams({
        hotel_id: hotelId,
        status: statusFilter,
        search: search.trim(),
        page: page.toString(),
        limit: '15',
        sortBy,
        order
      });

      const res = await fetch(`/api/chat/conversations?${queryParams.toString()}`);
      const data = await res.json();
      
      if (data.success) {
        setConversations(data.conversations || []);
        if (data.pagination) {
          setTotalPages(data.pagination.totalPages || 1);
          setTotalCount(data.pagination.totalCount || 0);
        }
      }
    } catch (err) {
      console.error('[Chats] Failed to fetch conversations:', err);
    } finally {
      setLoading(false);
    }
  }, [hotelId, statusFilter, search, page, sortBy, order]);

  // Reset to first page when search query or status filter changes
  useEffect(() => {
    setPage(1);
  }, [search, statusFilter]);

  useEffect(() => {
    fetchConversations();
    const interval = setInterval(fetchConversations, 12000);
    return () => clearInterval(interval);
  }, [fetchConversations]);

  // Socket connection
  useEffect(() => {
    if (!hotelId) return;
    const socketUrl = process.env.NEXT_PUBLIC_SOCKET_SERVER_URL || 'http://localhost:4000';
    let socket: Socket | null = null;

    async function initializeSocket() {
      try {
        const tokenRes = await fetch('/api/auth/socket-token');
        if (!tokenRes.ok) throw new Error('Failed to retrieve socket token');
        const tokenData = await tokenRes.json();
        if (!tokenData.success || !tokenData.token) throw new Error('Token data is missing');

        socket = io(socketUrl, {
          transports: ['websocket'],
          auth: { token: tokenData.token }
        });
        socketRef.current = socket;

        socket.on('connect', () => setSocketConnected(true));
        socket.on('disconnect', () => setSocketConnected(false));
        socket.on('new_message', (data: any) => {
          fetchConversations();
          if (selectedConv && data.conversation_id === selectedConv.id) {
            const msg = data.message;
            // An incoming message means the current AI turn produced output.
            setAiTyping(false);
            setPipelineStep(null);
            setMessages(prev => {
              if (prev.some(m => m.id === msg.id)) return prev;
              return [...prev, msg];
            });
          }
        });

        // New conversation started — refresh the list so it appears immediately.
        socket.on('new_conversation', () => {
          fetchConversations();
        });

        // AI typing indicator for the selected conversation.
        socket.on('typing_indicator', (data: any) => {
          if (selectedConv && data.conversation_id === selectedConv.id) {
            setAiTyping(!!data.is_typing);
            if (!data.is_typing) setPipelineStep(null);
          }
        });

        // AI processing pipeline step (understanding / knowledge_search / etc.).
        socket.on('pipeline', (data: any) => {
          if (selectedConv && data.conversation_id === selectedConv.id) {
            if (data.step === 'complete' || data.step === 'error') {
              setPipelineStep(null);
              if (data.step === 'error') setAiTyping(false);
            } else {
              setPipelineStep(data.step);
            }
          }
        });

        // Conversation handed to a human — reflect the mode switch live.
        socket.on('takeover', (data: any) => {
          fetchConversations();
          if (selectedConv && data.conversation_id === selectedConv.id) {
            setAiTyping(false);
            setPipelineStep(null);
            setSelectedConv(prev =>
              prev && prev.id === data.conversation_id
                ? { ...prev, responder_mode: data.responder_mode || 'human' }
                : prev
            );
          }
        });

        // Escalation raised — refresh so the escalated badge shows.
        socket.on('escalation', () => {
          fetchConversations();
        });
      } catch (err) {
        console.error('[Chats] Socket initialization failed:', err);
      }
    }

    initializeSocket();

    return () => {
      if (socket) {
        socket.disconnect();
      }
    };
  }, [hotelId, selectedConv, fetchConversations]);

  // Load messages for selected conversation
  useEffect(() => {
    // Reset live indicators whenever the active conversation changes.
    setAiTyping(false);
    setPipelineStep(null);
    if (!selectedConv) return;
    async function loadMessages() {
      setMessagesLoading(true);
      try {
        const res = await fetch(`/api/chat/messages?conversation_id=${selectedConv!.id}&hotel_id=${hotelId}`);
        const data = await res.json();
        if (data.success) setMessages(data.messages || []);
      } catch (err) {
        console.error('[Chats] Failed to load messages:', err);
      } finally {
        setMessagesLoading(false);
      }
    }
    loadMessages();
  }, [selectedConv, hotelId]);

  // Scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, aiTyping, pipelineStep]);

  const handleSelectConversation = (conv: Conversation) => {
    setSelectedConv(conv);
    setMobileView('chat');
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sendText.trim() || !selectedConv || sending) return;
    const text = sendText.trim();
    setSendText('');
    setSending(true);
    try {
      const res = await fetch('/api/chat/message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotel_id: hotelId,
          conversation_id: selectedConv.id,
          message: text,
          sender_type: 'staff',
          sender_name: session?.user?.name || 'Staff',
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.message) {
          setMessages(prev => [...prev, data.message]);
        }
      }
    } catch (err) {
      console.error('[Chats] Failed to send message:', err);
    } finally {
      setSending(false);
    }
  };

  const handleTakeover = async (mode: 'human' | 'ai') => {
    if (!selectedConv || takingOver) return;
    setTakingOver(true);
    try {
      const res = await fetch('/api/chat/takeover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotel_id: hotelId,
          conversation_id: selectedConv.id,
          responder_mode: mode,
        }),
      });
      if (res.ok) {
        setSelectedConv(prev => prev ? { ...prev, responder_mode: mode } : null);
        await fetchConversations();
      }
    } catch (err) {
      console.error('[Chats] Takeover failed:', err);
    } finally {
      setTakingOver(false);
    }
  };

  const getInitials = (name: string) => name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);

  const formatTime = (ts: string) => {
    const d = new Date(ts);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 1) return 'just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffMins < 1440) return `${Math.floor(diffMins / 60)}h ago`;
    return d.toLocaleDateString();
  };

  return (
    <div className="flex h-full -m-8 overflow-hidden">
      {/* Conversation List Panel */}
      <div className={`flex flex-col border-r border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 ${mobileView === 'chat' ? 'hidden md:flex' : 'flex'} md:w-80 lg:w-96 w-full flex-shrink-0`}>
        {/* Header */}
        <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 px-4 py-4">
          <div>
            <h1 className="text-base font-bold tracking-tight">Live Chats</h1>
            <div className="flex items-center gap-1.5 mt-0.5">
              <div className={`h-1.5 w-1.5 rounded-full ${socketConnected ? 'bg-emerald-500' : 'bg-red-400'}`} />
              <span className="text-[11px] text-neutral-400">{socketConnected ? 'Real-time connected' : 'Connecting...'}</span>
            </div>
          </div>
          <button onClick={fetchConversations} className="rounded-lg p-2 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors">
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>

        {/* Server-Side Tabs & Filter Panel */}
        <div className="p-3 border-b border-neutral-100 dark:border-neutral-900 space-y-2">
          {/* Tabs for Server-side Filtering */}
          <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
            {[
              ['active', 'Active'],
              ['waiting_for_guest', 'Waiting Guest'],
              ['waiting_for_staff', 'Staff Assigned'],
              ['resolved', 'Resolved'],
              ['archived', 'Archived'],
              ['test_dev', 'Test/Dev']
            ].map(([val, label]) => (
              <button
                key={val}
                onClick={() => setStatusFilter(val)}
                className={`flex-shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${statusFilter === val ? 'bg-indigo-600 text-white' : 'bg-neutral-100 dark:bg-neutral-900 text-neutral-500 hover:text-neutral-950 dark:hover:text-white'}`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Search bar */}
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-neutral-400" />
            <input
              type="text"
              placeholder="Search name, phone, email..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
            />
          </div>
        </div>

        {/* Conversation List */}
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex h-32 items-center justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-neutral-400" />
            </div>
          ) : conversations.length === 0 ? (
            <div className="flex flex-col h-48 items-center justify-center gap-3 text-neutral-400">
              <MessageSquare className="h-8 w-8 opacity-40" />
              <p className="text-sm">{search ? 'No matches found' : 'No chats in this category'}</p>
            </div>
          ) : (
            conversations.map(conv => (
              <button
                key={conv.id}
                onClick={() => handleSelectConversation(conv)}
                className={`w-full text-left px-4 py-3 border-b border-neutral-100 dark:border-neutral-900/60 transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-900/40 ${selectedConv?.id === conv.id ? 'bg-indigo-50/50 dark:bg-indigo-950/20 border-l-2 border-l-indigo-500' : ''}`}
              >
                <div className="flex items-start gap-3">
                  <div className="relative flex-shrink-0">
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-neutral-200 dark:bg-neutral-800 text-xs font-bold text-neutral-600 dark:text-neutral-300">
                      {getInitials(conv.guest_name)}
                    </div>
                    <div className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white dark:border-neutral-950 ${STATUS_COLORS[conv.status] || 'bg-neutral-400'}`} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-neutral-900 dark:text-white truncate">{conv.guest_name}</span>
                      <span className="text-[10px] text-neutral-400 flex-shrink-0">{formatTime(conv.updated_at)}</span>
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      {conv.platform === 'whatsapp' ? <Smartphone className="h-3 w-3 text-emerald-500 flex-shrink-0" /> : <Globe className="h-3 w-3 text-blue-500 flex-shrink-0" />}
                      <span className="text-[11px] text-neutral-400 truncate">{conv.guest_phone || 'No phone'}</span>
                    </div>
                    <div className="flex items-center gap-2 mt-1.5">
                      <span className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${conv.responder_mode === 'ai' ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300' : 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'}`}>
                        {conv.responder_mode === 'ai' ? <Bot className="h-2.5 w-2.5" /> : <User className="h-2.5 w-2.5" />}
                        {conv.responder_mode === 'ai' ? 'AI' : 'Staff'}
                      </span>
                      {conv.escalation_status !== 'none' && (
                        <span className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300">
                          <AlertTriangle className="h-2.5 w-2.5" /> Escalated
                        </span>
                      )}
                      {conv.is_test_dev && (
                        <span className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                          Test/Dev
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate mt-1.5">{conv.last_message}</p>
                  </div>
                </div>
              </button>
            ))
          )}
        </div>

        {/* Server-Side Pagination Footer controls */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-neutral-200 dark:border-neutral-800 px-4 py-2 bg-neutral-50/50 dark:bg-neutral-900/30">
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page === 1}
              className="p-1 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800 disabled:opacity-30 text-neutral-600 dark:text-neutral-400"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-xs font-semibold text-neutral-500 font-mono">
              Page {page} of {totalPages} ({totalCount} chats)
            </span>
            <button
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              className="p-1 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800 disabled:opacity-30 text-neutral-600 dark:text-neutral-400"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Chat Panel */}
      <div className={`flex flex-col flex-1 bg-neutral-50/50 dark:bg-neutral-950 ${mobileView === 'list' ? 'hidden md:flex' : 'flex'}`}>
        {!selectedConv ? (
          <div className="flex flex-col h-full items-center justify-center gap-4 text-neutral-400">
            <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 p-10 text-center max-w-sm">
              <MessageSquare className="h-12 w-12 mx-auto mb-4 opacity-30" />
              <h3 className="text-base font-semibold text-neutral-600 dark:text-neutral-400 mb-2">Select a conversation</h3>
              <p className="text-sm text-neutral-400">Choose a conversation from the list to view messages and manage the chat.</p>
            </div>
          </div>
        ) : (
          <>
            {/* Chat Header */}
            <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 px-4 py-3 bg-white dark:bg-neutral-950">
              <div className="flex items-center gap-3">
                <button onClick={() => setMobileView('list')} className="md:hidden rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-900">
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-neutral-200 dark:bg-neutral-800 text-sm font-bold text-neutral-600 dark:text-neutral-300">
                  {getInitials(selectedConv.guest_name)}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold text-neutral-900 dark:text-white">{selectedConv.guest_name}</h2>
                    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ${selectedConv.responder_mode === 'ai' ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300' : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'}`}>
                      {selectedConv.responder_mode === 'ai' ? <Bot className="h-2.5 w-2.5" /> : <User className="h-2.5 w-2.5" />}
                      {selectedConv.responder_mode === 'ai' ? 'AI Handling' : 'Staff Handling'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-neutral-400">
                    {selectedConv.platform === 'whatsapp' ? <Smartphone className="h-3 w-3 text-emerald-500" /> : <Globe className="h-3 w-3 text-blue-500" />}
                    <span>{selectedConv.guest_phone || 'No phone'}</span>
                    <span>·</span>
                    <span>{STATUS_LABELS[selectedConv.status] || selectedConv.status}</span>
                  </div>
                </div>
              </div>

              {/* Takeover Actions */}
              <div className="flex items-center gap-2">
                {selectedConv.responder_mode === 'ai' ? (
                  <button
                    onClick={() => handleTakeover('human')}
                    disabled={takingOver}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white px-3 py-1.5 text-xs font-bold transition-colors disabled:opacity-50"
                  >
                    {takingOver ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserCheck className="h-3.5 w-3.5" />}
                    Take Over
                  </button>
                ) : (
                  <button
                    onClick={() => handleTakeover('ai')}
                    disabled={takingOver}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900 px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50"
                  >
                    {takingOver ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Bot className="h-3.5 w-3.5" />}
                    Return to AI
                  </button>
                )}
                <button
                  onClick={() => router.push(`/dashboard/guests/${selectedConv.guest_id}`)}
                  className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-3 py-1.5 text-xs font-semibold hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors"
                >
                  Guest Profile
                </button>
              </div>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
              {messagesLoading ? (
                <div className="flex h-32 items-center justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-neutral-400" />
                </div>
              ) : messages.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-32 text-neutral-400 text-sm">
                  No messages yet in this conversation.
                </div>
              ) : (
                messages.map((msg) => {
                  const isGuest = msg.sender_type === 'guest';
                  const isAI = msg.sender_type === 'ai';
                  return (
                    <div key={msg.id} className={`flex gap-2 ${isGuest ? 'flex-row' : 'flex-row-reverse'}`}>
                      <div className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-[10px] font-bold mt-1 ${isGuest ? 'bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300' : isAI ? 'bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-300' : 'bg-amber-100 dark:bg-amber-950 text-amber-600 dark:text-amber-300'}`}>
                        {isAI ? <Bot className="h-3.5 w-3.5" /> : <User className="h-3.5 w-3.5" />}
                      </div>
                      <div className="max-w-[70%]">
                        <div className={`text-[10px] font-semibold mb-1 ${isGuest ? 'text-neutral-500' : 'text-right text-neutral-400'}`}>
                          {msg.sender_name} · {isAI ? 'AI' : isGuest ? 'Guest' : 'Staff'}
                        </div>
                        <div className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${isGuest
                            ? 'bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-neutral-800 dark:text-neutral-200 rounded-tl-sm'
                            : isAI
                              ? 'bg-indigo-600 text-white rounded-tr-sm'
                              : 'bg-amber-500 text-white rounded-tr-sm'
                          }`}>
                          {msg.message}
                        </div>
                        
                        {/* Gated Developer Telemetry Metrics */}
                        {isDevMode && isAI && msg.meta && (
                          <div className="mt-1.5 p-2 rounded-lg bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-[10px] font-mono text-neutral-500 dark:text-neutral-400 space-y-0.5 max-w-sm flex-row-reverse">
                            <div className="flex items-center gap-1 font-semibold text-neutral-600 dark:text-neutral-300 mb-0.5">
                              <BarChart2 className="h-3 w-3 text-indigo-500" />
                              <span>Developer Telemetry Traces</span>
                            </div>
                            {msg.meta.source && (
                              <div><span className="text-neutral-400">Response Path:</span> {msg.meta.source}</div>
                            )}
                            {msg.meta.intent_classified && (
                              <div><span className="text-neutral-400">Classified Intent:</span> {msg.meta.intent_classified}</div>
                            )}
                            {(msg.meta.prompt_tokens !== undefined || msg.meta.completion_tokens !== undefined) && (
                              <div>
                                <span className="text-neutral-400">Tokens:</span> {msg.meta.prompt_tokens || 0} in / {msg.meta.completion_tokens || 0} out
                              </div>
                            )}
                            {msg.meta.cost !== undefined && (
                              <div><span className="text-neutral-400">Total Cost:</span> ${Number(msg.meta.cost).toFixed(5)}</div>
                            )}
                          </div>
                        )}

                        <div className={`text-[10px] text-neutral-400 mt-1 ${isGuest ? '' : 'text-right'}`}>
                          {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}

              {/* Live AI typing / pipeline indicator (Item 4) */}
              {(aiTyping || pipelineStep) && (
                <div className="flex gap-2 flex-row-reverse">
                  <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-[10px] font-bold mt-1 bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-300">
                    <Bot className="h-3.5 w-3.5" />
                  </div>
                  <div className="max-w-[70%]">
                    <div className="rounded-2xl px-4 py-2.5 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900 text-xs text-indigo-600 dark:text-indigo-300 rounded-tr-sm inline-flex items-center gap-2">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>{PIPELINE_LABELS[pipelineStep || ''] || 'JJ Nexus is typing…'}</span>
                    </div>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Message Input */}
            {selectedConv.responder_mode === 'human' && (
              <div className="border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-4 py-3">
                <form onSubmit={handleSendMessage} className="flex gap-2">
                  <input
                    type="text"
                    value={sendText}
                    onChange={e => setSendText(e.target.value)}
                    placeholder="Type a message to the guest..."
                    className="flex-1 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                  />
                  <button
                    type="submit"
                    disabled={!sendText.trim() || sending}
                    className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 disabled:opacity-40 transition-colors"
                  >
                    {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  </button>
                </form>
                <p className="text-[10px] text-neutral-400 mt-2 text-center">You are in staff mode. AI is paused for this conversation.</p>
              </div>
            )}
            {selectedConv.responder_mode === 'ai' && (
              <div className="border-t border-neutral-200 dark:border-neutral-800 bg-indigo-50/50 dark:bg-indigo-950/20 px-4 py-3 text-center">
                <p className="text-xs text-indigo-600 dark:text-indigo-400">
                  <Bot className="h-3.5 w-3.5 inline mr-1" />
                  AI is handling this conversation. Click <strong>Take Over</strong> to reply as staff.
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
