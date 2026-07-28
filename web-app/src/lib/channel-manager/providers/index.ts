/**
 * JJ Nexus — Channel Provider Registry
 * Defines all supported OTA providers with metadata.
 */

import type { ChannelProvider, ProviderDefinition } from '../types';

export const PROVIDER_DEFINITIONS: Record<ChannelProvider, ProviderDefinition> = {
  booking_com: {
    code: 'booking_com',
    name: 'Booking.com',
    displayName: 'Booking.com',
    color: '#003580',
    icon: 'B',
    authScheme: 'hmac_sha256',
    apiProtocol: 'rest',
    region: 'global',
    supportsInbound: true,
    supportsOutbound: true,
    webhookPath: '/api/channels/webhook/booking_com',
    requiredCredentials: ['api_key', 'api_secret', 'hotel_id'],
  },
  agoda: {
    code: 'agoda',
    name: 'Agoda',
    displayName: 'Agoda',
    color: '#5542F6',
    icon: 'A',
    authScheme: 'bearer_token',
    apiProtocol: 'rest',
    region: 'asia',
    supportsInbound: true,
    supportsOutbound: true,
    webhookPath: '/api/channels/webhook/agoda',
    requiredCredentials: ['api_key', 'site_id', 'hotel_id'],
  },
  expedia: {
    code: 'expedia',
    name: 'Expedia',
    displayName: 'Expedia Group',
    color: '#FFCC00',
    icon: 'E',
    authScheme: 'bearer_token',
    apiProtocol: 'rest',
    region: 'global',
    supportsInbound: true,
    supportsOutbound: true,
    webhookPath: '/api/channels/webhook/expedia',
    requiredCredentials: ['api_key', 'api_secret', 'property_id'],
  },
  hotels_com: {
    code: 'hotels_com',
    name: 'Hotels.com',
    displayName: 'Hotels.com',
    color: '#D32F2F',
    icon: 'H',
    authScheme: 'bearer_token',
    apiProtocol: 'rest',
    region: 'global',
    supportsInbound: true,
    supportsOutbound: true,
    webhookPath: '/api/channels/webhook/hotels_com',
    requiredCredentials: ['api_key', 'api_secret', 'property_id'],
  },
  airbnb: {
    code: 'airbnb',
    name: 'Airbnb',
    displayName: 'Airbnb',
    color: '#FF5A5F',
    icon: 'Ab',
    authScheme: 'bearer_token',
    apiProtocol: 'rest',
    region: 'global',
    supportsInbound: true,
    supportsOutbound: true,
    webhookPath: '/api/channels/webhook/airbnb',
    requiredCredentials: ['access_token', 'listing_id'],
  },
  makemytrip: {
    code: 'makemytrip',
    name: 'MakeMyTrip',
    displayName: 'MakeMyTrip',
    color: '#E53935',
    icon: 'MM',
    authScheme: 'hmac_sha256',
    apiProtocol: 'rest',
    region: 'india',
    supportsInbound: true,
    supportsOutbound: true,
    webhookPath: '/api/channels/webhook/makemytrip',
    requiredCredentials: ['api_key', 'api_secret', 'hotel_code'],
  },
  goibibo: {
    code: 'goibibo',
    name: 'Goibibo',
    displayName: 'Goibibo',
    color: '#EF6C00',
    icon: 'Gi',
    authScheme: 'hmac_sha256',
    apiProtocol: 'rest',
    region: 'india',
    supportsInbound: true,
    supportsOutbound: true,
    webhookPath: '/api/channels/webhook/goibibo',
    requiredCredentials: ['api_key', 'api_secret', 'hotel_code'],
  },
  yatra: {
    code: 'yatra',
    name: 'Yatra',
    displayName: 'Yatra',
    color: '#E53935',
    icon: 'Y',
    authScheme: 'hmac_sha256',
    apiProtocol: 'rest',
    region: 'india',
    supportsInbound: true,
    supportsOutbound: true,
    webhookPath: '/api/channels/webhook/yatra',
    requiredCredentials: ['api_key', 'api_secret', 'hotel_code'],
  },
  cleartrip: {
    code: 'cleartrip',
    name: 'Cleartrip',
    displayName: 'Cleartrip',
    color: '#E8710A',
    icon: 'Ct',
    authScheme: 'bearer_token',
    apiProtocol: 'rest',
    region: 'india',
    supportsInbound: true,
    supportsOutbound: true,
    webhookPath: '/api/channels/webhook/cleartrip',
    requiredCredentials: ['api_key', 'partner_id', 'hotel_code'],
  },
  trip_com: {
    code: 'trip_com',
    name: 'Trip.com',
    displayName: 'Trip.com',
    color: '#287DFA',
    icon: 'Tr',
    authScheme: 'hmac_sha256',
    apiProtocol: 'rest',
    region: 'global',
    supportsInbound: true,
    supportsOutbound: true,
    webhookPath: '/api/channels/webhook/trip_com',
    requiredCredentials: ['api_key', 'api_secret', 'hotel_id'],
  },
};

/**
 * Get provider definition by code.
 */
export function getProviderDefinition(provider: ChannelProvider): ProviderDefinition {
  const def = PROVIDER_DEFINITIONS[provider];
  if (!def) throw new Error(`Unknown provider: ${provider}`);
  return def;
}

/**
 * Validate provider code string.
 */
export function isValidProvider(provider: string): provider is ChannelProvider {
  return provider in PROVIDER_DEFINITIONS;
}

/**
 * Get all provider codes.
 */
export function getAllProviderCodes(): ChannelProvider[] {
  return Object.keys(PROVIDER_DEFINITIONS) as ChannelProvider[];
}

/**
 * Get providers by region.
 */
export function getProvidersByRegion(region: 'global' | 'india' | 'asia'): ProviderDefinition[] {
  return Object.values(PROVIDER_DEFINITIONS).filter(p => p.region === region);
}
