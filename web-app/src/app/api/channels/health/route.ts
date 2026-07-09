import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { getAdapter } from '@/lib/channel-manager/adapters';
import { decryptCredentials } from '@/lib/channel-manager/utils';
import type { ChannelProvider } from '@/lib/channel-manager/types';

/**
 * GET: Verifies connectivity, latency, and operational health of all active channel providers.
 */
export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId } = session.user as any;

    const query = `
      SELECT 
        c.provider,
        c.is_active,
        c.property_id,
        c.last_sync_at,
        c.sync_status,
        c.sync_error,
        c.credentials,
        (SELECT COUNT(*)::integer FROM channel_sync_jobs WHERE hotel_id = $1 AND provider = c.provider AND status = 'queued') AS queue_size,
        (SELECT COUNT(*)::integer FROM channel_sync_jobs WHERE hotel_id = $1 AND provider = c.provider AND status = 'completed') AS success_count,
        (SELECT COUNT(*)::integer FROM channel_sync_jobs WHERE hotel_id = $1 AND provider = c.provider AND status = 'failed') AS fail_count,
        (SELECT COUNT(*)::integer FROM channel_logs WHERE hotel_id = $1 AND provider = c.provider AND severity IN ('error', 'critical')) AS error_count
      FROM channel_connections c
      WHERE c.hotel_id = $1
      ORDER BY c.provider ASC
    `;
    const result = await db.tenantQuery(hotelId, query, [hotelId]);

    const healthStatusList = [];

    for (const row of result.rows) {
      const provider = row.provider as ChannelProvider;
      let healthy = false;
      let latencyMs = 0;
      let checkError = '';

      if (row.is_active) {
        try {
          const adapter = getAdapter(provider);
          
          // Decrypt credentials to execute healthCheck
          const decryptedCreds = decryptCredentials(row.credentials);
          const decryptedConnection = {
            ...row,
            credentials: decryptedCreds,
            api_endpoint: decryptedCreds.api_endpoint || decryptedCreds.endpoint || row.config?.api_endpoint,
            api_key: decryptedCreds.api_key || decryptedCreds.key,
            api_secret: decryptedCreds.api_secret || decryptedCreds.secret,
          };
          if (!decryptedConnection.property_id) {
            decryptedConnection.property_id = decryptedCreds.property_id || decryptedCreds.hotel_id || decryptedCreds.hotel_code || decryptedCreds.site_id || null;
          }
          
          const start = Date.now();
          const check = await adapter.healthCheck(decryptedConnection);
          latencyMs = Date.now() - start;
          
          healthy = check.healthy;
          if (check.error) checkError = check.error;
        } catch (err: any) {
          healthy = false;
          checkError = err.message || 'Health check error';
        }
      }

      const totalSyncJobs = row.success_count + row.fail_count;
      const successRate = totalSyncJobs > 0 
        ? Math.round((row.success_count / totalSyncJobs) * 100) 
        : 100;

      healthStatusList.push({
        provider,
        is_active: row.is_active,
        property_id: row.property_id,
        last_sync_at: row.last_sync_at,
        sync_status: row.sync_status,
        sync_error: row.sync_error || checkError || null,
        queue_size: row.queue_size,
        success_rate: successRate,
        error_count: row.error_count,
        healthy,
        latency_ms: healthy ? latencyMs : 0
      });
    }

    return NextResponse.json({
      success: true,
      channels: healthStatusList
    });

  } catch (error: any) {
    console.error('[GET Channel Health Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
