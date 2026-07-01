'use client';

import { useRef, useEffect } from 'react';
import {
  Send, Loader2, Paperclip, FileUp, Mic, Zap, MessageSquare
} from 'lucide-react';

interface ComposerProps {
  inputText: string;
  onInputChange: (value: string) => void;
  onSend: () => void;
  sending: boolean;
  selectedConv: boolean;
  disabled: boolean;
}

export function Composer({
  inputText,
  onInputChange,
  onSend,
  sending,
  selectedConv,
  disabled,
}: ComposerProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Auto-resize textarea
  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    onInputChange(e.target.value);
    const target = e.currentTarget;
    target.style.height = 'auto';
    target.style.height = Math.min(target.scrollHeight, 120) + 'px';
  };

  // Keyboard shortcuts
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter to send (without Shift)
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey) {
      e.preventDefault();
      if (inputText.trim() && !sending) {
        onSend();
      }
    }
    // Ctrl+Enter also sends
    if (e.key === 'Enter' && e.ctrlKey) {
      e.preventDefault();
      if (inputText.trim() && !sending) {
        onSend();
      }
    }
  };

  // Auto-focus input when component mounts
  useEffect(() => {
    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 100);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-4 md:px-6 py-3 shrink-0">
      <div className="max-w-4xl mx-auto w-full">
        <div className="flex items-end gap-2">
          {/* Attachment */}
          <button
            className="rounded-lg p-2 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors shrink-0"
            title="Attach file"
            disabled={disabled}
          >
            <Paperclip className="h-4 w-4" />
          </button>

          {/* Input */}
          <textarea
            ref={inputRef}
            value={inputText}
            onChange={handleInput}
            onKeyDown={handleKeyDown}
            placeholder={selectedConv ? 'Ask about hotel operations...' : 'Type a message or select a quick action...'}
            rows={1}
            disabled={disabled}
            className="flex-1 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500/50 resize-none min-h-[40px] max-h-[120px] disabled:opacity-50 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400"
            style={{ height: 'auto' }}
          />

          {/* Upload Knowledge */}
          <button
            className="rounded-lg p-2 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors shrink-0"
            title="Upload to knowledge base"
            disabled={disabled}
            onClick={() => window.location.href = '/dashboard/knowledge'}
          >
            <FileUp className="h-4 w-4" />
          </button>

          {/* Mic (placeholder for future) */}
          <button
            className="rounded-lg p-2 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors shrink-0"
            title="Voice input (coming soon)"
            disabled={true}
          >
            <Mic className="h-4 w-4 opacity-30" />
          </button>

          {/* Send */}
          <button
            onClick={onSend}
            disabled={!inputText.trim() || sending || disabled}
            className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 disabled:opacity-40 transition-colors shrink-0 flex items-center gap-1.5 text-sm font-semibold"
          >
            {sending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                <Send className="h-4 w-4" />
                <span className="hidden sm:inline">Send</span>
              </>
            )}
          </button>
        </div>

        {/* Context line */}
        <div className="flex items-center justify-between mt-2">
          <div className="flex items-center gap-2 text-[9px] text-neutral-400">
            <span className="inline-flex items-center gap-1">
              <Zap className="h-2.5 w-2.5 text-amber-500" />
              AI-powered responses
            </span>
            <span className="text-neutral-300 dark:text-neutral-700">·</span>
            <span className="inline-flex items-center gap-1">
              <MessageSquare className="h-2.5 w-2.5" />
              {selectedConv ? 'Conversation active' : 'Start a new conversation'}
            </span>
          </div>
          <div className="text-[9px] text-neutral-500 font-mono hidden sm:block">
            Enter to send · Shift+Enter for new line
          </div>
        </div>
      </div>
    </div>
  );
}
