import { getServerSession } from 'next-auth';
import { hotelAuthOptions } from './auth';
import { superAdminAuthOptions } from './auth-super-admin';

/**
 * Radha AI — Centralized Authentication Guards
 * 
 * These helpers ensure API routes use the correct NextAuth instance
 * for their portal context. This prevents cross-portal session leakage.
 */

export interface SuperAdminSession {
  user: {
    id: string;
    email: string;
    role: 'Super Admin';
  };
}

export interface HotelSession {
  user: {
    id: string;
    email: string;
    role: string;
    hotel_id: string;
    sessionToken?: string;
  };
}

/**
 * Validates that the request has an active Super Admin session.
 * Uses the super-admin NextAuth instance (sa.* cookies).
 * 
 * Usage in /api/super-admin/* routes:
 * ```
 * const session = await requireSuperAdmin();
 * if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
 * ```
 */
export async function requireSuperAdmin(): Promise<SuperAdminSession | null> {
  const session = await getServerSession(superAdminAuthOptions);
  
  if (!session?.user) {
    return null;
  }

  const role = (session.user as any).role;
  const aud = (session.user as any).aud;
  if (role !== 'Super Admin' || (aud && aud !== 'radha-ai-super-admin-portal')) {
    return null;
  }

  return {
    user: {
      id: (session.user as any).id,
      email: session.user.email!,
      role: 'Super Admin',
    },
  };
}

/**
 * Validates that the request has an active Hotel tenant session.
 * Uses the hotel NextAuth instance (hotel.* cookies).
 * Ensures the session has a valid hotel_id (tenant context).
 * 
 * Usage in /api/* tenant routes:
 * ```
 * const session = await requireTenantUser();
 * if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
 * const { hotel_id, role } = session.user;
 * ```
 */
export async function requireTenantUser(): Promise<HotelSession | null> {
  const session = await getServerSession(hotelAuthOptions);
  
  if (!session?.user) {
    return null;
  }

  const hotelId = (session.user as any).hotel_id;
  const role = (session.user as any).role;

  // Reject if no hotel_id (e.g. Super Admin should not appear here)
  if (!hotelId) {
    return null;
  }

  // Reject Super Admin role from hotel portal
  const aud = (session.user as any).aud;
  if (role === 'Super Admin' || (aud && aud !== 'radha-ai-hotel-portal')) {
    return null;
  }

  return {
    user: {
      id: (session.user as any).id,
      email: session.user.email!,
      role,
      hotel_id: hotelId,
      sessionToken: (session.user as any).sessionToken,
    },
  };
}

/**
 * Returns whichever session is active (super-admin or hotel).
 * Useful for shared endpoints that need to know who is calling.
 * Tries super-admin first, then hotel.
 */
export async function requireAnyAuthenticated(): Promise<{
  portal: 'super-admin' | 'hotel';
  user: {
    id: string;
    email: string;
    role: string;
    hotel_id?: string;
  };
} | null> {
  // Try Super Admin first
  const saSession = await requireSuperAdmin();
  if (saSession) {
    return {
      portal: 'super-admin',
      user: saSession.user,
    };
  }

  // Try Hotel
  const hotelSession = await requireTenantUser();
  if (hotelSession) {
    return {
      portal: 'hotel',
      user: hotelSession.user,
    };
  }

  return null;
}
