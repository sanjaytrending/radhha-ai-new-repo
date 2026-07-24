import { Pool, PoolClient, QueryResult } from 'pg';
import { logger } from '../logger';
import { getTenantContext, setTenantSessionConfig } from './tenant-context';

const connectionString = process.env.DATABASE_URL;
const readConnectionString = process.env.DATABASE_READ_URL;
const SLOW_QUERY_THRESHOLD = parseInt(process.env.SLOW_QUERY_THRESHOLD_MS || '100', 10);

if (!connectionString) {
  logger.warn('[DB WARNING]: DATABASE_URL environment variable is not defined.');
} else {
  console.log('[DB Client Init] Loaded connectionString of length:', connectionString.length, 'prefix:', connectionString.substring(0, 20));
}

// 1. Singleton pool initialization with hot-reload caching in development
let writerPool: Pool;
let readerPool: Pool;

// NOTE: pg Pool does NOT support `statement_timeout` as a constructor option.
// It must be enforced per-connection via SET in the on('connect') handler below.
const STATEMENT_TIMEOUT_MS = parseInt(process.env.DB_STATEMENT_TIMEOUT_MS || '15000', 10);

const poolConfig = {
  connectionString,
  max: parseInt(process.env.DB_POOL_MAX || '10', 10),
  connectionTimeoutMillis: parseInt(process.env.DB_CONNECTION_TIMEOUT_MS || '3000', 10),
  idleTimeoutMillis: parseInt(process.env.DB_IDLE_TIMEOUT_MS || '10000', 10),
  // Release idle connections in low-traffic periods to conserve server resources
  allowExitOnIdle: true,
};

const readerPoolConfig = {
  connectionString: readConnectionString || connectionString,
  max: parseInt(process.env.DB_READ_POOL_MAX || '10', 10),
  connectionTimeoutMillis: parseInt(process.env.DB_CONNECTION_TIMEOUT_MS || '3000', 10),
  idleTimeoutMillis: parseInt(process.env.DB_IDLE_TIMEOUT_MS || '10000', 10),
  allowExitOnIdle: true,
};

if (process.env.NODE_ENV === 'production') {
  writerPool = new Pool(poolConfig);
  const isReadLocal = readConnectionString?.includes('localhost') || readConnectionString?.includes('127.0.0.1');
  if (readConnectionString && !isReadLocal && (readConnectionString.startsWith('postgres://') || readConnectionString.startsWith('postgresql://'))) {
    readerPool = new Pool(readerPoolConfig);
  } else {
    readerPool = writerPool; // Fallback to writer pool if absent
  }
} else {
  // Hot-reload pool caching in Next.js development
  const globalWithDb = global as typeof globalThis & {
    cachedWriterPool?: Pool;
    cachedReaderPool?: Pool;
  };

  if (!globalWithDb.cachedWriterPool) {
    globalWithDb.cachedWriterPool = new Pool(poolConfig);
  }
  writerPool = globalWithDb.cachedWriterPool;

  const isReadLocal = readConnectionString?.includes('localhost') || readConnectionString?.includes('127.0.0.1');
  if (readConnectionString && !isReadLocal && (readConnectionString.startsWith('postgres://') || readConnectionString.startsWith('postgresql://'))) {
    if (!globalWithDb.cachedReaderPool) {
      globalWithDb.cachedReaderPool = new Pool(readerPoolConfig);
    }
    readerPool = globalWithDb.cachedReaderPool;
  } else {
    readerPool = writerPool; // Fallback to writer pool if absent
  }
}

// 2. Pool telemetry, statement_timeout enforcement, and alert logging
function attachPoolTelemetry(pool: Pool, poolName: string) {
  // ── CRITICAL: Enforce statement_timeout per connection ──
  // pg Pool does NOT support `statement_timeout` as a constructor option.
  // We MUST SET it on each new connection. This prevents any single hung
  // query from occupying a pool slot indefinitely (cascade pool exhaustion).
  pool.on('connect', (client) => {
    client.query(`SET statement_timeout = ${STATEMENT_TIMEOUT_MS}`).catch((err: Error) => {
      logger.error(
        { type: 'db_statement_timeout_set_error', pool: poolName, error: err.message },
        `Failed to set statement_timeout on ${poolName} connection`
      );
    });
    logger.info({ type: 'db_pool_connect', pool: poolName }, `New database connection established in ${poolName} pool`);
  });

  pool.on('acquire', () => {
    const waitingCount = pool.waitingCount;
    if (waitingCount > 25) {
      logger.warn({
        type: 'db_pool_exhaustion_alert',
        pool: poolName,
        total: pool.totalCount,
        idle: pool.idleCount,
        waiting: waitingCount,
      }, `[DB POOL EXHAUSTION ALERT] High waiting count in ${poolName} pool: ${waitingCount}`);
    }
  });

  pool.on('error', (err) => {
    logger.error({ type: 'db_pool_error', pool: poolName, error: err.message }, `Database pool error in ${poolName}: ${err.message}`);
  });
}

attachPoolTelemetry(writerPool, 'writer');
if (readerPool !== writerPool) {
  attachPoolTelemetry(readerPool, 'reader');
}

// 3. Transparent query routing rules helper
const isWriteQuery = (text: string): boolean => {
  const clean = text.trim().toLowerCase();
  // Route transaction controls and modification statements to writer pool
  if (!clean.startsWith('select')) return true;
  // Route SELECT ... FOR UPDATE or FOR SHARE locking operations to writer pool
  if (/\bfor\s+(update|share)\b/.test(clean)) return true;
  return false;
};

// Generic query wrapper that supports logging and timing
async function executeQuery<T extends QueryResult['rows'] = any[]>(
  pool: Pool,
  poolName: string,
  text: string,
  params?: any[]
): Promise<QueryResult<T extends any[] ? T[number] : T>> {
  const start = Date.now();
  try {
    const res = await pool.query(text, params);
    const duration = Date.now() - start;

    // Redact bound parameters. Even for non-PII tables, bound values may
    // include guest names, phone numbers or message text — never log them.
    logger.info({
      type: 'db_query',
      pool: poolName,
      query: text.substring(0, 150),
      paramCount: params?.length ?? 0,
      durationMs: duration,
      rowCount: res.rowCount,
    }, 'Database query executed');

    if (duration > SLOW_QUERY_THRESHOLD) {
      logger.warn({
        type: 'slow_query',
        pool: poolName,
        query: text.substring(0, 300),
        durationMs: duration,
        thresholdMs: SLOW_QUERY_THRESHOLD,
        rowCount: res.rowCount,
      }, `[SLOW QUERY ALERT] Query took ${duration}ms (Threshold: ${SLOW_QUERY_THRESHOLD}ms)`);
    }

    return res;
  } catch (err) {
    logger.error({
      type: 'db_query_error',
      pool: poolName,
      query: text.substring(0, 300),
      error: err instanceof Error ? err.message : String(err),
    }, '[DB Query Error]');
    throw err;
  }
}

// Explicit Pool Abstractions
export const dbWriter = {
  query: async <T extends QueryResult['rows'] = any[]>(text: string, params?: any[]) =>
    executeQuery<T>(writerPool, 'writer', text, params),
};

export const dbReader = {
  query: async <T extends QueryResult['rows'] = any[]>(text: string, params?: any[]) =>
    executeQuery<T>(readerPool, 'reader', text, params),
};

// Main Router API
export const db = {
  /**
   * Transparently routes query to reader or writer pool based on query text contents.
   */
  query: async <T extends QueryResult['rows'] = any[]>(
    text: string,
    params?: any[]
  ): Promise<QueryResult<T extends any[] ? T[number] : T>> => {
    const useWriter = isWriteQuery(text);
    const pool = useWriter ? writerPool : readerPool;
    const poolName = useWriter ? 'writer' : 'reader';
    return executeQuery<T>(pool, poolName, text, params);
  },

  /**
   * Acquires a client connection from the writer pool for explicit transactions.
   */
  getClient: async (): Promise<PoolClient> => {
    return writerPool.connect();
  },

  /**
   * Exposes connection pool statistics for diagnostic health endpoints.
   */
  getPoolStats: () => {
    return {
      writer: {
        totalCount: writerPool.totalCount,
        idleCount: writerPool.idleCount,
        waitingCount: writerPool.waitingCount,
      },
      reader: {
        totalCount: readerPool.totalCount,
        idleCount: readerPool.idleCount,
        waitingCount: readerPool.waitingCount,
      },
    };
  },

  /**
   * Helper to execute queries isolated by Tenant ID ( hotel_id )
   * Sets the local transaction variables first.
   */
  tenantQuery: async <T extends QueryResult['rows'] = any[]>(
    hotelId: string,
    text: string,
    params?: any[],
    userId?: string,
    userRole?: string
  ): Promise<QueryResult<T extends any[] ? T[number] : T>> => {
    const client = await writerPool.connect();
    const start = Date.now();
    try {
      await client.query('BEGIN');
      await setTenantSessionConfig(client, hotelId, userId, userRole);
      const res = await client.query(text, params);
      await client.query('COMMIT');

      const duration = Date.now() - start;

      logger.info({
        type: 'db_tenant_query',
        hotel_id: hotelId,
        user_id: userId || null,
        query: text.substring(0, 150),
        durationMs: duration,
        rowCount: res.rowCount,
      }, 'Database tenant query executed');

      if (duration > SLOW_QUERY_THRESHOLD) {
        logger.warn({
          type: 'slow_tenant_query',
          hotel_id: hotelId,
          user_id: userId || null,
          query: text.substring(0, 300),
          durationMs: duration,
          thresholdMs: SLOW_QUERY_THRESHOLD,
          rowCount: res.rowCount,
        }, `[SLOW TENANT QUERY ALERT] Query took ${duration}ms (Threshold: ${SLOW_QUERY_THRESHOLD}ms)`);
      }

      return res;
    } catch (err) {
      await client.query('ROLLBACK');
      logger.error({
        type: 'db_tenant_query_error',
        hotel_id: hotelId,
        user_id: userId || null,
        query: text.substring(0, 300),
        error: err instanceof Error ? err.message : String(err),
      }, `[DB Tenant Query Error] hotel_id: ${hotelId}`);
      throw err;
    } finally {
      client.release();
    }
  },

  /**
   * Helper to execute transaction isolated by Tenant ID ( hotel_id )
   * Sets the local transaction variables first.
   */
  tenantTransaction: async <T>(
    hotelId: string,
    callback: (client: PoolClient) => Promise<T>,
    userId?: string,
    userRole?: string
  ): Promise<T> => {
    const client = await writerPool.connect();
    try {
      await client.query('BEGIN');
      await setTenantSessionConfig(client, hotelId, userId, userRole);
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
};

/**
 * Runs an asynchronous function with retries on transient database errors (deadlocks/timeouts)
 */
export async function runWithRetry<T>(
  fn: () => Promise<T>,
  retries = 3,
  delayMs = 100
): Promise<T> {
  let lastError: any;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      lastError = err;
      const isTransient =
        err.message?.includes('deadlock') ||
        err.code === '40P01' || // pg deadlock code
        err.message?.includes('timeout') ||
        err.message?.includes('connection');
      if (!isTransient || attempt === retries) {
        throw err;
      }
      const jitter = Math.random() * 50;
      const backoff = delayMs * Math.pow(2, attempt - 1) + jitter;
      await new Promise((resolve) => setTimeout(resolve, backoff));
    }
  }
  throw lastError;
}

export async function closePools(): Promise<void> {
  logger.info('Closing database pools...');
  await writerPool.end();
  if (readerPool !== writerPool) {
    await readerPool.end();
  }
  logger.info('Database pools closed successfully.');
}

