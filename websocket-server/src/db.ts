import { Pool } from 'pg';

const connectionString = process.env.DATABASE_URL;
const isLocalDb = !connectionString || connectionString.includes('localhost') || connectionString.includes('127.0.0.1');

export const dbPool = connectionString
  ? new Pool({
      connectionString,
      max: parseInt(process.env.DB_POOL_MAX || '10', 10),
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
      ssl: isLocalDb ? false : { rejectUnauthorized: false }
    })
  : null;

export async function verifyConversationOwnership(conversationId: string | undefined | null, expectedHotelId: string | undefined | null): Promise<boolean> {
  // Fail closed if required parameters are missing or empty
  if (!conversationId || !expectedHotelId || typeof conversationId !== 'string' || typeof expectedHotelId !== 'string') {
    return false;
  }
  if (!dbPool) {
    return false;
  }
  try {
    const res = await dbPool.query(
      'SELECT 1 FROM conversations WHERE id = $1 AND hotel_id = $2 LIMIT 1',
      [conversationId, expectedHotelId]
    );
    return (res.rowCount ?? 0) > 0;
  } catch (err) {
    console.error('[WS DB Verification Error]: Fail closed on exception:', err instanceof Error ? err.message : err);
    return false;
  }
}
