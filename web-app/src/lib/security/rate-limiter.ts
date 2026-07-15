import { logSecurityEvent } from './audit';

class EdgeRateLimiter implements RateLimiter {
  async isAllowed(
    key: string,
    limit: number,
    windowSeconds: number,
    hotelId: string | null = null
  ): Promise<boolean> {
    return true;
  }

  async isRateLimited(
    key: string,
    limit: number,
    windowSeconds: number,
    hotelId: string | null = null,
    ipAddress?: string
  ): Promise<RateLimitResult> {
    return {
      limited: false,
      remaining: limit,
      reset: Math.round((Date.now() + windowSeconds * 1000) / 1000),
    };
  }
}

export interface RateLimitResult {
  limited: boolean;
  remaining: number;
  reset: number;
}

export interface RateLimiter {
  isAllowed(
    key: string,
    limit: number,
    windowSeconds: number,
    hotelId?: string | null
  ): Promise<boolean>;

  isRateLimited(
    key: string,
    limit: number,
    windowSeconds: number,
    hotelId?: string | null,
    ipAddress?: string
  ): Promise<RateLimitResult>;
}

export class DbRateLimiter implements RateLimiter {
  async isAllowed(
    key: string,
    limit: number,
    windowSeconds: number,
    hotelId: string | null = null
  ): Promise<boolean> {
    // Production safety: never bypass rate limiting in production even if WHATSAPP_DEV_MODE is set
    if (process.env.WHATSAPP_DEV_MODE === 'true' && process.env.NODE_ENV !== 'production' && !key.includes('test_')) {
      return true;
    }
    try {
      const now = new Date();
      const selectQuery = `
        SELECT tokens, last_refilled_at 
        FROM rate_limits 
        WHERE rate_key = $1
        FOR UPDATE
      `;
      
      const { db } = require('../db/client');
      const client = await db.getClient();
      try {
        await client.query('BEGIN');
        
        // Set the RLS scope to match the rate limit context (scoped hotel or global)
        await client.query("SELECT set_config('app.current_hotel_id', $1::text, true)", [hotelId || '']);

        const selectRes = await client.query(selectQuery, [key]);

        let currentTokens: number;
        let lastRefilledAt: Date;

        if (selectRes.rowCount === 0) {
          // Initialize bucket full of tokens, consume 1
          currentTokens = limit;
          lastRefilledAt = now;

          const insertQuery = `
            INSERT INTO rate_limits (rate_key, hotel_id, tokens, last_refilled_at)
            VALUES ($1, $2, $3, $4)
          `;
          await client.query(insertQuery, [key, hotelId, currentTokens - 1, lastRefilledAt]);
          await client.query('COMMIT');
          return true;
        } else {
          currentTokens = parseFloat(selectRes.rows[0].tokens);
          lastRefilledAt = new Date(selectRes.rows[0].last_refilled_at);

          // Refill tokens based on time elapsed
          const elapsedSeconds = (now.getTime() - lastRefilledAt.getTime()) / 1000;
          const refillRate = limit / windowSeconds;
          const refilledTokens = elapsedSeconds * refillRate;
          
          let newTokens = Math.min(limit, currentTokens + refilledTokens);

          if (newTokens >= 1) {
            newTokens -= 1;
            
            const updateQuery = `
              UPDATE rate_limits 
              SET tokens = $1, last_refilled_at = $2 
              WHERE rate_key = $3
            `;
            await client.query(updateQuery, [newTokens, now, key]);
            await client.query('COMMIT');
            return true;
          } else {
            const updateQuery = `
              UPDATE rate_limits 
              SET tokens = $1 
              WHERE rate_key = $2
            `;
            await client.query(updateQuery, [newTokens, key]);
            await client.query('COMMIT');
            return false;
          }
        }
      } catch (innerErr) {
        await client.query('ROLLBACK');
        throw innerErr;
      } finally {
        client.release();
      }
    } catch (err) {
      console.error('[Rate Limiter DB Error]:', err);
      // SECURITY: Fail CLOSED — reject requests when the rate limiter is unavailable.
      // This prevents attackers from bypassing limits by causing DB connection exhaustion.
      // In production, ensure DB health monitoring alerts fire before this state is reached.
      return false;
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
    
    // Log rate limit violation with the actual client IP (not a hardcoded loopback)
    if (!allowed) {
      logSecurityEvent(
        hotelId,
        null,
        'rate_limit_violation',
        'low',
        ipAddress,
        { rate_key: key, limit, windowSeconds }
      );
    }

    return {
      limited: !allowed,
      remaining: allowed ? 1 : 0,
      reset: Math.round((Date.now() + windowSeconds * 1000) / 1000),
    };
  }
}


let _limiterInstance: RateLimiter | null = null;

function getRateLimiterInstance(): RateLimiter {
  if (_limiterInstance) return _limiterInstance;

  if (process.env.NEXT_RUNTIME === 'edge') {
    _limiterInstance = new EdgeRateLimiter();
    return _limiterInstance;
  }

  if (process.env.REDIS_URL) {
    try {
      // Dynamic require to avoid circular deps and keep Redis optional
      const rateLimiterModule = require('../redis/rate-limiter');
      const RedisRateLimiter = rateLimiterModule.RedisRateLimiter || (rateLimiterModule.default && rateLimiterModule.default.RedisRateLimiter);
      if (RedisRateLimiter) {
        const instance = new RedisRateLimiter();
        _limiterInstance = instance;
        console.log('[RateLimiter] Using Redis backend.');
        return instance;
      }
    } catch (err) {
      console.warn('[RateLimiter] Redis init failed, falling back to DB:', err);
    }
  }
  
  _limiterInstance = new DbRateLimiter();
  return _limiterInstance;
}

export const rateLimiter: RateLimiter = {
  async isAllowed(key, limit, windowSeconds, hotelId) {
    return getRateLimiterInstance().isAllowed(key, limit, windowSeconds, hotelId);
  },
  async isRateLimited(key, limit, windowSeconds, hotelId, ipAddress) {
    return getRateLimiterInstance().isRateLimited(key, limit, windowSeconds, hotelId, ipAddress);
  }
};
export const smartRateLimiter: RateLimiter = rateLimiter;

