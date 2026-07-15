import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { superAdminAuthOptions } from '@/lib/auth-super-admin';
import { db } from '@/lib/db/client';
import { writeAuditLog } from '@/lib/security/audit';
import jwt from 'jsonwebtoken';

/**
 * Impersonation API — Redesigned for Authentication Isolation
 * 
 * In the new architecture, impersonation does NOT mutate the Super Admin JWT.
 * Instead:
 *   - 'impersonate' → creates a signed impersonation JWT returned to the client,
 *     which the client sets as a `hotel.session-token` cookie via the response.
 *     The Super Admin's `sa.session-token` cookie is NEVER touched.
 *   - 'exit_impersonate' → deactivates the impersonation session in the DB.
 *     The client clears the `hotel.session-token` cookie.
 */
export async function POST(req: Request) {
  try {
    const session = await getServerSession(superAdminAuthOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { role, id: userId } = session.user as any;
    if (role !== 'Super Admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const { action, hotelId, reason = 'Impersonation request', readOnly = true } = body;

    const ipAddress = req.headers.get('x-forwarded-for') || '127.0.0.1';
    const userAgent = req.headers.get('user-agent') || 'Unknown';

    if (action === 'impersonate') {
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
        { reason, targetUserId: targetUser.id, targetUserEmail: targetUser.email, targetHotelName: hotel.name, readOnly }
      );

      // ── Create an impersonation JWT for the hotel.session-token cookie ──
      // This JWT will be set as the hotel.session-token cookie by the response,
      // allowing the Super Admin to view the hotel dashboard in the same browser
      // WITHOUT overwriting their sa.session-token.
      const jwtSecret = process.env.NEXTAUTH_SECRET;
      if (!jwtSecret) {
        return NextResponse.json({ error: 'Server configuration error' }, { status: 500 });
      }

      const impersonationToken = jwt.sign(
        {
          id: targetUser.id,
          email: targetUser.email,
          name: targetUser.name,
          role: 'Hotel Admin',
          hotel_id: hotelId,
          impersonated: true,
          impersonator_id: userId,
          impersonated_hotel_name: hotel.name,
          impersonation_mode: readOnly ? 'readonly' : 'readwrite',
        },
        jwtSecret,
        { expiresIn: '2h' }
      );

      // Set the hotel.session-token cookie with the impersonation JWT
      const response = NextResponse.json({
        success: true,
        targetUserId: targetUser.id,
        hotelName: hotel.name,
      });

      const isProduction = process.env.NODE_ENV === 'production';
      response.cookies.set('hotel.session-token', impersonationToken, {
        httpOnly: true,
        secure: isProduction,
        sameSite: 'lax',
        path: '/',
        maxAge: 2 * 60 * 60, // 2 hours
      });

      return response;
    } 
    
    else if (action === 'exit_impersonate') {
      // Deactivate impersonation sessions
      await db.query(
        `UPDATE impersonation_sessions 
         SET active = false 
         WHERE impersonator_id = $1 AND active = true`,
        [userId]
      );

      if (hotelId) {
        writeAuditLog(
          userId,
          hotelId,
          'exit_impersonate',
          'impersonation_sessions',
          userId,
          null,
          ipAddress,
          userAgent,
          { reason: 'User requested exit' }
        );
      }

      // Clear the hotel.session-token cookie (Super Admin cookie stays intact)
      const response = NextResponse.json({ success: true });
      response.cookies.set('hotel.session-token', '', {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 0, // Expire immediately
      });

      return response;
    } 
    
    else {
      return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
    }
  } catch (error: any) {
    console.error('[POST Impersonation Error]:', error.message);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
