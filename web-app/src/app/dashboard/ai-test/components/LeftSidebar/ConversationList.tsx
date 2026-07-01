'use client';

import { Conversation } from '../../types';
import { ConversationItem } from './ConversationItem';

interface ConversationListProps {
  conversations: Conversation[];
  selectedConvId: string | null;
  onSelect: (conv: Conversation) => void;
  onFavorite: (id: string, favorite: boolean) => void;
  onArchive: (id: string) => void;
  onPin: (id: string, pinned: boolean) => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  onRename: (id: string, title: string) => void;
}

export function ConversationList({
  conversations,
  selectedConvId,
  onSelect,
  onFavorite,
  onArchive,
  onPin,
  onDelete,
  onDuplicate,
  onRename,
}: ConversationListProps) {
  // Group conversations: Pinned first, then by date
  const pinned = conversations.filter(c => c.is_pinned);
  const unpinned = conversations.filter(c => !c.is_pinned);

  return (
    <div className="divide-y divide-neutral-100 dark:divide-neutral-900/60">
      {pinned.length > 0 && (
        <div>
          <div className="px-4 py-1.5">
            <span className="text-[9px] font-bold uppercase tracking-wider text-neutral-400">
              Pinned
            </span>
          </div>
          {pinned.map(conv => (
            <ConversationItem
              key={conv.id}
              conversation={conv}
              isSelected={selectedConvId === conv.id}
              onSelect={() => onSelect(conv)}
              onFavorite={onFavorite}
              onArchive={onArchive}
              onPin={onPin}
              onDelete={onDelete}
              onDuplicate={onDuplicate}
              onRename={onRename}
            />
          ))}
          {unpinned.length > 0 && (
            <div className="border-t border-neutral-100 dark:border-neutral-900/60" />
          )}
        </div>
      )}
      {unpinned.length > 0 && (
        <div>
          {pinned.length > 0 && (
            <div className="px-4 py-1.5">
              <span className="text-[9px] font-bold uppercase tracking-wider text-neutral-400">
                Recent
              </span>
            </div>
          )}
          {unpinned.map(conv => (
            <ConversationItem
              key={conv.id}
              conversation={conv}
              isSelected={selectedConvId === conv.id}
              onSelect={() => onSelect(conv)}
              onFavorite={onFavorite}
              onArchive={onArchive}
              onPin={onPin}
              onDelete={onDelete}
              onDuplicate={onDuplicate}
              onRename={onRename}
            />
          ))}
        </div>
      )}
    </div>
  );
}
