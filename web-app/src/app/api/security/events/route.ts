import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/route';
import { db } from '@/lib/db/client';
import { logSecurityEvent, writeAuditLog } from '@/lib/security/audit';

/**
 * GET /api/security/events
 * Lists security events filtered by severity, resolution status, or hotel context.
 * Role requirement: Hotel Admin or Super Admin
 */
export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { role, hotel_id: userHotelId, id: userId } = session.user as any;

    if (role !== 'Hotel Admin' && role !== 'Super Admin') {
      const ipAddress = req.headers.get('x-forwarded-for') || '127.0.0.1';
      logSecurityEvent(
        userHotelId || null,
        userId || null,
        'permission_denial',
        'high',
        ipAddress,
        {
          action: 'GET_SECURITY_EVENTS',
          reason: 'Insufficient permissions (Role is not Admin/Super Admin)',
          attempted_role: role
        }
      );
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Parse query params
    const { searchParams } = new URL(req.url);
    const severity = searchParams.get('severity');
    const resolvedStr = searchParams.get('resolved');
    const limitVal = parseInt(searchParams.get('limit') || '50', 10);
    const offsetVal = parseInt(searchParams.get('offset') || '0', 10);
    const hotelFilter = searchParams.get('hotelId');

    const limit = isNaN(limitVal) ? 50 : Math.min(100, Math.max(1, limitVal));
    const offset = isNaN(offsetVal) ? 0 : Math.max(0, offsetVal);

    // Build query conditions
    const queryParts: string[] = [];
    const params: any[] = [];

    // Tenant boundary
    if (role === 'Super Admin') {
      if (hotelFilter) {
        params.push(hotelFilter);
        queryParts.push(`hotel_id = $${params.length}`);
      }
    } else {
      // Hotel Admin is bound to their hotel_id
      params.push(userHotelId);
      queryParts.push(`hotel_id = $${params.length}`);
    }

    // Severity filter
    if (severity && ['low', 'medium', 'high', 'critical'].includes(severity)) {
      params.push(severity);
      queryParts.push(`severity = $${params.length}`);
    }

    // Resolution status filter
    if (resolvedStr !== null) {
      const resolved = resolvedStr === 'true';
      params.push(resolved);
      queryParts.push(`resolved = $${params.length}`);
    }

    const whereClause = queryParts.length > 0 ? `WHERE ${queryParts.join(' AND ')}` : '';
    
    // Sort and limit parameters
    params.push(limit);
    const limitPlaceholder = `$${params.length}`;
    params.push(offset);
    const offsetPlaceholder = `$${params.length}`;

    const eventsQuery = `
      SELECT id, hotel_id, user_id, event_type, severity, ip_address, details, resolved, resolved_at, resolved_by, created_at
      FROM security_events
      ${whereClause}
      ORDER BY created_at DESC
      LIMIT ${limitPlaceholder} OFFSET ${offsetPlaceholder}
    `;

    // Query count for pagination metadata
    const countQuery = `
      SELECT COUNT(*)::integer as total
      FROM security_events
      ${whereClause}
    `;

    const client = await db.getClient();
    let rows: any[] = [];
    let total = 0;
    try {
      await client.query('BEGIN');
      if (role !== 'Super Admin') {
        await client.query("SELECT set_config('app.current_hotel_id', $1, true)", [userHotelId]);
      } else if (hotelFilter) {
        await client.query("SELECT set_config('app.current_hotel_id', $1, true)", [hotelFilter]);
      }
      
      const countRes = await client.query(countQuery, params.slice(0, params.length - 2));
      total = countRes.rows[0]?.total || 0;

      const res = await client.query(eventsQuery, params);
      rows = res.rows;
      await client.query('COMMIT');
    } catch (dbErr) {
      await client.query('ROLLBACK');
      throw dbErr;
    } finally {
      client.release();
    }

    return NextResponse.json({
      success: true,
      events: rows,
      pagination: {
        total,
        limit,
        offset
      }
    });
  } catch (err: any) {
    console.error('[GET Security Events Error]:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * POST /api/security/events
 * Marks a security event as resolved.
 * Role requirement: Hotel Admin or Super Admin
 */
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { role, hotel_id: userHotelId, id: userId } = session.user as any;

    if (role !== 'Hotel Admin' && role !== 'Super Admin') {
      const ipAddress = req.headers.get('x-forwarded-for') || '127.0.0.1';
      logSecurityEvent(
        userHotelId || null,
        userId || null,
        'permission_denial',
        'high',
        ipAddress,
        {
          action: 'POST_RESOLVE_SECURITY_EVENT',
          reason: 'Insufficient permissions (Role is not Admin/Super Admin)',
          attempted_role: role
        }
      );
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json();
    const { eventId } = body;

    if (!eventId) {
      return NextResponse.json({ error: 'Missing eventId in request body.' }, { status: 400 });
    }

    const ipAddress = req.headers.get('x-forwarded-for') || '127.0.0.1';

    const client = await db.getClient();
    try {
      await client.query('BEGIN');

      // For RLS and checking existence
      let checkQuery = 'SELECT hotel_id, resolved FROM security_events WHERE id = $1';
      let checkParams = [eventId];
      
      const checkRes = await client.query(checkQuery, checkParams);
      if (checkRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return NextResponse.json({ error: 'Security event not found.' }, { status: 404 });
      }

      const eventRecord = checkRes.rows[0];

      // Enforce tenant boundary
      if (role !== 'Super Admin' && eventRecord.hotel_id !== userHotelId) {
        await client.query('ROLLBACK');
        logSecurityEvent(
          userHotelId,
          userId,
          'permission_denial',
          'critical',
          ipAddress,
          {
            action: 'RESOLVE_SECURITY_EVENT_CROSS_TENANT',
            target_event_id: eventId,
            target_event_hotel_id: eventRecord.hotel_id
          }
        );
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }

      // Mark the event as resolved
      const resolveQuery = `
        UPDATE security_events
        SET resolved = TRUE, resolved_at = CURRENT_TIMESTAMP, resolved_by = $1
        WHERE id = $2
      `;
      await client.query(resolveQuery, [userId, eventId]);

      writeAuditLog(
        userId,
        eventRecord.hotel_id || userHotelId,
        'resolve_security_event',
        'security_events',
        eventId,
        null,
        ipAddress,
        null,
        {
          resolved_by: userId
        }
      );

      await client.query('COMMIT');
      return NextResponse.json({ success: true, message: 'Security event resolved successfully.' });
    } catch (innerErr) {
      await client.query('ROLLBACK');
      throw innerErr;
    } finally {
      client.release();
    }
  } catch (err: any) {
    console.error('[POST Resolve Security Event Error]:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
