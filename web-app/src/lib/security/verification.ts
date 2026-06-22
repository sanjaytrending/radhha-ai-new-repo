import { logSecurityEvent } from './audit';

/**
 * Validates that the logged-in user belongs to the target hotel tenant.
 * Prevents horizontal privilege escalation by throwing if bounds are breached.
 */
export function verifyTenantIsolation(
  session: any,
  targetHotelId: string | null | undefined,
  ipAddress: string = '127.0.0.1'
): void {
  if (!session || !session.user) {
    throw new Error('Unauthorized: No active session context.');
  }

  const userRole = session.user.role;
  const userHotelId = session.user.hotel_id;

  // Super Admins have global permission access
  if (userRole === 'Super Admin') {
    return;
  }

  if (!targetHotelId) {
    // If no target tenant is specified, default to user's registered hotel boundary
    return;
  }

  if (userHotelId !== targetHotelId) {
    logSecurityEvent(
      userHotelId,
      session.user.id,
      'permission_denial',
      'high',
      ipAddress,
      {
        reason: 'Horizontal Privilege Escalation Blocked',
        user_hotel_id: userHotelId,
        target_hotel_id: targetHotelId,
        user_role: userRole
      }
    );
    throw new Error('Forbidden: You do not have permission to access resources under this tenant.');
  }
}
