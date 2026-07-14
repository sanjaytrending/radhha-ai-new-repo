import { db } from '@/lib/db/client';

export type CircuitState = 'closed' | 'open' | 'half_open';

export async function getCircuitState(hotelId: string, circuitName: string): Promise<{ state: CircuitState; canProceed: boolean }> {
  let cb = (await db.tenantQuery<any>(
    hotelId,
    'SELECT * FROM circuit_breaker_states WHERE hotel_id = $1 AND circuit_name = $2',
    [hotelId, circuitName]
  )).rows[0];

  if (!cb) {
    cb = await createCircuitBreaker(hotelId, circuitName);
  }

  if (cb.state === 'open') {
    const elapsed = Date.now() - new Date(cb.last_state_change_at).getTime();
    if (elapsed >= cb.recovery_timeout_ms) {
      await transitionTo(hotelId, circuitName, 'half_open');
      return { state: 'half_open', canProceed: true };
    }
    return { state: 'open', canProceed: false };
  }

  if (cb.state === 'half_open') {
    const recent = await db.tenantQuery<any>(
      hotelId,
      `SELECT COUNT(*) as cnt FROM integration_logs l
       JOIN integration_endpoints e ON e.id = l.endpoint_id
       WHERE e.hotel_id = $1 AND l.created_at > NOW() - INTERVAL '5 minutes' AND l.status = 'success'`,
      [hotelId]
    );
    if (Number(recent.rows[0]?.cnt || 0) >= (cb.half_open_max_requests || 3)) {
      await transitionTo(hotelId, circuitName, 'closed');
    }
  }

  return { state: cb.state, canProceed: true };
}

export async function recordFailure(hotelId: string, circuitName: string): Promise<void> {
  const cb = (await db.tenantQuery<any>(
    hotelId,
    'SELECT * FROM circuit_breaker_states WHERE hotel_id = $1 AND circuit_name = $2',
    [hotelId, circuitName]
  )).rows[0];

  if (!cb) return;

  await db.tenantQuery(
    hotelId,
    'UPDATE circuit_breaker_states SET failure_count = failure_count + 1, last_failure_at = NOW(), updated_at = NOW() WHERE id = $1',
    [cb.id]
  );

  const newCount = cb.failure_count + 1;
  const threshold = cb.threshold || 5;

  if (cb.state === 'closed' && newCount >= threshold) {
    await transitionTo(hotelId, circuitName, 'open');
  } else if (cb.state === 'half_open') {
    await transitionTo(hotelId, circuitName, 'open');
  }
}

export async function recordSuccess(hotelId: string, circuitName: string): Promise<void> {
  const cb = (await db.tenantQuery<any>(
    hotelId,
    'SELECT * FROM circuit_breaker_states WHERE hotel_id = $1 AND circuit_name = $2',
    [hotelId, circuitName]
  )).rows[0];

  if (!cb) return;

  await db.tenantQuery(
    hotelId,
    'UPDATE circuit_breaker_states SET success_count = success_count + 1, last_success_at = NOW(), failure_count = 0, updated_at = NOW() WHERE id = $1',
    [cb.id]
  );
}

export async function getCircuitBreakers(hotelId: string): Promise<any[]> {
  const result = await db.tenantQuery<any>(hotelId, 'SELECT * FROM circuit_breaker_states WHERE hotel_id = $1 ORDER BY updated_at DESC', [hotelId]);
  return result.rows;
}

async function createCircuitBreaker(hotelId: string, circuitName: string): Promise<any> {
  const result = await db.tenantQuery<any>(
    hotelId,
    `INSERT INTO circuit_breaker_states (hotel_id, circuit_name) VALUES ($1, $2) RETURNING *`,
    [hotelId, circuitName]
  );
  return result.rows[0];
}

async function transitionTo(hotelId: string, circuitName: string, newState: CircuitState): Promise<void> {
  await db.tenantQuery(
    hotelId,
    "UPDATE circuit_breaker_states SET state = $1, last_state_change_at = NOW(), failure_count = 0, success_count = 0, updated_at = NOW() WHERE hotel_id = $2 AND circuit_name = $3",
    [newState, hotelId, circuitName]
  );
}
