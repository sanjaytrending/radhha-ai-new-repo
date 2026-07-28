'use client';

import React, { useRef, useEffect, useState } from 'react';
import { Bot, Loader2, User, Copy, Check, RotateCcw, Trash2, Edit3 } from 'lucide-react';
import { Message } from '../../types';
import { WelcomeScreen } from './WelcomeScreen';
import { EmptyState } from './EmptyState';
import { QuickAction, Category } from '../../types';

interface ChatAreaProps {
  messages: Message[];
  messagesLoading: boolean;
  isAiTyping: boolean;
  streamingText: string;
  selectedConvId: string | null;
  showQuickActions: boolean;
  categories: Category[];
  quickActions: QuickAction[];
  selectedCategory: string;
  onSelectCategory: (id: string) => void;
  onQuickAction: (action: QuickAction) => void;
  onDeleteMessage?: (id: string) => void;
  onRetryMessage?: (messageText: string) => void;
  pipelineStep?: string | null;
  onCorrectResponse?: (guestQuery: string, incorrectResponse: string, messageId: string) => void;
}

function parseInlineMarkdown(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*.*?\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={idx} className="font-bold text-neutral-900 dark:text-white">{part.slice(2, -2)}</strong>;
    }
    return part;
  });
}

function parseMarkdown(text: string): React.ReactNode {
  const lines = text.split('\n');
  const elements: React.ReactNode[] = [];

  let inList = false;
  let listItems: string[] = [];
  let listType: 'ul' | 'ol' | null = null;

  let inTable = false;
  let tableHeaders: string[] = [];
  let tableRows: string[][] = [];

  let inCodeBlock = false;
  let codeContent: string[] = [];
  let codeLang = '';

  const flushList = (key: string) => {
    if (!inList) return;
    const items = listItems.map((item, idx) => (
      <li key={`li-${idx}`} className="ml-4 list-disc pl-1 mt-0.5">
        {parseInlineMarkdown(item)}
      </li>
    ));
    elements.push(
      listType === 'ol' ? (
        <ol key={key} className="list-decimal my-2 pl-4 space-y-1">
          {items}
        </ol>
      ) : (
        <ul key={key} className="list-disc my-2 pl-4 space-y-1">
          {items}
        </ul>
      )
    );
    inList = false;
    listItems = [];
    listType = null;
  };

  const flushTable = (key: string) => {
    if (!inTable) return;
    elements.push(
      <div key={key} className="overflow-x-auto my-3 border border-neutral-200 dark:border-neutral-800 rounded-lg">
        <table className="min-w-full divide-y divide-neutral-200 dark:divide-neutral-800 text-left text-xs">
          {tableHeaders.length > 0 && (
            <thead className="bg-neutral-50 dark:bg-neutral-900/60 font-bold uppercase tracking-wider">
              <tr>
                {tableHeaders.map((h, idx) => (
                  <th key={`th-${idx}`} className="px-4 py-2 border-b border-neutral-200 dark:border-neutral-800">
                    {parseInlineMarkdown(h)}
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900 bg-neutral-50/10">
            {tableRows.map((row, rowIdx) => (
              <tr key={`tr-${rowIdx}`} className="hover:bg-neutral-50/30 dark:hover:bg-neutral-900/30">
                {row.map((cell, cellIdx) => (
                  <td key={`td-${cellIdx}`} className="px-4 py-2 border-b border-neutral-100 dark:border-neutral-900">
                    {parseInlineMarkdown(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
    inTable = false;
    tableHeaders = [];
    tableRows = [];
  };

  const flushCode = (key: string) => {
    if (!inCodeBlock) return;
    elements.push(
      <pre key={key} className="bg-neutral-900 dark:bg-neutral-950/80 border border-neutral-200 dark:border-neutral-800/80 p-3 rounded-lg font-mono text-[11px] overflow-x-auto my-2 text-indigo-600 dark:text-indigo-200">
        <code>{codeContent.join('\n')}</code>
      </pre>
    );
    inCodeBlock = false;
    codeContent = [];
    codeLang = '';
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const key = `line-${i}`;

    if (line.trim().startsWith('```')) {
      if (inCodeBlock) {
        flushCode(key);
      } else {
        flushList(key);
        flushTable(key);
        inCodeBlock = true;
        codeLang = line.replace('```', '').trim();
      }
      continue;
    }

    if (inCodeBlock) {
      codeContent.push(line);
      continue;
    }

    if (line.trim().startsWith('|') && line.trim().endsWith('|')) {
      flushList(key);
      inTable = true;
      const cells = line.split('|').map(c => c.trim()).filter((_, idx, arr) => idx > 0 && idx < arr.length - 1);

      const isSeparator = cells.every(c => c.replace(/-+/g, '').trim() === '');
      if (isSeparator) {
        continue;
      }

      if (tableHeaders.length === 0 && tableRows.length === 0) {
        tableHeaders = cells;
      } else {
        tableRows.push(cells);
      }
      continue;
    } else if (inTable) {
      flushTable(key);
    }

    const ulMatch = line.match(/^(\*|-)\s+(.*)$/);
    const olMatch = line.match(/^(\d+)\.\s+(.*)$/);

    if (ulMatch) {
      inList = true;
      listType = 'ul';
      listItems.push(ulMatch[2]);
      continue;
    } else if (olMatch) {
      inList = true;
      listType = 'ol';
      listItems.push(olMatch[2]);
      continue;
    } else if (inList) {
      flushList(key);
    }

    if (line.startsWith('### ')) {
      elements.push(<h3 key={key} className="text-sm font-bold mt-3 mb-1 text-neutral-900 dark:text-white">{parseInlineMarkdown(line.substring(4))}</h3>);
      continue;
    }
    if (line.startsWith('## ')) {
      elements.push(<h2 key={key} className="text-base font-extrabold mt-4 mb-1.5 border-b border-neutral-200 dark:border-neutral-800 pb-1 text-neutral-900 dark:text-white">{parseInlineMarkdown(line.substring(3))}</h2>);
      continue;
    }
    if (line.startsWith('# ')) {
      elements.push(<h1 key={key} className="text-lg font-black mt-5 mb-2 text-neutral-900 dark:text-white">{parseInlineMarkdown(line.substring(2))}</h1>);
      continue;
    }

    if (line.trim() === '') {
      continue;
    }

    elements.push(
      <p key={key} className="my-1.5 leading-relaxed">
        {parseInlineMarkdown(line)}
      </p>
    );
  }

  const endKey = 'line-end';
  flushList(endKey);
  flushTable(endKey);
  flushCode(endKey);

  return <div className="space-y-1">{elements}</div>;
}

export function ChatArea({
  messages,
  messagesLoading,
  isAiTyping,
  streamingText,
  selectedConvId,
  showQuickActions,
  categories,
  quickActions,
  selectedCategory,
  onSelectCategory,
  onQuickAction,
  onDeleteMessage,
  onRetryMessage,
  pipelineStep,
  onCorrectResponse,
}: ChatAreaProps) {
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText]);

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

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

  const renderMessage = (msg: Message, index: number) => {
    const isAI = msg.sender_type === 'ai';
    const isError = msg.id.startsWith('error-');

    return (
      <div key={msg.id} className={`flex gap-3 ${!isAI ? 'flex-row-reverse' : ''} ${isError ? 'opacity-80' : ''}`}>
        <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${isAI
            ? 'bg-neutral-100 dark:bg-neutral-900 text-neutral-600 dark:text-neutral-350 border border-neutral-200 dark:border-neutral-800'
            : 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300'
          }`}>
          {isAI ? <Bot className="h-4 w-4" /> : <User className="h-4 w-4" />}
        </div>
        <div className={`max-w-[80%] ${!isAI ? 'items-end flex flex-col' : ''}`}>
          <div className={`text-[10px] font-semibold mb-1 ${!isAI ? 'text-right text-neutral-400' : 'text-neutral-500'}`}>
            {msg.sender_name} · {isAI ? 'AI' : 'Staff'}
          </div>
          <div className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${!isAI
              ? 'bg-indigo-600 text-white rounded-tr-sm'
              : 'bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-neutral-800 dark:text-neutral-200 rounded-tl-sm'
            }`}>
            {isError ? (
              <span className="text-red-300">{msg.message}</span>
            ) : isAI ? (
              parseMarkdown(msg.message)
            ) : (
              <span className="whitespace-pre-wrap">{msg.message}</span>
            )}
          </div>

          {/* Action Row */}
          <div className={`flex items-center gap-2 mt-1.5 text-[10px] text-neutral-400 ${!isAI ? 'justify-end' : ''}`}>
            <span>{formatTime(msg.timestamp)}</span>

            {isAI && !isError && (
              <>
                <button
                  onClick={() => handleCopy(msg.id, msg.message)}
                  className="hover:text-white transition-colors p-0.5 rounded hover:bg-neutral-800"
                  title="Copy response"
                >
                  {copiedId === msg.id ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                </button>
                {onCorrectResponse && (
                  <button
                    onClick={() => {
                      const userMsg = messages[index - 1];
                      const queryText = userMsg ? userMsg.message : 'General Query';
                      onCorrectResponse(queryText, msg.message, msg.id);
                    }}
                    className="hover:text-white transition-colors p-0.5 rounded hover:bg-neutral-800"
                    title="Correct response"
                  >
                    <Edit3 className="h-3 w-3" />
                  </button>
                )}
                {onRetryMessage && index > 0 && (
                  <button
                    onClick={() => {
                      const userMsg = messages[index - 1];
                      if (userMsg && userMsg.sender_type === 'staff') {
                        onRetryMessage(userMsg.message);
                      }
                    }}
                    className="hover:text-white transition-colors p-0.5 rounded hover:bg-neutral-800"
                    title="Regenerate response"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                )}
              </>
            )}

            {onDeleteMessage && (
              <button
                onClick={() => onDeleteMessage(msg.id)}
                className="hover:text-red-400 transition-colors p-0.5 rounded hover:bg-neutral-800"
                title="Delete message"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex-1 overflow-y-auto px-4 md:px-6 py-4 space-y-4">
      {!selectedConvId && showQuickActions ? (
        <WelcomeScreen
          categories={categories}
          quickActions={quickActions}
          selectedCategory={selectedCategory}
          onSelectCategory={onSelectCategory}
          onQuickAction={onQuickAction}
        />
      ) : messagesLoading ? (
        <div className="flex h-32 items-center justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-neutral-400" />
        </div>
      ) : (
        <div className="space-y-6 max-w-4xl mx-auto w-full">
          {messages.length === 0 ? (
            <EmptyState isAiTyping={isAiTyping} />
          ) : (
            messages.map((msg, idx) => renderMessage(msg, idx))
          )}

          {/* AI Typing Indicator */}
          {isAiTyping && !streamingText && (
            <div className="flex gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
                <Bot className="h-4 w-4 text-neutral-600 dark:text-neutral-350" />
              </div>
              <div className="max-w-[80%]">
                <div className="text-[10px] font-semibold text-neutral-500 mb-1">JJ Nexus</div>
                <div className="rounded-2xl rounded-tl-sm px-4 py-3 bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800">
                  <div className="flex gap-1.5 items-center">
                    <span className="text-xs text-neutral-400 font-mono mr-1">
                      {pipelineStep === 'understanding' && 'JJ Nexus is analyzing your request...'}
                      {pipelineStep === 'knowledge_search' && 'JJ Nexus is retrieving document context (RAG)...'}
                      {pipelineStep === 'generating_response' && 'JJ Nexus is generating response...'}
                      {pipelineStep === 'calling_tools' && 'JJ Nexus is executing backend tools...'}
                      {(!pipelineStep || !['understanding', 'knowledge_search', 'generating_response', 'calling_tools'].includes(pipelineStep)) && 'JJ Nexus is thinking...'}
                    </span>
                    <span className="h-1.5 w-1.5 bg-neutral-450 dark:bg-neutral-500 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                    <span className="h-1.5 w-1.5 bg-neutral-450 dark:bg-neutral-500 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                    <span className="h-1.5 w-1.5 bg-neutral-450 dark:bg-neutral-500 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Streaming Text */}
          {streamingText && (
            <div className="flex gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
                <Bot className="h-4 w-4 text-neutral-600 dark:text-neutral-350" />
              </div>
              <div className="max-w-[80%]">
                <div className="text-[10px] font-semibold text-neutral-500 mb-1">JJ Nexus</div>
                <div className="rounded-2xl rounded-tl-sm px-4 py-2.5 bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-neutral-800 dark:text-neutral-200 text-sm whitespace-pre-wrap">
                  {parseMarkdown(streamingText)}
                  <span className="inline-block w-1.5 h-4 ml-0.5 bg-indigo-500/70 animate-pulse rounded-sm" />
                </div>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      )}
    </div>
  );
}
