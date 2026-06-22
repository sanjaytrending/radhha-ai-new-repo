/**
 * Radha AI — Redis Query Cache Layer
 * Implements cache wrappers with TTL and invalidation for conversations, room types, hotel configurations, and static metadata.
 */

import { getCached, setCached, invalidateCache } from './cache';
import { logger } from '../logger';

// Caching TTLs in seconds
export const CACHE_TTLS = {
  conversation: 60,         // 1 minute
  roomType: 300,            // 5 minutes
  hotelConfig: 600,         // 10 minutes
  staticMetadata: 3600,     // 1 hour
};

/**
 * Helper to wrap database or external lookups with Redis caching.
 * Logs cache misses to structured telemetry.
 */
async function cachedLookup<T>(
  cacheKey: string,
  ttlSeconds: number,
  fallback: () => Promise<T | null>
): Promise<T | null> {
  const cachedValue = await getCached<T>(cacheKey);
  if (cachedValue !== null) {
    return cachedValue;
  }

  // Cache miss
  logger.info({
    type: 'cache_miss',
    key: cacheKey,
    ttlSeconds,
  }, `[Cache Miss] Loading key: ${cacheKey}`);

  const freshValue = await fallback();
  if (freshValue !== null) {
    await setCached<T>(cacheKey, freshValue, ttlSeconds);
  }
  return freshValue;
}

// Conversation caching
export async function getCachedConversation(
  conversationId: string,
  fallback: () => Promise<any | null>
): Promise<any | null> {
  return cachedLookup<any>(`conv:${conversationId}`, CACHE_TTLS.conversation, fallback);
}

export async function invalidateCachedConversation(conversationId: string): Promise<void> {
  await invalidateCache(`conv:${conversationId}`);
}

// Room Type caching
export async function getCachedRoomType(
  roomTypeId: string,
  fallback: () => Promise<any | null>
): Promise<any | null> {
  return cachedLookup<any>(`room_type:${roomTypeId}`, CACHE_TTLS.roomType, fallback);
}

export async function invalidateCachedRoomType(roomTypeId: string): Promise<void> {
  await invalidateCache(`room_type:${roomTypeId}`);
}

// Hotel Configuration caching
export async function getCachedHotelConfig(
  hotelId: string,
  fallback: () => Promise<any | null>
): Promise<any | null> {
  return cachedLookup<any>(`hotel_config:${hotelId}`, CACHE_TTLS.hotelConfig, fallback);
}

export async function invalidateCachedHotelConfig(hotelId: string): Promise<void> {
  await invalidateCache(`hotel_config:${hotelId}`);
}

// Static Metadata caching
export async function getCachedStaticMetadata<T>(
  metaKey: string,
  fallback: () => Promise<T | null>
): Promise<T | null> {
  return cachedLookup<T>(`static:${metaKey}`, CACHE_TTLS.staticMetadata, fallback);
}

export async function invalidateCachedStaticMetadata(metaKey: string): Promise<void> {
  await invalidateCache(`static:${metaKey}`);
}
