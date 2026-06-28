/**
 * Radha AI — Redis Rate Limiter
 * Sliding window rate limiting using an atomic Redis Lua script + Sorted Sets (ZSET).
 * Compatible with Redis Cluster and single-node setups.
 */

import { getRedisClient } from './client';
import type { RateLimiter, RateLimitResult } from '../security/rate-limiter';
import { logSecurityEvent } from '../security/audit';
import crypto from 'crypto';

const PREFIX = 'radha:rl:';

// Lua script to atomically prune old events, count active requests, and append new ones.
const SLIDING_WINDOW_LUA = `
  local key = KEYS[1]
  local now = tonumber(ARGV[1])
  local window_ms = tonumber(ARGV[2]) * 1000
  local limit = tonumber(ARGV[3])
  local member = ARGV[4]
  
  local clear_before = now - window_ms
  
  -- Remove elements older than the sliding window
  redis.call('ZREMRANGEBYSCORE', key, 0, clear_before)
  
  -- Count active requests in current window
  local current_requests = redis.call('ZCARD', key)
  
  if current_requests < limit then
    -- Record this request
    redis.call('ZADD', key, now, member)
    -- Reset TTL to window duration (plus a buffer of 2s to ensure script cleanup)
    redis.call('EXPIRE', key, tonumber(ARGV[2]) + 2)
    return 1 -- Allowed
  else
    return 0 -- Blocked
  end
`;

export class RedisRateLimiter implements RateLimiter {
  async isAllowed(
    key: string,
    limit: number,
    windowSeconds: number,
    _hotelId: string | null = null
  ): Promise<boolean> {
    // _hotelId is intentionally unused but kept for RateLimiter interface compatibility
    // Production safety: never bypass rate limiting in production even if WHATSAPP_DEV_MODE is set
    if (process.env.WHATSAPP_DEV_MODE === 'true' && process.env.NODE_ENV !== 'production' && !key.includes('test_')) {
      return true;
    }
    const client = getRedisClient();
    if (!client) {
      // Fail closed to prevent bypassing security perimeters when Redis is down
      return false;
    }

    try {
      const redisKey = `${PREFIX}${key}`;
      const now = Date.now();
      const randomId = crypto.randomBytes(8).toString('hex');
      const uniqueMember = `${now}:${randomId}`;

      // Execute Lua script atomically on a single key (cluster-safe)
      const result = await client.eval(
        SLIDING_WINDOW_LUA,
        1, // number of keys
        redisKey,
        now.toString(),
        windowSeconds.toString(),
        limit.toString(),
        uniqueMember
      );

      return result === 1;
    } catch (err) {
      console.error('[RedisRateLimiter Lua Error]:', err);
      return false; // Fail closed
    }
  }

  async isRateLimited(
    key: string,
    limit: number,
    windowSeconds: number,
    hotelId: string | null = null,
    ipAddress: string = '0.0.0.0'
  ): Promise<RateLimitResult> {
    const allowed = await this.isAllowed(key, limit, windowSeconds, hotelId);

    if (!allowed) {
      logSecurityEvent(
        hotelId, null, 'rate_limit_violation', 'low', ipAddress,
        { rate_key: key, limit, windowSeconds, backend: 'redis_sliding_window' }
      );
    }

    return {
      limited: !allowed,
      remaining: allowed ? 1 : 0,
      reset: Math.round((Date.now() + windowSeconds * 1000) / 1000),
    };
  }
}
