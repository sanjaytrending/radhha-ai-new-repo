/**
 * Radha AI — Adapter Registry
 * Singleton registry mapping provider codes to adapter instances.
 * Every OTA communicates only through its adapter — never directly to booking engine.
 */

import type { ChannelProvider, ProviderAdapter } from '../types';
import { BookingComAdapter } from './booking-com';
import { AgodaAdapter } from './agoda';
import { ExpediaAdapter } from './expedia';
import { GenericHmacAdapter } from './generic-hmac';

// Singleton adapter instances
const adapters: Map<ChannelProvider, ProviderAdapter> = new Map();

function initializeAdapters(): void {
  if (adapters.size > 0) return;

  // Tier 1: Dedicated adapters
  adapters.set('booking_com', new BookingComAdapter());
  adapters.set('agoda', new AgodaAdapter());
  adapters.set('expedia', new ExpediaAdapter());

  // Tier 2: Generic adapters (will be replaced with dedicated implementations when OTA APIs are integrated)
  adapters.set('hotels_com', new GenericHmacAdapter('hotels_com', 'Hotels.com'));
  adapters.set('airbnb', new GenericHmacAdapter('airbnb', 'Airbnb'));
  adapters.set('makemytrip', new GenericHmacAdapter('makemytrip', 'MakeMyTrip'));
  adapters.set('goibibo', new GenericHmacAdapter('goibibo', 'Goibibo'));
  adapters.set('yatra', new GenericHmacAdapter('yatra', 'Yatra'));
  adapters.set('cleartrip', new GenericHmacAdapter('cleartrip', 'Cleartrip'));
  adapters.set('trip_com', new GenericHmacAdapter('trip_com', 'Trip.com'));
}

/**
 * Get the adapter for a specific provider.
 * Throws if provider is unknown.
 */
export function getAdapter(provider: ChannelProvider): ProviderAdapter {
  initializeAdapters();
  const adapter = adapters.get(provider);
  if (!adapter) {
    throw new Error(`No adapter registered for provider: ${provider}`);
  }
  return adapter;
}

/**
 * Check if an adapter exists for the given provider.
 */
export function hasAdapter(provider: ChannelProvider): boolean {
  initializeAdapters();
  return adapters.has(provider);
}

/**
 * Register a custom adapter (for testing or hot-swapping).
 */
export function registerAdapter(provider: ChannelProvider, adapter: ProviderAdapter): void {
  adapters.set(provider, adapter);
}

export { BookingComAdapter } from './booking-com';
export { AgodaAdapter } from './agoda';
export { ExpediaAdapter } from './expedia';
export { GenericHmacAdapter } from './generic-hmac';
export { BaseAdapter } from './base-adapter';
