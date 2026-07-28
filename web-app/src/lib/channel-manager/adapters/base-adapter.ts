/**
 * JJ Nexus — Base Provider Adapter
 * All OTA adapters extend this base class.
 * Unconfigured providers throw NotConfiguredException.
 */

import type {
  ChannelProvider,
  ProviderAdapter,
  ChannelConnection,
  InboundBookingPayload,
  InboundCancellationPayload,
  InboundModificationPayload,
  AvailabilityPayload,
  RatePayload,
  RestrictionPayload,
} from '../types';
import { NotConfiguredException } from '../types';

export abstract class BaseAdapter implements ProviderAdapter {
  abstract readonly provider: ChannelProvider;

  /**
   * Check if the connection has valid credentials.
   */
  protected hasCredentials(connection: ChannelConnection): boolean {
    return connection.is_active && Object.keys(connection.credentials).length > 0;
  }

  /**
   * Ensure credentials are present or throw.
   */
  protected requireCredentials(connection: ChannelConnection): void {
    if (!this.hasCredentials(connection)) {
      throw new NotConfiguredException(this.provider);
    }
  }

  // ── Webhook Verification ──────────────────────────────────────

  abstract verifyWebhook(headers: Record<string, string>, body: string, secret: string): boolean;

  // ── Inbound Parsing ───────────────────────────────────────────

  abstract parseBookingWebhook(body: Record<string, any>): InboundBookingPayload;
  abstract parseCancellationWebhook(body: Record<string, any>): InboundCancellationPayload;
  abstract parseModificationWebhook(body: Record<string, any>): InboundModificationPayload;
  abstract getWebhookEventType(body: Record<string, any>): 'booking' | 'cancellation' | 'modification' | 'unknown';

  // ── Outbound Sync ─────────────────────────────────────────────

  async pushAvailability(connection: ChannelConnection, _payload: AvailabilityPayload[]): Promise<void> {
    this.requireCredentials(connection);
    // Subclasses implement actual OTA API calls
  }

  async pushRates(connection: ChannelConnection, _payload: RatePayload[]): Promise<void> {
    this.requireCredentials(connection);
  }

  async pushRestrictions(connection: ChannelConnection, _payload: RestrictionPayload[]): Promise<void> {
    this.requireCredentials(connection);
  }

  // ── Health Check ──────────────────────────────────────────────

  async healthCheck(connection: ChannelConnection): Promise<{ healthy: boolean; latency_ms: number; error?: string }> {
    if (!this.hasCredentials(connection)) {
      return { healthy: false, latency_ms: 0, error: 'Not configured' };
    }
    // Default: check if connection exists and is active
    return { healthy: connection.is_active, latency_ms: 0 };
  }
}
