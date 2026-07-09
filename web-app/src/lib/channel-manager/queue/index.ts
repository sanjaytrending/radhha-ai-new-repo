/**
 * Radha AI — Channel Manager Outbound Sync Queue
 * Enqueues and processes outbound sync jobs to OTA APIs with transactional locking.
 */

import { db } from '../../db/client';
import { getAdapter } from '../adapters';
import { decryptCredentials } from '../utils';
import type { ChannelSyncJob, SyncType, ChannelProvider } from '../types';
import { getChildLogger } from '../../logger';
import { writeAuditLog } from '../../security/audit';

const logger = getChildLogger('channel-sync-queue');

/**
 * Enqueues an outbound sync job in the database.
 */
export async function enqueueSyncJob(
  hotelId: string,
  provider: ChannelProvider,
  syncType: SyncType,
  payload: any
): Promise<string> {
  const query = `
    INSERT INTO channel_sync_jobs (hotel_id, provider, sync_type, payload, status)
    VALUES ($1, $2, $3, $4, 'queued')
    RETURNING id
  `;
  const result = await db.tenantQuery(hotelId, query, [
    hotelId,
    provider,
    syncType,
    JSON.stringify(payload),
  ]);

  const jobId = result.rows[0].id;
  logger.info({ jobId, provider, syncType, hotelId }, 'Queued channel sync job');

  // Trigger sync processor asynchronously
  triggerSyncProcessor().catch((err) => {
    logger.error({ err, jobId, provider }, 'Failed to trigger sync processor');
  });

  return jobId;
}

let isSyncProcessorRunning = false;

/**
 * Triggers the background sync queue processor.
 */
export async function triggerSyncProcessor(): Promise<void> {
  if (isSyncProcessorRunning) return;
  if (process.env.NEXT_RUNTIME === 'edge') return;

  isSyncProcessorRunning = true;
  
  setTimeout(async () => {
    try {
      await processPendingSyncJobs();
    } catch (err) {
      logger.error({ err }, 'Exception in processPendingSyncJobs loop');
    } finally {
      isSyncProcessorRunning = false;
    }
  }, 50);
}

/**
 * Processes pending sync jobs using pessimistic database-level locked updates.
 */
async function processPendingSyncJobs(): Promise<void> {
  const pgClient = await db.getClient();
  
  try {
    // 1. Fetch next queued job and mark as processing in a locked update
    await pgClient.query('BEGIN');
    const fetchQuery = 'SELECT * FROM fetch_next_channel_sync_job() LIMIT 1';
    const fetchRes = await pgClient.query(fetchQuery);

    if (fetchRes.rowCount === 0) {
      await pgClient.query('COMMIT');
      return; // No pending jobs
    }

    const job = fetchRes.rows[0] as ChannelSyncJob;

    // 2. Set dynamic tenant context for RLS checks on subsequent queries
    await pgClient.query("SELECT set_config('app.current_hotel_id', $1, true)", [job.hotel_id]);
    await pgClient.query('COMMIT');

    const start = Date.now();
    let success = false;
    let errorMessage = '';
    let resultPayload: Record<string, any> = { success: false };

    try {
      logger.info({ jobId: job.id, provider: job.provider, syncType: job.sync_type }, 'Executing sync job');
      
      // 3. Get connection and decrypt credentials
      const connRes = await db.tenantQuery(
        job.hotel_id,
        'SELECT * FROM channel_connections WHERE hotel_id = $1 AND provider = $2 AND is_active = TRUE LIMIT 1',
        [job.hotel_id, job.provider]
      );

      if (connRes.rowCount === 0) {
        throw new Error(`Active connection not found for provider ${job.provider}`);
      }

      const connection = connRes.rows[0];
      connection.credentials = decryptCredentials(connection.credentials);

      // Set API endpoint and auth fields from decrypted credentials
      connection.api_endpoint = connection.credentials.api_endpoint || connection.credentials.endpoint || connection.config?.api_endpoint;
      connection.api_key = connection.credentials.api_key || connection.credentials.key;
      connection.api_secret = connection.credentials.api_secret || connection.credentials.secret;
      // Also support property_id from credentials if not set directly
      if (!connection.property_id) {
        connection.property_id = connection.credentials.property_id || connection.credentials.hotel_id || connection.credentials.hotel_code || connection.credentials.site_id || null;
      }

      // 4. Get adapter and call API push
      const adapter = getAdapter(job.provider);
      const payload = job.payload.updates || job.payload;

      switch (job.sync_type) {
        case 'availability':
          await adapter.pushAvailability(connection, payload);
          break;
        case 'rates':
          await adapter.pushRates(connection, payload);
          break;
        case 'restrictions':
          await adapter.pushRestrictions(connection, payload);
          break;
        case 'inventory':
          // Allotment updates
          await adapter.pushAvailability(connection, payload);
          break;
        case 'full':
          // Push both availability, rates and restrictions
          if (payload.availability) await adapter.pushAvailability(connection, payload.availability);
          if (payload.rates) await adapter.pushRates(connection, payload.rates);
          if (payload.restrictions) await adapter.pushRestrictions(connection, payload.restrictions);
          break;
        default:
          throw new Error(`Unsupported sync type: ${job.sync_type}`);
      }

      success = true;
      resultPayload = { success: true, timestamp: new Date().toISOString() };
    } catch (err: any) {
      errorMessage = err instanceof Error ? err.message : String(err);
      resultPayload = { error: errorMessage, timestamp: new Date().toISOString() };
      logger.error({ err, jobId: job.id }, 'Outbound channel sync execution failed');
    }

    const durationMs = Date.now() - start;

    // 5. Update job status and audit log
    if (success) {
      await db.tenantQuery(
        job.hotel_id,
        `UPDATE channel_sync_jobs 
         SET status = 'completed', result = $1, completed_at = CURRENT_TIMESTAMP, duration_ms = $2, updated_at = CURRENT_TIMESTAMP
         WHERE id = $3`,
        [JSON.stringify(resultPayload), durationMs, job.id]
      );

      // Log to channel_logs
      await db.tenantQuery(
        job.hotel_id,
        `INSERT INTO channel_logs (hotel_id, provider, event_type, severity, message, sync_job_id, response_data)
         VALUES ($1, $2, 'sync_completed', 'info', $3, $4, $5)`,
        [
          job.hotel_id,
          job.provider,
          `Sync job completed successfully: ${job.sync_type}`,
          job.id,
          JSON.stringify(resultPayload)
        ]
      );
    } else {
      const isFinalAttempt = job.attempts >= job.max_attempts;
      const nextRetryAt = isFinalAttempt
        ? null
        : new Date(Date.now() + 10000 * Math.pow(2, job.attempts)); // Exponential backoff: 10s, 20s, 40s...
      
      const newStatus = isFinalAttempt ? 'dead_letter' : 'failed';

      await db.tenantQuery(
        job.hotel_id,
        `UPDATE channel_sync_jobs 
         SET status = $1, last_error = $2, next_retry_at = $3, duration_ms = $4, updated_at = CURRENT_TIMESTAMP
         WHERE id = $5`,
        [newStatus, errorMessage, nextRetryAt, durationMs, job.id]
      );

      // Log failure to channel_logs
      await db.tenantQuery(
        job.hotel_id,
        `INSERT INTO channel_logs (hotel_id, provider, event_type, severity, message, sync_job_id, response_data)
         VALUES ($1, $2, $3, 'error', $4, $5, $6)`,
        [
          job.hotel_id,
          job.provider,
          isFinalAttempt ? 'dead_letter' : 'sync_failed',
          `Sync job failed (Attempt ${job.attempts}/${job.max_attempts}): ${errorMessage}`,
          job.id,
          JSON.stringify(resultPayload)
        ]
      );

      if (isFinalAttempt) {
        logger.error({ jobId: job.id, hotelId: job.hotel_id }, 'Sync job reached dead letter queue');
        
        const payloadSize = JSON.stringify(job.payload).length;
        const metadata = {
          provider: job.provider,
          sync_type: job.sync_type,
          attempts: job.attempts,
          max_attempts: job.max_attempts,
          duration_ms: durationMs,
          payload_size_bytes: payloadSize,
          error: errorMessage,
          timestamp: new Date().toISOString()
        };

        await db.tenantQuery(
          job.hotel_id,
          `INSERT INTO notifications (hotel_id, type, title, message, entity_type, entity_id, metadata)
           VALUES ($1, 'system_alert', 'Channel Sync DLQ Alert', $2, 'channel_sync_jobs', $3, $4)`,
          [
            job.hotel_id,
            `CRITICAL: Sync job for ${job.provider} (${job.sync_type}) failed permanently after ${job.attempts} attempts. Moved to Dead Letter Queue (DLQ).`,
            job.id,
            JSON.stringify(metadata)
          ]
        );

        writeAuditLog(
          null,
          job.hotel_id,
          'channel_sync_dlq',
          'channel_sync_jobs',
          job.id,
          null,
          null,
          null,
          metadata
        );
      }
    }

    // Keep processing other jobs
    triggerSyncProcessor().catch((err) => {
      logger.error({ err }, 'Error in triggerSyncProcessor chain');
    });

  } catch (dbErr) {
    logger.error({ dbErr }, 'Database error during processPendingSyncJobs transaction');
  } finally {
    pgClient.release();
  }
}
