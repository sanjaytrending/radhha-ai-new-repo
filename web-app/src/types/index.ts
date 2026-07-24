export type UserRole = 'Super Admin' | 'Hotel Admin' | 'Manager' | 'Receptionist' | 'Staff';

export interface User {
  id: string;
  email: string;
  role: UserRole;
  hotel_id: string | null;
  created_at: string;
}

export interface Hotel {
  id: string;
  name: string;
  address: string | null;
  settings: Record<string, any>;
  model_config: {
    provider: 'openai' | 'gemini' | 'xai' | 'groq' | 'grok';
    model: string;
  };
  created_at: string;
}

export interface Guest {
  id: string;
  hotel_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  created_at: string;
}

export interface Conversation {
  id: string;
  hotel_id: string;
  guest_id: string;
  responder_mode: 'ai' | 'human';
  status: 'new' | 'active' | 'waiting_for_guest' | 'waiting_for_staff' | 'ai_handling' | 'human_handling' | 'resolved' | 'closed';
  escalation_status: 'none' | 'pending' | 'escalated';
  escalation_reason: string | null;
  assigned_staff_id: string | null;
  platform: 'webchat' | 'whatsapp';
  title: string | null;
  last_guest_message_at: string | null; // for Meta 24-hour conversation window tracking
  created_at: string;
  updated_at: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_type: 'guest' | 'staff' | 'ai';
  sender_name: string;
  message: string;
  media_url: string | null;
  delivery_status: 'queued' | 'sent' | 'delivered' | 'read' | 'failed';
  message_uuid: string | null;
  idempotency_key: string | null;
  timestamp: string;
  meta: Record<string, any>;
}

export interface Staff {
  id: string;
  user_id: string;
  hotel_id: string;
  status: 'online' | 'offline';
  last_seen: string;
  active_conversation_count: number;
  created_at: string;
}

export interface Booking {
  id: string;
  hotel_id: string;
  guest_id: string;
  room_id: string;
  booking_reference: string;
  check_in: string;
  check_out: string;
  status: 'pending' | 'confirmed' | 'checked_in' | 'checked_out' | 'cancelled' | 'no_show';
  subtotal: number;
  tax_amount: number;
  discount_amount: number;
  total_amount: number;
  total_price?: number;
  payment_status: 'pending' | 'paid' | 'partially_refunded' | 'refunded' | 'failed';
  source: string;
  created_at: string;
  guest_name: string;
  guest_phone: string | null;
  guest_email: string | null;
  room_number: string;
}

export interface Room {
  id: string;
  hotel_id: string;
  room_number: string;
  room_type_id: string;
  status: 'available' | 'occupied' | 'maintenance';
}

export interface RoomType {
  id: string;
  hotel_id: string;
  name: string;
  description: string | null;
  capacity: number;
  base_price: number;
}

export interface RoomAllocation {
  id: string;
  hotel_id: string;
  room_type_id: string;
  room_number: string;
  floor: number;
  wing: string | null;
  bed_type: string;
  capacity: number;
  base_price: number;
  price_override: number | null;
  status: 'available' | 'occupied' | 'maintenance' | 'cleaning' | 'reserved' | 'out_of_service';
  notes: string | null;
  staff_notes: string | null;
  amenities_override: string[] | null;
  display_order: number;
  is_active: boolean;
  is_deleted: boolean;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}


export interface HandoverLog {
  id: string;
  conversation_id: string;
  staff_id: string | null;
  target_staff_id: string | null;
  event_type: 'takeover' | 'return_to_ai' | 'transfer';
  handover_reason: 'guest_requested_human' | 'negative_sentiment' | 'booking_issue' | 'payment_issue' | 'vip_guest' | 'manual_takeover';
  start_time: string;
  end_time: string | null;
  duration: number | null;
  resolution_status: 'escalated' | 'resolved' | 'returned_to_ai' | 'transferred' | null;
  timestamp: string;
}

export interface WhatsAppAccount {
  id: string;
  hotel_id: string;
  phone_number_id: string;
  waba_id: string | null;
  phone_number: string;
  display_name: string | null;
  verify_token: string;
  is_active: boolean;
  created_at: string;
}
