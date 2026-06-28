'use client';

import React, { useState } from 'react';
import { useSession } from 'next-auth/react';
import { Loader2, Send, Bot, Database, Terminal, Clock, AlertCircle, CheckCircle2 } from 'lucide-react';

interface TestResult {
  conversation_id: string;
  guest_message: { text: string; saved_message_id: string };
  rag: {
    enabled: boolean;
    context_length: number;
    chunks_found: number;
    chunks: Array<{ content_preview: string; score: number; document_name: string; chunk_index: number }>;
    retrieval_time_ms: number;
  };
  ai_response: {
    text: string;
    latency_ms: number;
    token_usage: { approximate: number };
  };
  tool_calls?: Array<{
    tool_name: string;
    arguments: any;
    success: boolean;
    result?: any;
    error?: string;
    latency_ms: number;
  }>;
  hotel_config: { provider: string; model: string };
}

export default function AITestPage() {
  const { data: session } = useSession();
  const hotelId = (session?.user as any)?.hotel_id;

  const [guestMessage, setGuestMessage] = useState('');
  const [guestName, setGuestName] = useState('Test Guest');
  const [includeRag, setIncludeRag] = useState(true);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);
  const [error, setError] = useState('');
  const [conversationId, setConversationId] = useState('');

  const handleTest = async () => {
    if (!guestMessage.trim()) return;
    setLoading(true);
    setError('');
    setResult(null);

    try {
      const res = await fetch('/api/ai/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotel_id: hotelId,
          guest_message: guestMessage,
          guest_name: guestName,
          conversation_id: conversationId || undefined,
          include_rag: includeRag,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Test failed');

      setResult(data.data);
      if (data.data.conversation_id && !conversationId) {
        setConversationId(data.data.conversation_id);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">AI Agent Test Console</h1>
          <p className="text-xs text-neutral-500 mt-1">Internal debugging interface for Radha AI agent</p>
        </div>
        <div className="flex items-center gap-2 text-xs text-neutral-400 bg-neutral-100 dark:bg-neutral-900 px-3 py-1.5 rounded-lg">
          <Bot className="h-3.5 w-3.5" />
          {result?.hotel_config.provider}/{result?.hotel_config.model || 'Not tested yet'}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Input Panel */}
        <div className="space-y-4">
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-2">
              <Send className="h-3.5 w-3.5" />
              Test Input
            </h2>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-neutral-500 mb-1">Guest Name</label>
                <input
                  type="text"
                  value={guestName}
                  onChange={e => setGuestName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg bg-white dark:bg-neutral-900 focus:border-neutral-400 dark:focus:border-neutral-600 outline-none"
                  placeholder="Test Guest"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-500 mb-1">Guest Message</label>
                <textarea
                  value={guestMessage}
                  onChange={e => setGuestMessage(e.target.value)}
                  rows={4}
                  className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg bg-white dark:bg-neutral-900 focus:border-neutral-400 dark:focus:border-neutral-600 outline-none resize-none"
                  placeholder="Type a message a guest would send..."
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-500 mb-1">Conversation ID (optional, for continuing a chat)</label>
                <input
                  type="text"
                  value={conversationId}
                  onChange={e => setConversationId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg bg-white dark:bg-neutral-900 focus:border-neutral-400 dark:focus:border-neutral-600 outline-none font-mono text-xs"
                  placeholder="Leave empty to create a new conversation"
                />
              </div>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeRag}
                  onChange={e => setIncludeRag(e.target.checked)}
                  className="rounded border-neutral-300"
                />
                <span className="text-xs text-neutral-500">Include RAG context retrieval</span>
              </label>

              <button
                onClick={handleTest}
                disabled={loading || !guestMessage.trim()}
                className="w-full px-4 py-2.5 text-sm font-semibold bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 rounded-lg hover:opacity-90 disabled:opacity-40 transition-opacity flex items-center justify-center gap-2"
              >
                {loading ? (
                  <><Loader2 className="h-4 w-4 animate-spin" /> Processing...</>
                ) : (
                  <><Bot className="h-4 w-4" /> Send to Radha AI</>
                )}
              </button>
            </div>
          </div>

          {/* Quick Test Prompts */}
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs">
            <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-3">Quick Test Prompts</h3>
            <div className="flex flex-wrap gap-2">
              {[
                'I want to book a deluxe room for tomorrow',
                'What amenities do you offer?',
                'Show me room photos',
                'Cancel my booking',
                'I need to speak to a human',
              ].map((prompt) => (
                <button
                  key={prompt}
                  onClick={() => setGuestMessage(prompt)}
                  className="text-xs px-3 py-1.5 rounded-full border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors text-neutral-600 dark:text-neutral-400"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Results Panel */}
        <div className="space-y-4">
          {/* AI Response */}
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs">
            <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-2 mb-3">
              <Terminal className="h-3.5 w-3.5" />
              AI Response
              {result && (
                <span className="ml-auto font-mono text-[10px] text-neutral-500">
                  <Clock className="h-3 w-3 inline mr-1" />
                  {result.ai_response.latency_ms}ms
                </span>
              )}
            </h2>

            {loading && (
              <div className="flex items-center justify-center py-8 text-neutral-400">
                <Loader2 className="h-5 w-5 animate-spin" />
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2 p-3 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/30 rounded-lg text-sm text-red-600 dark:text-red-400">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {result && !loading && (
              <div className="space-y-4">
                <div className="p-3 bg-neutral-50 dark:bg-neutral-900/50 rounded-lg text-sm leading-relaxed whitespace-pre-wrap">
                  {result.ai_response.text || <span className="text-neutral-400 italic">(No text response - tool call only)</span>}
                </div>

                <div className="flex items-center gap-4 text-[10px] font-mono text-neutral-500">
                  <span>Tokens: ~{result.ai_response.token_usage.approximate}</span>
                  <span>|</span>
                  <span>Model: {result.hotel_config.model}</span>
                  <span>|</span>
                  <span>Provider: {result.hotel_config.provider}</span>
                </div>
              </div>
            )}

            {!result && !loading && !error && (
              <div className="py-8 text-center text-xs text-neutral-400">
                Send a test message to see the AI response here
              </div>
            )}
          </div>

          {/* Tool Calls */}
          {result?.tool_calls && result.tool_calls.length > 0 && (
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs">
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-2 mb-3">
                <Database className="h-3.5 w-3.5" />
                Tool Calls ({result.tool_calls.length})
              </h2>
              <div className="space-y-3">
                {result.tool_calls.map((tc, i) => (
                  <div key={i} className="p-3 bg-neutral-50 dark:bg-neutral-900/50 rounded-lg border border-neutral-100 dark:border-neutral-800">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold font-mono">{tc.tool_name}</span>
                      <div className="flex items-center gap-2">
                        <span className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${tc.success ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400' : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'}`}>
                          {tc.success ? 'SUCCESS' : 'FAILED'}
                        </span>
                        <span className="text-[10px] text-neutral-400 font-mono">{tc.latency_ms}ms</span>
                      </div>
                    </div>
                    <pre className="text-[10px] text-neutral-500 font-mono whitespace-pre-wrap overflow-x-auto">
                      {JSON.stringify(tc.arguments, null, 2)}
                    </pre>
                    {tc.result && (
                      <div className="mt-2 pt-2 border-t border-neutral-200 dark:border-neutral-700">
                        <span className="text-[10px] font-medium text-neutral-500">Result:</span>
                        <pre className="text-[10px] text-neutral-600 dark:text-neutral-400 font-mono whitespace-pre-wrap mt-1">
                          {JSON.stringify(tc.result, null, 2).substring(0, 500)}
                        </pre>
                      </div>
                    )}
                    {tc.error && (
                      <div className="mt-2 text-[10px] text-red-500 font-mono">{tc.error}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* RAG Context */}
          {result && (result.rag?.chunks_found ?? 0) > 0 && (
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs">
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-2 mb-3">
                <Database className="h-3.5 w-3.5" />
                Retrieved Knowledge ({result.rag!.chunks_found} chunks, {result.rag!.retrieval_time_ms}ms)
              </h2>
              <div className="space-y-2">
                {result.rag!.chunks.map((chunk, i) => (
                  <div key={i} className="p-2.5 bg-neutral-50 dark:bg-neutral-900/50 rounded-lg text-xs">
                    <div className="flex items-center gap-2 mb-1">
                      <span className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${chunk.score >= 0.8 ? 'bg-emerald-100 text-emerald-700' : chunk.score >= 0.7 ? 'bg-amber-100 text-amber-700' : 'bg-neutral-100 text-neutral-600'}`}>
                        {(chunk.score * 100).toFixed(0)}%
                      </span>
                      <span className="text-[10px] text-neutral-400 font-mono">{chunk.document_name}</span>
                    </div>
                    <p className="text-[10px] text-neutral-500 leading-relaxed">{chunk.content_preview}...</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Conversation ID */}
          {result && (
            <div className="text-[10px] text-neutral-400 font-mono text-center">
              Conversation ID: {result.conversation_id}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
