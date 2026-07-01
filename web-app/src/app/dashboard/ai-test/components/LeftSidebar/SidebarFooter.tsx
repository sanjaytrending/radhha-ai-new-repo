'use client';

import { Conversation } from '../../types';

interface SidebarFooterProps {
  conversations: Conversation[];
}

export function SidebarFooter({ conversations }: SidebarFooterProps) {
  const aiCount = conversations.filter(c => c.responder_mode === 'ai').length;
  const staffCount = conversations.filter(c => c.responder_mode === 'human').length;
  const pendingCount = conversations.filter(c => c.status === 'waiting_for_staff').length;

  return (
    <div className="border-t border-neutral-200 dark:border-neutral-800 px-4 py-2.5 bg-neutral-50/50 dark:bg-neutral-900/30">
      <div className="flex items-center justify-between text-[9px] text-neutral-400 font-mono">
        <span className="flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
          {aiCount} AI
        </span>
        <span className="flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
          {staffCount} Staff
        </span>
        <span className="flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
          {pendingCount} Pending
        </span>
      </div>
    </div>
  );
}
