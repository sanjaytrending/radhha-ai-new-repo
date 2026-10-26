/**
 * JJ NEXUS — Redis Cache Layer
 * Typed get/set/invalidate with TTL. Falls back to no-op when Redis unavailable.
 */

import { getRedisClient } from './client';

const PREFIX = 'jjnexus:cache:';

/**
 * Retrieves a cached value. Returns null on miss or when Redis is unavailable.
 */
export async function getCached<T>(key: string): Promise<T | null> {
  const client = getRedisClient();
  if (!client) return null;
  try {
    const raw = await client.get(`${PREFIX}${key}`);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch (err) {
    console.error('[Cache GET Error]:', err);
    return null;
  }
}

/**
 * Stores a value in cache with a TTL in seconds.
 */
export async function setCached<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
  const client = getRedisClient();
  if (!client) return;
  try {
    await client.setex(`${PREFIX}${key}`, ttlSeconds, JSON.stringify(value));
  } catch (err) {
    console.error('[Cache SET Error]:', err);
  }
}

/**
 * Deletes a cached key.
 */
export async function invalidateCache(key: string): Promise<void> {
  const client = getRedisClient();
  if (!client) return;
  try {
    await client.del(`${PREFIX}${key}`);
  } catch (err) {
    console.error('[Cache DELETE Error]:', err);
  }
}

/**
 * Session validation cache — specific helper for middleware session verification.
 * TTL: 5 seconds (short enough to catch revocations quickly).
 */
export async function getCachedSessionValidity(sessionToken: string): Promise<boolean | null> {
  return getCached<boolean>(`session:${sessionToken}`);
}

export async function setCachedSessionValidity(sessionToken: string, valid: boolean): Promise<void> {
  return setCached<boolean>(`session:${sessionToken}`, valid, 5);
}

export async function invalidateSessionCache(sessionToken: string): Promise<void> {
  return invalidateCache(`session:${sessionToken}`);
}
