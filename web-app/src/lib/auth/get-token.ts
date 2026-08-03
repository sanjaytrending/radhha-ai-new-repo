import { getToken as nextAuthGetToken, JWT } from 'next-auth/jwt';
import { NextRequest } from 'next/server';

/**
 * Centralized JWT token resolver for ALL API routes.
 *
 * NextAuth `getToken()` defaults to looking for `next-auth.session-token`,
 * but our auth config sets custom cookie names:
 *   - Hotel portal: `hotel.session-token` (dev) / `__Host-hotel.session-token` (prod)
 *   - Super Admin:  `sa.session-token`    (dev) / `__Host-sa.session-token`    (prod)
 *
 * Without specifying `cookieName`, every API route that calls
 * `getToken({ req, secret })` returns null → 401 Unauthorized.
 *
 * This helper tries the hotel cookie first, then falls back to the
 * default NextAuth cookie, and finally the super-admin cookie.
 */
export async function getApiToken(req: NextRequest): Promise<JWT | null> {
  const secret = process.env.NEXTAUTH_SECRET;
  const isProd = process.env.NODE_ENV === 'production';
  const prefix = isProd ? '__Host-' : '';

  // 1. Try hotel session cookie (most common)
  let token = await nextAuthGetToken({
    req,
    secret,
    cookieName: `${prefix}hotel.session-token`,
  });
  if (token) return token;

  // 2. Try default NextAuth cookie name (fallback for dev/test)
  token = await nextAuthGetToken({ req, secret });
  if (token) return token;

  // 3. Try super-admin cookie
  token = await nextAuthGetToken({
    req,
    secret,
    cookieName: `${prefix}sa.session-token`,
  });

  return token;
}
