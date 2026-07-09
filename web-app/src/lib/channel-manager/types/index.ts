/**
 * Radha AI — Channel Manager Type Definitions
 * Core types shared across all channel manager modules.
 */

// ═══════════════════════════════════════════════════════════════
// Provider Identifiers
// ═══════════════════════════════════════════════════════════════

export type ChannelProvider =
  | 'booking_com'
  | 'agoda'
  | 'expedia'
  | 'hotels_com'
  | 'airbnb'
  | 'makemytrip'
  | 'goibibo'
  | 'yatra'
  | 'cleartrip'
  | 'trip_com';

export const ALL_PROVIDERS: ChannelProvider[] = [
  'booking_com', 'agoda', 'expedia', 'hotels_com',
  'airbnb', 'makemytrip', 'goibibo', 'yatra',
  'cleartrip', 'trip_com',
];

// ═══════════════════════════════════════════════════════════════
// Provider Metadata
// ═══════════════════════════════════════════════════════════════

export interface ProviderDefinition {
  code: ChannelProvider;
  name: string;
  displayName: string;
  color: string;
  icon: string;
  authScheme: 'hmac_sha256' | 'bearer_token' | 'basic_auth' | 'api_key';
  apiProtocol: 'rest' | 'soap' | 'graphql';
  region: 'global' | 'india' | 'asia';
  supportsInbound: boolean;
  supportsOutbound: boolean;
  webhookPath: string;
  requiredCredentials: string[];
}

// ═══════════════════════════════════════════════════════════════
// Channel Connection
// ═══════════════════════════════════════════════════════════════

export interface ChannelConnection {
  id: string;
  hotel_id: string;
  provider: ChannelProvider;
  is_active: boolean;
  credentials: Record<string, any>;
  property_id: string | null;
  webhook_secret: string | null;
  last_sync_at: string | null;
  sync_status: ChannelSyncStatus;
  sync_error: string | null;
  config: Record<string, any>;
  commission_rate: number;
  created_at: string;
  updated_at: string;
  api_endpoint?: string;
  api_key?: string;
  api_secret?: string;
}

export type ChannelSyncStatus = 'pending' | 'syncing' | 'synced' | 'error' | 'disabled';

// ═══════════════════════════════════════════════════════════════
// Channel Booking
// ═══════════════════════════════════════════════════════════════

export interface ChannelBooking {
  id: string;
  hotel_id: string;
  booking_id: string | null;
  provider: ChannelProvider;
  ota_booking_id: string;
  ota_confirmation_code: string | null;
  ota_guest_name: string | null;
  ota_guest_email: string | null;
  ota_guest_phone: string | null;
  ota_payload: Record<string, any>;
  sync_status: ChannelBookingSyncStatus;
  idempotency_key: string;
  retry_count: number;
  max_retries: number;
  next_retry_at: string | null;
  last_error: string | null;
  ota_total_amount: number | null;
  ota_commission: number | null;
  ota_currency: string;
  ota_check_in: string | null;
  ota_check_out: string | null;
  created_at: string;
  updated_at: string;
  // Joined fields
  booking_reference?: string;
  room_number?: string;
  internal_status?: string;
}

export type ChannelBookingSyncStatus =
  | 'pending'
  | 'processing'
  | 'confirmed'
  | 'modified'
  | 'cancelled'
  | 'failed'
  | 'conflict'
  | 'dead_letter';

// ═══════════════════════════════════════════════════════════════
// Channel Rate Plan
// ═══════════════════════════════════════════════════════════════

export interface ChannelRatePlan {
  id: string;
  hotel_id: string;
  room_type_id: string;
  provider: ChannelProvider;
  ota_rate_plan_id: string | null;
  ota_room_type_id: string | null;
  rate_override: number | null;
  min_stay: number;
  max_stay: number;
  stop_sell: boolean;
  closed_to_arrival: boolean;
  closed_to_departure: boolean;
  allotment_override: number | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  // Joined fields
  room_type_name?: string;
  base_price?: number;
}

// ═══════════════════════════════════════════════════════════════
// Channel Sync Job
// ═══════════════════════════════════════════════════════════════

export interface ChannelSyncJob {
  id: string;
  hotel_id: string;
  provider: ChannelProvider;
  sync_type: SyncType;
  status: SyncJobStatus;
  payload: Record<string, any>;
  result: Record<string, any> | null;
  attempts: number;
  max_attempts: number;
  next_retry_at: string | null;
  last_error: string | null;
  started_at: string | null;
  completed_at: string | null;
  duration_ms: number | null;
  created_at: string;
  updated_at: string;
}

export type SyncType = 'availability' | 'rates' | 'restrictions' | 'inventory' | 'full';
export type SyncJobStatus = 'queued' | 'processing' | 'completed' | 'failed' | 'dead_letter';

// ═══════════════════════════════════════════════════════════════
// Channel Log
// ═══════════════════════════════════════════════════════════════

export interface ChannelLog {
  id: string;
  hotel_id: string;
  provider: ChannelProvider;
  event_type: ChannelEventType;
  severity: LogSeverity;
  message: string;
  channel_booking_id: string | null;
  sync_job_id: string | null;
  request_data: Record<string, any> | null;
  response_data: Record<string, any> | null;
  metadata: Record<string, any>;
  ip_address: string | null;
  created_at: string;
}

export type ChannelEventType =
  | 'webhook_received'
  | 'webhook_verified'
  | 'webhook_rejected'
  | 'booking_created'
  | 'booking_modified'
  | 'booking_cancelled'
  | 'sync_started'
  | 'sync_completed'
  | 'sync_failed'
  | 'connection_activated'
  | 'connection_deactivated'
  | 'rate_updated'
  | 'inventory_updated'
  | 'retry_scheduled'
  | 'dead_letter'
  | 'health_check'
  | 'error';

export type LogSeverity = 'debug' | 'info' | 'warn' | 'error' | 'critical';

// ═══════════════════════════════════════════════════════════════
// Inbound Webhook Payloads (Canonical Format)
// ═══════════════════════════════════════════════════════════════

export interface InboundBookingPayload {
  ota_booking_id: string;
  ota_confirmation_code?: string;
  guest: {
    name: string;
    email?: string;
    phone?: string;
  };
  check_in: string; // YYYY-MM-DD
  check_out: string; // YYYY-MM-DD
  room_type_id?: string; // OTA's room type identifier
  room_count: number;
  guests_count: number;
  total_amount: number;
  commission?: number;
  currency: string;
  special_requests?: string;
  payment_status?: string;
  raw_payload: Record<string, any>;
}

export interface InboundCancellationPayload {
  ota_booking_id: string;
  reason?: string;
  cancellation_fee?: number;
  raw_payload: Record<string, any>;
}

export interface InboundModificationPayload {
  ota_booking_id: string;
  changes: {
    check_in?: string;
    check_out?: string;
    room_type_id?: string;
    guests_count?: number;
    total_amount?: number;
    special_requests?: string;
  };
  raw_payload: Record<string, any>;
}

// ═══════════════════════════════════════════════════════════════
// Outbound Sync Payloads
// ═══════════════════════════════════════════════════════════════

export interface AvailabilityPayload {
  room_type_id: string;
  ota_room_type_id: string;
  date: string; // YYYY-MM-DD
  available_count: number;
}

export interface RatePayload {
  room_type_id: string;
  ota_room_type_id: string;
  ota_rate_plan_id: string;
  date: string;
  rate: number;
  currency: string;
}

export interface RestrictionPayload {
  room_type_id: string;
  ota_room_type_id: string;
  date: string;
  min_stay: number;
  max_stay: number;
  stop_sell: boolean;
  closed_to_arrival: boolean;
  closed_to_departure: boolean;
}

// ═══════════════════════════════════════════════════════════════
// Provider Adapter Interface
// ═══════════════════════════════════════════════════════════════

export interface ProviderAdapter {
  readonly provider: ChannelProvider;

  /** Verify incoming webhook signature */
  verifyWebhook(headers: Record<string, string>, body: string, secret: string): boolean;

  /** Parse raw OTA webhook body into canonical booking payload */
  parseBookingWebhook(body: Record<string, any>): InboundBookingPayload;

  /** Parse raw OTA webhook body into canonical cancellation payload */
  parseCancellationWebhook(body: Record<string, any>): InboundCancellationPayload;

  /** Parse raw OTA webhook body into canonical modification payload */
  parseModificationWebhook(body: Record<string, any>): InboundModificationPayload;

  /** Determine webhook event type from raw payload */
  getWebhookEventType(body: Record<string, any>): 'booking' | 'cancellation' | 'modification' | 'unknown';

  /** Push availability updates to OTA */
  pushAvailability(connection: ChannelConnection, payload: AvailabilityPayload[]): Promise<void>;

  /** Push rate updates to OTA */
  pushRates(connection: ChannelConnection, payload: RatePayload[]): Promise<void>;

  /** Push restriction updates to OTA */
  pushRestrictions(connection: ChannelConnection, payload: RestrictionPayload[]): Promise<void>;

  /** Check OTA API health */
  healthCheck(connection: ChannelConnection): Promise<{ healthy: boolean; latency_ms: number; error?: string }>;
}

// ═══════════════════════════════════════════════════════════════
// Errors
// ═══════════════════════════════════════════════════════════════

export class NotConfiguredException extends Error {
  constructor(provider: ChannelProvider) {
    super(`Provider '${provider}' is not configured. API credentials are required.`);
    this.name = 'NotConfiguredException';
  }
}

export class WebhookVerificationError extends Error {
  constructor(provider: ChannelProvider, reason: string) {
    super(`Webhook verification failed for '${provider}': ${reason}`);
    this.name = 'WebhookVerificationError';
  }
}

export class ChannelConflictError extends Error {
  public readonly otaBookingId: string;
  constructor(provider: ChannelProvider, otaBookingId: string, reason: string) {
    super(`Channel conflict for '${provider}' booking ${otaBookingId}: ${reason}`);
    this.name = 'ChannelConflictError';
    this.otaBookingId = otaBookingId;
  }
}

export class ChannelSyncError extends Error {
  constructor(provider: ChannelProvider, syncType: SyncType, reason: string) {
    super(`Sync error for '${provider}' (${syncType}): ${reason}`);
    this.name = 'ChannelSyncError';
  }
}
