'use client';

import { MessageSquare } from 'lucide-react';

interface EmptyStateProps {
  isAiTyping: boolean;
}

export function EmptyState({ isAiTyping }: EmptyStateProps) {
  if (isAiTyping) {
    return (
      <div className="flex flex-col items-center justify-center h-32 text-neutral-400 text-sm">
        <div className="flex items-center gap-2">
          <div className="flex gap-1">
            <span className="h-2 w-2 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
            <span className="h-2 w-2 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
            <span className="h-2 w-2 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
          </div>
          <span className="text-xs text-indigo-400 font-medium">AI is thinking...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center h-32 text-neutral-400 text-sm">
      <MessageSquare className="h-6 w-6 mb-2 opacity-40" />
      No messages yet. Type a message to start the conversation.
    </div>
  );
}
