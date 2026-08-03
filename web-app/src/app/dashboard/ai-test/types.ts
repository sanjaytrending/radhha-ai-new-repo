import { ReactNode } from 'react';

// ── Conversation ──────────────────────────────────────────────────────────

export interface Conversation {
  id: string;
  hotel_id?: string;
  guest_id?: string;
  guest_name: string;
  guest_phone: string | null;
  guest_email?: string | null;
  platform: 'webchat' | 'whatsapp';
  responder_mode: 'ai' | 'human';
  status: string;
  escalation_status?: string;
  escalation_reason?: string | null;
  assigned_staff_id?: string | null;
  title?: string | null;
  is_favorite?: boolean;
  is_archived?: boolean;
  is_pinned?: boolean;
  tags?: string[];
  last_message?: string;
  last_message_time?: string;
  created_at: string;
  updated_at: string;
}

// ── Message ───────────────────────────────────────────────────────────────

export interface Message {
  id: string;
  conversation_id: string;
  sender_type: 'guest' | 'ai' | 'staff';
  sender_name: string;
  message: string;
  media_url: string | null;
  delivery_status?: string;
  message_uuid?: string | null;
  idempotency_key?: string | null;
  timestamp: string;
  meta?: Record<string, any>;
}

// ── Quick Actions ─────────────────────────────────────────────────────────

export interface QuickAction {
  id: string;
  label: string;
  icon: ReactNode;
  prompt: string;
  category: string;
}

export interface Category {
  id: string;
  label: string;
  icon: ReactNode;
  description: string;
}

// ── AI Stats ──────────────────────────────────────────────────────────────

export interface AIStats {
  provider: string;
  activeProvider?: string;
  model: string;
  provider_priority: string[];
  daily_tokens: number;
  daily_cost_usd: number;
  daily_cost_inr: number;
  daily_requests: number;
  avg_response_time_ms: number;
  failed_requests: number;
  total_fallbacks: number;
  last_success_at: string | null;
}

// ── Hotel Settings ────────────────────────────────────────────────────────

export interface HotelSettings {
  name: string;
  address: string | null;
  settings: Record<string, any>;
  model_config: {
    provider: string;
    model: string;
  };
}

// ── Pipeline Status ───────────────────────────────────────────────────────

export type PipelineStep = 
  | 'understanding'
  | 'knowledge_search'
  | 'checking_availability'
  | 'calling_tools'
  | 'generating_response'
  | 'complete'
  | 'error';

export interface PipelineStatus {
  step: PipelineStep;
  status: 'in_progress' | 'complete' | 'error';
  label: string;
  detail?: string;
}
