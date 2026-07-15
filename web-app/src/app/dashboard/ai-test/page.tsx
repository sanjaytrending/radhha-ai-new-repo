'use client';

import React, { useState, useCallback, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { PanelLeft, ChevronLeft, X, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import {
  Bot, Building2, DollarSign, User, Zap,
  BarChart3, BookOpen, Wrench, BedDouble,
  Calendar, Star, MessageSquare, TrendingUp,
  Activity, ArrowUpRight, Sparkles
} from 'lucide-react';

import { Conversation, QuickAction, Category } from './types';
import { useConversations } from './hooks/useConversations';
import { useMessages } from './hooks/useMessages';
import { useSocket } from './hooks/useSocket';
import { useAIStats } from './hooks/useAIStats';
import { useHotelSettings } from './hooks/useHotelSettings';
import { LeftSidebar } from './components/LeftSidebar';
import { TopNav } from './components/TopNav';
import { ChatArea } from './components/ChatArea';
import { Composer } from './components/Composer';

// ── Quick Actions ──────────────────────────────────────────────────────────

const QUICK_ACTIONS: QuickAction[] = [
  { id: 'occupancy', label: "Today's Occupancy", icon: <Building2 className="h-3.5 w-3.5" />, prompt: "What is today's occupancy rate?", category: 'operations' },
  { id: 'revenue', label: "Today's Revenue", icon: <DollarSign className="h-3.5 w-3.5" />, prompt: "What is today's total revenue?", category: 'operations' },
  { id: 'checkins', label: 'Expected Check-ins', icon: <User className="h-3.5 w-3.5" />, prompt: "Who is checking in today?", category: 'operations' },
  { id: 'checkouts', label: 'Expected Check-outs', icon: <ArrowUpRight className="h-3.5 w-3.5" />, prompt: "Who is checking out today?", category: 'operations' },
  { id: 'vip', label: 'VIP Guests', icon: <Star className="h-3.5 w-3.5" />, prompt: "Do we have any VIP guests today?", category: 'operations' },
  { id: 'rooms_available', label: 'Available Rooms', icon: <BedDouble className="h-3.5 w-3.5" />, prompt: "Which rooms are available right now?", category: 'rooms' },
  { id: 'deluxe', label: 'Deluxe Room Info', icon: <Sparkles className="h-3.5 w-3.5" />, prompt: "Tell me about the Deluxe Room", category: 'rooms' },
  { id: 'housekeeping', label: 'Housekeeping Status', icon: <Wrench className="h-3.5 w-3.5" />, prompt: "What's the housekeeping status?", category: 'operations' },
  { id: 'pending_payments', label: 'Pending Payments', icon: <DollarSign className="h-3.5 w-3.5" />, prompt: "Show me pending payments", category: 'finance' },
  { id: 'bookings_today', label: "Today's Bookings", icon: <Calendar className="h-3.5 w-3.5" />, prompt: "Show me today's bookings", category: 'bookings' },
  { id: 'knowledge_search', label: 'Search Knowledge', icon: <BookOpen className="h-3.5 w-3.5" />, prompt: "Search the knowledge base for cancellation policy", category: 'knowledge' },
  { id: 'daily_report', label: 'Generate Daily Report', icon: <BarChart3 className="h-3.5 w-3.5" />, prompt: "Generate a daily operations summary report", category: 'reports' },
  { id: 'revenue_insights', label: 'Revenue Insights', icon: <TrendingUp className="h-3.5 w-3.5" />, prompt: "Give me revenue insights for this week", category: 'finance' },
];

const CATEGORIES: Category[] = [
  { id: 'all', label: 'All', icon: <Zap className="h-3.5 w-3.5" />, description: 'All quick actions' },
  { id: 'operations', label: 'Operations', icon: <Activity className="h-3.5 w-3.5" />, description: 'Daily hotel operations' },
  { id: 'rooms', label: 'Rooms', icon: <BedDouble className="h-3.5 w-3.5" />, description: 'Room management' },
  { id: 'bookings', label: 'Bookings', icon: <Calendar className="h-3.5 w-3.5" />, description: 'Booking queries' },
  { id: 'finance', label: 'Finance', icon: <DollarSign className="h-3.5 w-3.5" />, description: 'Revenue & payments' },
  { id: 'knowledge', label: 'Knowledge', icon: <BookOpen className="h-3.5 w-3.5" />, description: 'Knowledge base' },
  { id: 'reports', label: 'Reports', icon: <BarChart3 className="h-3.5 w-3.5" />, description: 'Generate reports' },
];

// ── Page Component ────────────────────────────────────────────────────────

export default function AIConsolePage() {
  const { data: session } = useSession();
  const router = useRouter();
  const hotelId = (session?.user as any)?.hotel_id;
  const userName = session?.user?.name || session?.user?.email || 'Staff';
  const userRole = (session?.user as any)?.role || null;

  // State
  const [selectedConv, setSelectedConv] = useState<Conversation | null>(null);
  const [inputText, setInputText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [showQuickActions, setShowQuickActions] = useState(true);
  const [mobileView, setMobileView] = useState<'list' | 'chat'>('list');

  // Correction Modal State
  const [correctionModalOpen, setCorrectionModalOpen] = useState(false);
  const [guestQuery, setGuestQuery] = useState('');
  const [incorrectResponse, setIncorrectResponse] = useState('');
  const [correctedResponse, setCorrectedResponse] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');
  const [correctionCategory, setCorrectionCategory] = useState('General');
  const [correctionMsgId, setCorrectionMsgId] = useState('');
  const [submittingCorrection, setSubmittingCorrection] = useState(false);
  const [correctionError, setCorrectionError] = useState<string | null>(null);
  const [correctionSuccess, setCorrectionSuccess] = useState(false);

  // Hooks
  const {
    conversations,
    loading: convsLoading,
    fetchConversations,
    createConversation,
    updateConversation,
    deleteConversation,
    duplicateConversation,
  } = useConversations(hotelId);

  const {
    messages,
    loading: messagesLoading,
    sending,
    loadMessages,
    sendMessage,
    addIncomingMessage,
    clearMessages,
    setMessages,
    deleteMessage,
    editMessage,
  } = useMessages();

  const {
    socketConnected,
    isAiTyping,
    pipelineStep,
    initSocket,
    handleNewMessage,
    handleTyping,
    streamingText,
  } = useSocket();

  const {
    stats: aiStats,
    loading: statsLoading,
    refresh: refreshStats,
  } = useAIStats(hotelId);

  const {
    settings: hotelSettings,
    loading: hotelSettingsLoading,
    refresh: refreshSettings,
  } = useHotelSettings(hotelId);

  // ── Init Socket ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (!hotelId) return;
    initSocket(hotelId);
  }, [hotelId, initSocket]);

  // ── Socket Handlers ─────────────────────────────────────────────────────
  useEffect(() => {
    if (!selectedConv?.id) return;
    handleNewMessage(selectedConv.id, (msg) => {
      addIncomingMessage(msg);
    });
    handleTyping(selectedConv.id, (typing) => {
      if (!typing) {
        // When AI stops typing, refresh messages to get the response
        setTimeout(() => {
          loadMessages(selectedConv.id, hotelId!);
        }, 500);
      }
    });
  }, [selectedConv?.id, hotelId, handleNewMessage, handleTyping, addIncomingMessage, loadMessages]);

  // ── Load Messages when conversation selected ──────────────────────────
  useEffect(() => {
    if (selectedConv && hotelId) {
      loadMessages(selectedConv.id, hotelId);
    }
  }, [selectedConv?.id, hotelId, loadMessages]);

  // ── Send Message ────────────────────────────────────────────────────────
  const handleSend = useCallback(async (text?: string) => {
    const messageText = text || inputText.trim();
    if (!messageText || sending || !hotelId) return;

    console.log('[AI-TRACE] [STEP 1] User clicks Send');
    setInputText('');
    setShowQuickActions(false);

    try {
      if (!selectedConv) {
        // Create new conversation
        const convId = await createConversation(userName);
        if (convId) {
          // Send the actual message
          await sendMessage(hotelId, convId, messageText, userName);
          // Construct minimal Conversation object directly (avoids stale closure)
          setSelectedConv({
            id: convId,
            guest_name: userName,
            guest_phone: null,
            platform: 'webchat',
            responder_mode: 'ai',
            status: 'active',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          });
          await loadMessages(convId, hotelId);
          fetchConversations(); // background refresh
        }
      } else {
        await sendMessage(hotelId, selectedConv.id, messageText, userName);
        setMobileView('chat');
      }
    } catch (err) {
      console.error('[Send] Failed:', err);
    }
  }, [inputText, sending, hotelId, selectedConv, userName, createConversation, sendMessage, loadMessages]);

  const handleDeleteMessage = useCallback(async (msgId: string) => {
    await deleteMessage(msgId);
  }, [deleteMessage]);

  const handleRetryMessage = useCallback(async (userMsgText: string) => {
    if (!selectedConv || !hotelId) return;
    if (messages.length > 0) {
      const lastMsg = messages[messages.length - 1];
      if (lastMsg.sender_type === 'ai') {
        await deleteMessage(lastMsg.id);
      }
    }
    await sendMessage(hotelId, selectedConv.id, userMsgText, userName);
  }, [selectedConv, hotelId, messages, deleteMessage, sendMessage, userName]);

  const handleCorrectResponseTrigger = useCallback((query: string, incorrect: string, msgId: string) => {
    setGuestQuery(query);
    setIncorrectResponse(incorrect);
    setCorrectedResponse(incorrect); // default to current response text for quick edit
    setCorrectionReason('');
    setCorrectionCategory('General');
    setCorrectionMsgId(msgId);
    setCorrectionError(null);
    setCorrectionSuccess(false);
    setCorrectionModalOpen(true);
  }, []);

  const convId = selectedConv?.id;
  const handleSaveCorrection = useCallback(async () => {
    if (!correctedResponse.trim()) {
      setCorrectionError('Corrected response cannot be empty.');
      return;
    }
    setSubmittingCorrection(true);
    setCorrectionError(null);
    try {
      const res = await fetch('/api/knowledge/corrections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversation_id: convId,
          message_id: correctionMsgId,
          guest_query: guestQuery,
          incorrect_response: incorrectResponse,
          corrected_response: correctedResponse,
          reason: correctionReason,
          category: correctionCategory
        })
      });
      const data = await res.json();
      if (data.success) {
        setCorrectionSuccess(true);
        setTimeout(() => {
          setCorrectionModalOpen(false);
        }, 1500);
      } else {
        setCorrectionError(data.error || 'Failed to submit correction.');
      }
    } catch (err: any) {
      setCorrectionError(err.message || 'Failed to submit correction.');
    } finally {
      setSubmittingCorrection(false);
    }
  }, [convId, correctionMsgId, guestQuery, incorrectResponse, correctedResponse, correctionReason, correctionCategory]);

  // ── Quick Action ────────────────────────────────────────────────────────
  const handleQuickAction = useCallback((action: QuickAction) => {
    setShowQuickActions(false);
    handleSend(action.prompt);
  }, [handleSend]);

  // ── New Conversation ────────────────────────────────────────────────────
  const handleNewConversation = useCallback(() => {
    setSelectedConv(null);
    clearMessages();
    setShowQuickActions(true);
    setMobileView('chat');
  }, [clearMessages]);

  // ── Select Conversation ────────────────────────────────────────────────
  const handleSelectConversation = useCallback((conv: Conversation) => {
    setSelectedConv(conv);
    setShowQuickActions(false);
    setMobileView('chat');
  }, []);

  // ── Sidebar Actions ────────────────────────────────────────────────────
  const handleFavorite = useCallback((id: string, favorite: boolean) => {
    updateConversation(id, { is_favorite: favorite });
  }, [updateConversation]);

  const handlePin = useCallback((id: string, pinned: boolean) => {
    updateConversation(id, { is_pinned: pinned });
  }, [updateConversation]);

  const handleArchive = useCallback((id: string) => {
    if (selectedConv?.id === id) {
      setSelectedConv(null);
      clearMessages();
      setShowQuickActions(true);
    }
    deleteConversation(id);
  }, [selectedConv, deleteConversation, clearMessages]);

  const handleDelete = useCallback((id: string) => {
    if (selectedConv?.id === id) {
      setSelectedConv(null);
      clearMessages();
      setShowQuickActions(true);
    }
    deleteConversation(id);
  }, [selectedConv, deleteConversation, clearMessages]);

  const handleDuplicate = useCallback(async (id: string) => {
    const newId = await duplicateConversation(id);
    if (newId) {
      await fetchConversations();
    }
  }, [duplicateConversation, fetchConversations]);

  const handleRename = useCallback((id: string, title: string) => {
    updateConversation(id, { title });
  }, [updateConversation]);

  // ── Refresh ────────────────────────────────────────────────────────────
  const handleRefresh = useCallback(() => {
    fetchConversations();
    refreshStats();
    refreshSettings();
  }, [fetchConversations, refreshStats, refreshSettings]);

  // ── Filter Quick Actions ───────────────────────────────────────────────
  const filteredQuickActions = selectedCategory === 'all'
    ? QUICK_ACTIONS
    : QUICK_ACTIONS.filter(a => a.category === selectedCategory);

  // ── Render ─────────────────────────────────────────────────────────────
  return (
    <div className="flex h-full -m-8 overflow-hidden bg-neutral-50/50 dark:bg-neutral-950">
      {/* ── Left Sidebar ─────────────────────────────────────────────── */}
      <div className={`${mobileView === 'chat' ? 'hidden md:flex' : 'flex'} ${sidebarOpen ? 'w-72' : 'w-0 md:w-0 overflow-hidden'} flex-shrink-0 transition-all duration-200`}>
        <LeftSidebar
          conversations={conversations}
          loading={convsLoading}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          selectedConvId={selectedConv?.id || null}
          onSelectConversation={handleSelectConversation}
          onNewConversation={handleNewConversation}
          onToggleSidebar={() => setSidebarOpen(false)}
          onFavorite={handleFavorite}
          onArchive={handleArchive}
          onPin={handlePin}
          onDelete={handleDelete}
          onDuplicate={handleDuplicate}
          onRename={handleRename}
        />
      </div>

      {/* ── Collapsed Sidebar Toggle ────────────────────────────────── */}
      {!sidebarOpen && (
        <button
          onClick={() => setSidebarOpen(true)}
          className="hidden md:flex absolute left-0 top-1/2 -translate-y-1/2 z-10 rounded-r-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-1.5 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 shadow-sm"
        >
          <PanelLeft className="h-4 w-4" />
        </button>
      )}

      {/* ── Main Area ───────────────────────────────────────────────── */}
      <div className={`flex flex-col flex-1 ${mobileView === 'list' ? 'hidden md:flex' : 'flex'}`}>
        {/* Top Navigation */}
        <TopNav
          hotelName={hotelSettings?.name || null}
          hotelAddress={hotelSettings?.address || null}
          stats={aiStats}
          statsLoading={statsLoading}
          socketConnected={socketConnected}
          userRole={userRole}
          userName={userName}
          onRefresh={handleRefresh}
          onSettingsClick={() => router.push('/dashboard/settings')}
          onKnowledgeClick={() => router.push('/dashboard/knowledge')}
        />

        {/* Chat Header (Mobile) */}
        {selectedConv && (
          <div className="md:hidden flex items-center gap-3 border-b border-neutral-200 dark:border-neutral-800 px-4 py-3 bg-white dark:bg-neutral-950">
            <button
              onClick={() => setMobileView('list')}
              className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-900"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-neutral-200 dark:bg-neutral-800 text-xs font-bold text-neutral-600 dark:text-neutral-300">
              {(selectedConv.guest_name || '?').split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)}
            </div>
            <div>
              <div className="text-sm font-bold text-neutral-900 dark:text-white truncate max-w-[180px]">
                {selectedConv.title || selectedConv.guest_name}
              </div>
              <div className="text-[10px] text-neutral-400">
                {selectedConv.platform === 'whatsapp' ? 'WhatsApp' : 'Web Chat'}
                {selectedConv.guest_phone && ` · ${selectedConv.guest_phone}`}
              </div>
            </div>
          </div>
        )}

        {/* Chat Area */}
        <ChatArea
          messages={messages}
          messagesLoading={messagesLoading}
          isAiTyping={isAiTyping}
          streamingText={streamingText}
          selectedConvId={selectedConv?.id || null}
          showQuickActions={showQuickActions}
          categories={CATEGORIES}
          quickActions={filteredQuickActions}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          onQuickAction={handleQuickAction}
          onDeleteMessage={handleDeleteMessage}
          onRetryMessage={handleRetryMessage}
          pipelineStep={pipelineStep}
          onCorrectResponse={handleCorrectResponseTrigger}
        />

        {/* Composer */}
        <Composer
          inputText={inputText}
          onInputChange={setInputText}
          onSend={() => handleSend()}
          sending={sending}
          selectedConv={!!selectedConv}
          disabled={!hotelId}
        />
      </div>

      {/* Correction Modal */}
      {correctionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-6 shadow-xl text-neutral-900 dark:text-neutral-100 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-3 mb-4">
              <h3 className="text-base font-bold">Correct AI Response</h3>
              <button
                onClick={() => setCorrectionModalOpen(false)}
                className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {correctionSuccess ? (
              <div className="flex flex-col items-center justify-center py-6 text-emerald-500 gap-2">
                <CheckCircle2 className="h-10 w-10" />
                <span className="text-sm font-bold">Correction submitted successfully!</span>
                <span className="text-xs text-neutral-400">Waiting for manager approval...</span>
              </div>
            ) : (
              <div className="space-y-4">
                {correctionError && (
                  <div className="flex gap-2 rounded-lg bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/40 p-3 text-xs text-red-600 dark:text-red-400">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>{correctionError}</span>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-neutral-400 uppercase mb-1">Guest Query</label>
                  <div className="rounded-lg bg-neutral-50 dark:bg-neutral-900 p-3 text-xs text-neutral-600 dark:text-neutral-350 border border-neutral-200 dark:border-neutral-800">
                    {guestQuery}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-neutral-400 uppercase mb-1">Incorrect AI Response</label>
                  <div className="rounded-lg bg-neutral-50 dark:bg-neutral-900 p-3 text-xs text-neutral-600 dark:text-neutral-350 border border-neutral-200 dark:border-neutral-800 line-through">
                    {incorrectResponse}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-neutral-400 uppercase mb-1">Corrected Response</label>
                  <textarea
                    rows={4}
                    value={correctedResponse}
                    onChange={(e) => setCorrectedResponse(e.target.value)}
                    className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-3 text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    placeholder="Type the correct response..."
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-neutral-400 uppercase mb-1">Category</label>
                    <select
                      value={correctionCategory}
                      onChange={(e) => setCorrectionCategory(e.target.value)}
                      className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    >
                      <option value="General">General</option>
                      <option value="Bookings">Bookings</option>
                      <option value="Room Info">Room Info</option>
                      <option value="Policies">Policies</option>
                      <option value="Dining">Dining</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-neutral-400 uppercase mb-1">Reason (Optional)</label>
                    <input
                      type="text"
                      value={correctionReason}
                      onChange={(e) => setCorrectionReason(e.target.value)}
                      className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
                      placeholder="e.g. wrong room price"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
                  <button
                    onClick={() => setCorrectionModalOpen(false)}
                    className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-4 py-2 text-xs font-bold hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleSaveCorrection}
                    disabled={submittingCorrection}
                    className="flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold transition-colors disabled:opacity-50"
                  >
                    {submittingCorrection && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Save Correction
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
