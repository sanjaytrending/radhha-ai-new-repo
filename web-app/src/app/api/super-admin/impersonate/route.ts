import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { writeAuditLog } from '@/lib/security/audit';

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { role, id: userId } = session.user as any;
    const isSuperAdmin = role === 'Super Admin';
    const isImpersonating = (session.user as any).impersonated === true;

    const body = await req.json().catch(() => ({}));
    const { action, hotelId, reason = 'Impersonation request' } = body;

    const ipAddress = req.headers.get('x-forwarded-for') || '127.0.0.1';
    const userAgent = req.headers.get('user-agent') || 'Unknown';

    if (action === 'impersonate') {
      if (!isSuperAdmin) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }

      if (!hotelId) {
        return NextResponse.json({ error: 'Missing hotelId' }, { status: 400 });
      }

      // Check hotel
      const hotelRes = await db.query('SELECT name FROM hotels WHERE id = $1', [hotelId]);
      if (!hotelRes.rowCount || hotelRes.rowCount === 0) {
        return NextResponse.json({ error: 'Hotel not found' }, { status: 404 });
      }
      const hotel = hotelRes.rows[0];

      // Find the target admin user for that hotel
      const userRes = await db.query(
        `SELECT id, name, email FROM users 
         WHERE hotel_id = $1 AND role = 'Hotel Admin' 
         ORDER BY created_at ASC LIMIT 1`,
        [hotelId]
      );

      if (!userRes.rowCount || userRes.rowCount === 0) {
        return NextResponse.json({ error: 'No administrator user found for this hotel' }, { status: 404 });
      }

      const targetUser = userRes.rows[0];

      // Deactivate any active impersonation sessions for this admin first
      await db.query(
        `UPDATE impersonation_sessions 
         SET active = false 
         WHERE impersonator_id = $1 AND active = true`,
        [userId]
      );

      // Create new impersonation session record (expires in 2 hours)
      const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000);
      const impRes = await db.query(
        `INSERT INTO impersonation_sessions (impersonator_id, target_user_id, hotel_id, reason, expires_at, active)
         VALUES ($1, $2, $3, $4, $5, true)
         RETURNING id`,
        [userId, targetUser.id, hotelId, reason, expiresAt]
      );

      writeAuditLog(
        userId,
        hotelId,
        'start_impersonate',
        'impersonation_sessions',
        impRes.rows[0].id,
        null,
        ipAddress,
        userAgent,
        { reason, targetUserId: targetUser.id, targetUserEmail: targetUser.email, targetHotelName: hotel.name }
      );

      return NextResponse.json({
        success: true,
        targetUserId: targetUser.id,
        hotelName: hotel.name
      });
    } 
    
    else if (action === 'exit_impersonate') {
      // Exit impersonation session (valid for either Super Admin or current impersonator context)
      const activeImpersonatorId = (session.user as any).impersonator_id || userId;
      const targetHotelId = (session.user as any).hotel_id || hotelId;

      await db.query(
        `UPDATE impersonation_sessions 
         SET active = false 
         WHERE impersonator_id = $1 AND active = true`,
        [activeImpersonatorId]
      );

      if (targetHotelId) {
        writeAuditLog(
          activeImpersonatorId,
          targetHotelId,
          'exit_impersonate',
          'impersonation_sessions',
          activeImpersonatorId,
          null,
          ipAddress,
          userAgent,
          { reason: 'User requested exit' }
        );
      }

      return NextResponse.json({ success: true });
    } 
    
    else {
      return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
    }
  } catch (error: any) {
    console.error('[POST Impersonation Error]:', error.message);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
