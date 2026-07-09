import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { encryptCredentials, decryptCredentials, encryptWebhookSecret } from '@/lib/channel-manager/utils';
import { getProviderDefinition, isValidProvider } from '@/lib/channel-manager/providers';

/**
 * GET: Lists all channel connections for the authenticated hotel.
 */
export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId } = session.user as any;

    const query = `
      SELECT id, provider, is_active, property_id, last_sync_at, sync_status, sync_error, commission_rate, credentials, config, created_at, updated_at
      FROM channel_connections
      WHERE hotel_id = $1
      ORDER BY provider ASC
    `;
    const result = await db.tenantQuery(hotelId, query, [hotelId]);

    const syncJobsQuery = `
      SELECT id, provider, sync_type, status, payload, result, attempts, max_attempts, next_retry_at, started_at, completed_at, duration_ms, created_at
      FROM channel_sync_jobs
      WHERE hotel_id = $1
      ORDER BY created_at DESC
      LIMIT 100
    `;
    const syncJobsResult = await db.tenantQuery(hotelId, syncJobsQuery, [hotelId]);

    const logsQuery = `
      SELECT l.id, l.provider, l.event_type, l.severity, l.message, l.channel_booking_id, l.sync_job_id, l.created_at, l.ip_address
      FROM channel_logs l
      WHERE l.hotel_id = $1
      ORDER BY l.created_at DESC
      LIMIT 100
    `;
    const logsResult = await db.tenantQuery(hotelId, logsQuery, [hotelId]);

    // Compute stats metrics for dashboard KPIs
    const metricsQuery = `
      SELECT 
        COUNT(*)::integer AS total_jobs,
        COUNT(*)::integer FILTER (WHERE status IN ('queued', 'processing')) AS queue_length,
        COUNT(*)::integer FILTER (WHERE status = 'queued') AS pending_jobs,
        COUNT(*)::integer FILTER (WHERE status = 'processing') AS running_jobs,
        COUNT(*)::integer FILTER (WHERE status = 'completed') AS completed_jobs,
        COUNT(*)::integer FILTER (WHERE status = 'failed') AS failed_jobs,
        COUNT(*)::integer FILTER (WHERE status = 'dead_letter') AS dead_letter_jobs,
        COALESCE(AVG(duration_ms), 0)::integer FILTER (WHERE status = 'completed') AS avg_sync_time,
        COALESCE(SUM(attempts), 0)::integer AS total_retries,
        COALESCE(AVG(EXTRACT(EPOCH FROM (started_at - created_at)) * 1000), 0)::integer FILTER (WHERE started_at IS NOT NULL) AS avg_wait_time,
        (SELECT COUNT(*)::integer FROM channel_logs WHERE hotel_id = $1 AND message LIKE '%replay attempt%') AS replay_count
      FROM channel_sync_jobs
      WHERE hotel_id = $1
    `;
    const metricsResult = await db.tenantQuery(hotelId, metricsQuery, [hotelId]);
    const m = metricsResult.rows[0] || {};
    
    const totalProcessed = (m.completed_jobs || 0) + (m.failed_jobs || 0) + (m.dead_letter_jobs || 0);
    const successPercent = totalProcessed > 0 
      ? Math.round(((m.completed_jobs || 0) / totalProcessed) * 100)
      : 100;
      
    const metrics = {
      queueLength: m.queue_length || 0,
      pendingJobs: m.pending_jobs || 0,
      runningJobs: m.running_jobs || 0,
      completedJobs: m.completed_jobs || 0,
      failedJobs: m.failed_jobs || 0,
      deadLetterJobs: m.dead_letter_jobs || 0,
      avgSyncTimeMs: m.avg_sync_time || 0,
      successPercent,
      retryCount: m.total_retries || 0,
      replayCount: m.replay_count || 0,
      avgQueueWaitTimeMs: m.avg_wait_time || 0
    };

    // Decrypt credentials and webhook secrets before sending to front-end?
    // Mask them
    const sanitizedConnections = result.rows.map((row: any) => {
      const decryptedCreds = decryptCredentials(row.credentials);
      const maskedCredentials: Record<string, string | boolean> = {};
      
      for (const key of Object.keys(decryptedCreds)) {
        maskedCredentials[key] = decryptedCreds[key] ? '••••••••' : '';
      }

      return {
        ...row,
        credentials: maskedCredentials,
        has_webhook_secret: !!row.webhook_secret,
        webhook_secret: row.webhook_secret ? '••••••••' : '',
      };
    });

    return NextResponse.json({
      success: true,
      connections: sanitizedConnections,
      syncJobs: syncJobsResult.rows,
      logs: logsResult.rows,
      metrics,
    });
  } catch (error: any) {
    console.error('[GET Channel Connections Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * POST: Create or Update a channel connection.
 */
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId } = session.user as any;
    const body = await req.json();

    const { provider, is_active, credentials, property_id, webhook_secret, commission_rate, config } = body;

    if (!provider || !isValidProvider(provider)) {
      return NextResponse.json({ error: 'Invalid provider code' }, { status: 400 });
    }

    // Validate credentials against required credentials
    const def = getProviderDefinition(provider);
    const required = def.requiredCredentials;
    
    // Check if we are updating an existing connection to load existing encrypted credentials
    const existingRes = await db.tenantQuery(
      hotelId,
      'SELECT credentials, webhook_secret FROM channel_connections WHERE hotel_id = $1 AND provider = $2 LIMIT 1',
      [hotelId, provider]
    );

    let finalCredentials = { ...credentials };
    let finalWebhookSecret = webhook_secret;

    if (existingRes.rows && existingRes.rows.length > 0) {
      const existing = existingRes.rows[0];
      const existingDecrypted = decryptCredentials(existing.credentials);
      
      // Merge: if a key is passed as '••••••••', keep the existing value!
      for (const key of required) {
        if (finalCredentials[key] === '••••••••') {
          finalCredentials[key] = existingDecrypted[key];
        }
      }

      if (finalWebhookSecret === '••••••••') {
        finalWebhookSecret = existing.webhook_secret; // Keep existing encrypted secret
      } else if (finalWebhookSecret) {
        finalWebhookSecret = encryptWebhookSecret(finalWebhookSecret);
      }
    } else {
      // Validate all required keys are present for new connections
      for (const key of required) {
        if (!finalCredentials[key]) {
          return NextResponse.json({ error: `Missing required credential key: ${key}` }, { status: 400 });
        }
      }

      if (finalWebhookSecret) {
        finalWebhookSecret = encryptWebhookSecret(finalWebhookSecret);
      }
    }

    // 1. Validation: Validate all required keys are present after merge
    for (const key of required) {
      if (!finalCredentials[key]) {
        return NextResponse.json({ error: `Missing required credential key: ${key}` }, { status: 400 });
      }
    }

    // 2. Format Validation: URL format verification
    const urlRegex = /^(https?:\/\/)?([\da-z.-]+)\.([a-z.]{2,6})([\/\w .-]*)*\/?$/i;
    for (const key of Object.keys(finalCredentials)) {
      if (key.toLowerCase().includes('url') || key.toLowerCase().includes('endpoint')) {
        const urlVal = finalCredentials[key];
        if (urlVal && !urlRegex.test(urlVal)) {
          return NextResponse.json({ error: `Invalid URL format for key: ${key}` }, { status: 400 });
        }
      }
    }

    // 3. Format Validation: Email format verification
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    for (const key of Object.keys(finalCredentials)) {
      if (key.toLowerCase().includes('email') || (key.toLowerCase().includes('username') && String(finalCredentials[key]).includes('@'))) {
        const emailVal = finalCredentials[key];
        if (emailVal && !emailRegex.test(emailVal)) {
          return NextResponse.json({ error: `Invalid email format for key: ${key}` }, { status: 400 });
        }
      }
    }

    // 4. API Key Length Validation: >= 16 characters for key/secret/token
    for (const key of Object.keys(finalCredentials)) {
      if (key.toLowerCase().includes('key') || key.toLowerCase().includes('secret') || key.toLowerCase().includes('token') || key.toLowerCase().includes('password')) {
        const keyVal = finalCredentials[key];
        if (keyVal && keyVal.length < 16 && keyVal !== '••••••••') {
          return NextResponse.json({ error: `Security warning: credential field '${key}' must be at least 16 characters long.` }, { status: 400 });
        }
      }
    }

    // 5. Duplicate property ID check: unique per provider across all hotels
    if (property_id) {
      const dupPropertyRes = await db.query(
        'SELECT hotel_id FROM channel_connections WHERE provider = $1 AND property_id = $2 AND hotel_id != $3 LIMIT 1',
        [provider, String(property_id), hotelId]
      );
      if (dupPropertyRes.rows && dupPropertyRes.rows.length > 0) {
        return NextResponse.json({ error: `The property ID '${property_id}' is already connected to another hotel connection.` }, { status: 400 });
      }
    }

    // 6. Duplicate account check: unique username/client_id across all hotels
    const credentialKeysToCheck = ['username', 'client_id', 'api_key'];
    for (const key of credentialKeysToCheck) {
      const credVal = finalCredentials[key];
      if (credVal && credVal !== '••••••••') {
        const allConnRes = await db.query(
          'SELECT hotel_id, credentials FROM channel_connections WHERE provider = $1 AND hotel_id != $2',
          [provider, hotelId]
        );
        if (allConnRes.rows) {
          for (const row of allConnRes.rows) {
            const rowDecrypted = decryptCredentials(row.credentials);
            if (rowDecrypted[key] === credVal) {
              return NextResponse.json({ error: `The account identifier '${credVal}' is already linked to another hotel connection.` }, { status: 400 });
            }
          }
        }
      }
    }

    // Encrypt credentials
    const encryptedCreds = encryptCredentials(finalCredentials);

    const query = `
      INSERT INTO channel_connections (
        hotel_id, provider, is_active, credentials, property_id, webhook_secret, commission_rate, config, updated_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CURRENT_TIMESTAMP)
      ON CONFLICT (hotel_id, provider) 
      DO UPDATE SET 
        is_active = EXCLUDED.is_active,
        credentials = EXCLUDED.credentials,
        property_id = EXCLUDED.property_id,
        webhook_secret = COALESCE(EXCLUDED.webhook_secret, channel_connections.webhook_secret),
        commission_rate = EXCLUDED.commission_rate,
        config = EXCLUDED.config,
        updated_at = CURRENT_TIMESTAMP
      RETURNING id, provider, is_active, property_id, commission_rate
    `;

    const result = await db.tenantQuery(hotelId, query, [
      hotelId,
      provider,
      is_active ?? false,
      JSON.stringify(encryptedCreds),
      property_id || null,
      finalWebhookSecret || null,
      commission_rate || 0.00,
      JSON.stringify(config || {}),
    ]);

    return NextResponse.json({
      success: true,
      connection: result.rows[0],
    });
  } catch (error: any) {
    console.error('[POST Channel Connection Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * DELETE: Deletes a channel connection.
 */
export async function DELETE(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId } = session.user as any;
    const { searchParams } = new URL(req.url);
    const provider = searchParams.get('provider');

    if (!provider || !isValidProvider(provider)) {
      return NextResponse.json({ error: 'Invalid provider parameter' }, { status: 400 });
    }

    const query = `
      DELETE FROM channel_connections 
      WHERE hotel_id = $1 AND provider = $2
      RETURNING id
    `;
    const result = await db.tenantQuery(hotelId, query, [hotelId, provider]);

    if (!result.rows || result.rows.length === 0) {
      return NextResponse.json({ error: 'Connection not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      message: `Successfully disconnected provider ${provider}`,
    });
  } catch (error: any) {
    console.error('[DELETE Channel Connection Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
