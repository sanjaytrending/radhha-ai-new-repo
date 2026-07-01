import React from 'react';
import { Conversation, Message } from '../types';

interface DebugPanelProps {
  stats: any;
  selectedConv: Conversation | null;
  hotelId: string;
  userName: string;
  socketConnected: boolean;
  messages: Message[];
  error: string | null;
}

export function DebugPanel({
  stats,
  selectedConv,
  hotelId,
  userName,
  socketConnected,
  messages,
  error
}: DebugPanelProps) {
  if (process.env.NODE_ENV === 'production') return null;

  const lastAiMessage = messages.filter(m => m.sender_type === 'ai').pop();
  const tokenUsage = lastAiMessage?.metadata?.prompt_tokens !== undefined 
    ? `${lastAiMessage.metadata.prompt_tokens} (in) / ${lastAiMessage.metadata.completion_tokens} (out)`
    : 'N/A';
  const cost = lastAiMessage?.metadata?.cost !== undefined ? `$${lastAiMessage.metadata.cost}` : 'N/A';
  const providerInfo = stats ? `${stats.activeProvider} (Priority: ${stats.providerPriority?.join(', ')})` : 'Loading...';

  return (
    <div className="absolute right-0 top-0 bottom-0 w-80 bg-neutral-900 text-green-400 font-mono text-xs p-4 overflow-y-auto border-l border-neutral-700 z-50 opacity-95 flex flex-col gap-4">
      <h3 className="text-white font-bold uppercase border-b border-neutral-700 pb-2">Dev Debug Panel</h3>
      
      <div className="space-y-1">
        <div><span className="text-neutral-400">Environment:</span> <span className="text-blue-400">DEVELOPMENT</span></div>
        <div><span className="text-neutral-400">Hotel ID:</span> <span className="truncate max-w-[120px] inline-block align-bottom">{hotelId}</span></div>
        <div><span className="text-neutral-400">User:</span> {userName}</div>
        <div><span className="text-neutral-400">Conv ID:</span> <span className="truncate max-w-[120px] inline-block align-bottom">{selectedConv?.id || 'None'}</span></div>
        <div><span className="text-neutral-400">Socket:</span> {socketConnected ? <span className="text-green-500">CONNECTED</span> : <span className="text-red-500">DISCONNECTED</span>}</div>
      </div>
      
      <div className="pt-2 border-t border-neutral-800 space-y-1">
        <div className="text-white font-semibold mb-1">AI Provider Status</div>
        <div><span className="text-neutral-400">Current:</span> {providerInfo}</div>
        <div><span className="text-neutral-400">Usage (Last):</span> {tokenUsage}</div>
        <div><span className="text-neutral-400">Cost (Last):</span> {cost}</div>
        <div><span className="text-neutral-400">Last Error:</span> {error ? <span className="text-red-500">{error}</span> : 'None'}</div>
      </div>
      
      <div className="pt-2 border-t border-neutral-800 space-y-1">
        <div className="text-white font-semibold mb-1">Pipeline Checkpoints</div>
        <div className="text-[10px] text-neutral-500">Check terminal for full tracing logs (Steps 1-19).</div>
      </div>
    </div>
  );
}
