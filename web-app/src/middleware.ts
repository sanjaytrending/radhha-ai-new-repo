import { NextResponse, type NextRequest } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { verifyOrigin, verifyCsrfToken } from './lib/security/csrf';
import { getClientIp } from './lib/security/proxy';

// Define endpoints matching role access matrices
const MANAGER_ROUTES = ['/api/analytics', '/dashboard/analytics', '/api/settings', '/dashboard/settings'];
const ADMIN_ROUTES = ['/api/whatsapp/accounts', '/dashboard/security'];

// In-memory session validation cache for Edge Runtime (bypasses raw socket driver restrictions)
const sessionCache = new Map<string, { valid: boolean; cachedAt: number }>();

async function getCachedSessionValidity(sessionToken: string): Promise<boolean | null> {
  const cached = sessionCache.get(sessionToken);
  if (!cached) return null;
  // TTL of 5 seconds (5000 ms) to balance security revocation speed and scale capacity
  if (Date.now() - cached.cachedAt > 5000) {
    sessionCache.delete(sessionToken);
    return null;
  }
  return cached.valid;
}

async function setCachedSessionValidity(sessionToken: string, valid: boolean): Promise<void> {
  sessionCache.set(sessionToken, { valid, cachedAt: Date.now() });
}


export async function middleware(req: NextRequest) {
  const nonce = crypto.randomUUID();
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set('x-nonce', nonce);

  const method = req.method;
  const clientIp = getClientIp(req);
  const url = req.nextUrl.clone();
  const pathname = url.pathname;

  // Retrieve decoded NextAuth JWT token
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });

  // 1. Origin verification for state-changing requests
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const origin = req.headers.get('origin');
    const host = req.headers.get('host');
    if (origin && !verifyOrigin(origin, host)) {
      // Log CSRF Origin Violation (synchronous fetch to guarantee audit logging)
      try {
        await fetch(`${url.origin}/api/security/log-event`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-internal-secret': process.env.INTERNAL_API_SECRET || '',
          },
          body: JSON.stringify({
            hotelId: token?.hotel_id || null,
            userId: token?.id || null,
            eventType: 'csrf_violation',
            severity: 'high',
            ipAddress: clientIp,
            details: { reason: 'Origin mismatch', origin, host }
          })
        });
      } catch (err) {
        console.error('[Middleware Security Log Failure]:', err);
      }

      return new NextResponse(
        JSON.stringify({ error: 'CSRF Block: Invalid Origin.' }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // 2. CSRF Token verification for protected state-changing endpoints
    const protectedPrefixes = ['/api/bookings', '/api/payments', '/api/settings', '/api/whatsapp', '/api/users'];
    const isProtected = protectedPrefixes.some((prefix) => pathname.startsWith(prefix));
    
    if (isProtected && !pathname.startsWith('/api/whatsapp/webhook')) {
      const csrfHeader = req.headers.get('x-csrf-token');
      
      if (!token || !csrfHeader || !(await verifyCsrfToken(token.sessionToken as string, csrfHeader))) {
        // Log CSRF Token Violation (synchronous fetch)
        try {
          await fetch(`${url.origin}/api/security/log-event`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-internal-secret': process.env.INTERNAL_API_SECRET || '',
            },
            body: JSON.stringify({
              hotelId: token?.hotel_id || null,
              userId: token?.id || null,
              eventType: 'csrf_violation',
              severity: 'critical',
              ipAddress: clientIp,
              details: { reason: 'CSRF Token mismatch or missing', path: pathname }
            })
          });
        } catch (err) {
          console.error('[Middleware Security Log Failure]:', err);
        }

        return new NextResponse(
          JSON.stringify({ error: 'CSRF Block: Invalid or missing CSRF token.' }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        );
      }
    }
  }

  // 3. Bypass public paths
  const isPublicPath = 
    pathname === '/' ||
    pathname === '/login' || 
    pathname === '/pricing' ||
    pathname === '/onboarding' ||
    pathname === '/widget' || 
    pathname === '/api/chat/message' || 
    pathname === '/api/chat/messages' || 
    pathname.startsWith('/api/auth') || 
    pathname.startsWith('/api/whatsapp/webhook') ||
    pathname.startsWith('/api/onboarding') ||
    pathname.startsWith('/_next') || 
    pathname === '/favicon.ico';

  // 2. Authentication enforcement redirect logic
  if (!token && !isPublicPath) {
    if (pathname.startsWith('/api/')) {
      return new NextResponse(
        JSON.stringify({ error: 'Unauthorized. Authenticated session required.' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return NextResponse.redirect(new URL('/login', req.url));
  }

  // 3. Telemetry Session Revocation validation check via internal endpoint
  if (token && !isPublicPath) {
    const sessionToken = token.sessionToken as string;
    const isWriteRequest = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
    
    let isValid = false;
    let cachedValidity: boolean | null = null;

    // Use the 5-second session cache to avoid self-DDOS / connection starvation under high write load concurrency
    cachedValidity = await getCachedSessionValidity(sessionToken).catch(() => null);

    if (cachedValidity !== null) {
      isValid = cachedValidity;
    } else {
      try {
        const verifyRes = await fetch(`${url.origin}/api/auth/session/verify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionToken }),
        });
        const verifyData = await verifyRes.json();
        isValid = !!(verifyRes.ok && verifyData.valid);
        
        await setCachedSessionValidity(sessionToken, isValid).catch(() => {});
      } catch (err) {
        console.error('[Middleware Session Verify Failed]:', err);
        isValid = false;
      }
    }

    if (!isValid) {
      if (pathname.startsWith('/api/')) {
        return new NextResponse(
          JSON.stringify({ error: 'Session has been revoked or expired.' }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return NextResponse.redirect(new URL('/login', req.url));
    }
  }

  // 4. Centralized Role-Based Access Control (RBAC) validations
  if (token) {
    const userRole = token.role as string;
    const isSuperAdmin = userRole === 'Super Admin';

    if (!isSuperAdmin) {
      // Check Manager+ routes
      const isManagerRoute = MANAGER_ROUTES.some((route) => pathname.startsWith(route));
      if (isManagerRoute && !['Manager', 'Hotel Admin'].includes(userRole)) {
        return new NextResponse(
          JSON.stringify({ error: 'Forbidden. Access restricted to Managers and Admins.' }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        );
      }

      // Check Admin+ routes
      const isAdminRoute = ADMIN_ROUTES.some((route) => pathname.startsWith(route));
      if (isAdminRoute && userRole !== 'Hotel Admin') {
        return new NextResponse(
          JSON.stringify({ error: 'Forbidden. Access restricted to Hotel Admins.' }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        );
      }
    }

    // 5. Tenant Privilege Escalation Check
    let targetHotelId: string | null = null;
    
    // Resolve hotel_id parameter from query parameters
    if (url.searchParams.has('hotel_id')) {
      targetHotelId = url.searchParams.get('hotel_id');
    } else if (url.searchParams.has('hotelId')) {
      targetHotelId = url.searchParams.get('hotelId');
    }

    // Resolve hotel_id from headers
    if (!targetHotelId && req.headers.has('x-hotel-id')) {
      targetHotelId = req.headers.get('x-hotel-id');
    }

    if (targetHotelId && !isSuperAdmin) {
      const userHotelId = token.hotel_id as string;
      if (userHotelId !== targetHotelId) {
        // Log privilege escalation security alert (synchronous fetch)
        try {
          await fetch(`${url.origin}/api/security/log-escalation`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-internal-secret': process.env.INTERNAL_API_SECRET || '',
            },
            body: JSON.stringify({
              userId: token.id,
              hotelId: userHotelId,
              targetHotelId,
              ipAddress: clientIp
            })
          });
        } catch (err) {
          console.error('[Middleware Security Log Failure]:', err);
        }

        return new NextResponse(
          JSON.stringify({ error: 'Forbidden. Horizontal Privilege Escalation Denied.' }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        );
      }
    }
  }


  // 6. Security HTTP Headers injection
  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  const cspHeaderValue = `
    default-src 'self';
    script-src 'self' 'nonce-${nonce}';
    style-src 'self' 'unsafe-inline';
    img-src 'self' data: https:;
    connect-src 'self' https: wss:;
    frame-ancestors 'none';
  `.replace(/\s{2,}/g, ' ').trim();

  response.headers.set('Content-Security-Policy', cspHeaderValue);
  response.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  response.headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  response.headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  response.headers.set('Cross-Origin-Embedder-Policy', 'require-corp');

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for:
     * - static assets (files in public/ like images)
     * - Next.js metadata/configs
     */
    '/((?!_next/static|_next/image|images|favicon.ico).*)',
  ],
};
