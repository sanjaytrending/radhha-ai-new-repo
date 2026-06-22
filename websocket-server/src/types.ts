export interface MessagePayload {
  id: string;
  conversation_id: string;
  sender_type: 'guest' | 'staff' | 'ai';
  sender_name: string;
  message: string;
  media_url?: string | null;
  timestamp: string;
}

export interface TakeoverPayload {
  conversation_id: string;
  responder_mode: 'ai' | 'human';
  assigned_staff_id: string | null;
}

export interface EscalationPayload {
  conversation_id: string;
  reason: string;
  guest_name: string;
}

export interface BookingPayload {
  booking_id: string;
  guest_name: string;
  total_price: number;
}
