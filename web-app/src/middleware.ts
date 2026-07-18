import { NextResponse, type NextRequest } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { verifyOrigin, verifyCsrfToken } from './lib/security/csrf';
import { getClientIp } from './lib/security/proxy';
import {
  getCachedSessionValidity,
  setCachedSessionValidity,
} from './lib/redis/cache';
import { rateLimiter } from './lib/security/rate-limiter';
import { RATE_LIMIT_RULES, getRateLimitKey, getIpRateLimitKey } from './lib/security/rate-limiter-config';
import { analyzeUserAgent, checkRequestPattern, checkReputation, updateReputation } from './lib/security/bot-detection';
import { logSecurityEvent } from './lib/security/audit';

const MANAGER_ROUTES = ['/api/analytics', '/dashboard/analytics', '/api/settings', '/dashboard/settings'];
const ADMIN_ROUTES = ['/api/whatsapp/accounts', '/dashboard/security'];


export async function proxy(req: NextRequest) {
  const nonce = crypto.randomUUID();
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set('x-nonce', nonce);

  const method = req.method;
  const clientIp = getClientIp(req);
  const url = req.nextUrl.clone();
  const pathname = url.pathname;
  const isLocal = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || process.env.PLAYWRIGHT_TEST === 'true';

  const isProdEnv = process.env.NODE_ENV === 'production';
  const cookiePrefixStr = isProdEnv ? '__Host-' : '';
  const isSuperAdminPath = pathname.startsWith('/super-admin') || pathname.startsWith('/api/super-admin') || pathname.startsWith('/api/auth/super-admin');
  const cookieNameStr = isSuperAdminPath
    ? `${cookiePrefixStr}sa.session-token`
    : `${cookiePrefixStr}hotel.session-token`;

  let token = await getToken({ 
    req, 
    secret: process.env.NEXTAUTH_SECRET,
    cookieName: cookieNameStr
  });

  if (!token && isSuperAdminPath) {
    const hotelTokenFallback = await getToken({
      req,
      secret: process.env.NEXTAUTH_SECRET,
      cookieName: `${cookiePrefixStr}hotel.session-token`
    });
    if (hotelTokenFallback) {
      token = hotelTokenFallback;
    }
  }

  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const origin = req.headers.get('origin');
    const host = req.headers.get('host');
    if (origin && !verifyOrigin(origin, host)) {
      fetch(`${url.origin}/api/security/log-event`, {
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
      }).catch((err) => {
        console.error('[Middleware Security Log Failure]:', err);
      });

      return new NextResponse(
        JSON.stringify({ error: 'CSRF Block: Invalid Origin.' }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const protectedPrefixes = ['/api/bookings', '/api/payments', '/api/settings', '/api/whatsapp', '/api/users', '/api/security'];
    const isProtected = protectedPrefixes.some((prefix) => pathname.startsWith(prefix));

    if (isProtected && !pathname.startsWith('/api/whatsapp/webhook')) {
      const csrfHeader = req.headers.get('x-csrf-token');

      if (!token || !csrfHeader || !(await verifyCsrfToken(token.sessionToken as string, csrfHeader))) {
        fetch(`${url.origin}/api/security/log-event`, {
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
        }).catch((err) => {
          console.error('[Middleware Security Log Failure]:', err);
        });

        return new NextResponse(
          JSON.stringify({ error: 'CSRF Block: Invalid or missing CSRF token.' }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        );
      }
    }
  }

  const isPublicPath =
    pathname === '/' ||
    pathname === '/login' ||
    pathname === '/pricing' ||
    pathname === '/onboarding' ||
    pathname === '/widget' ||
    pathname.startsWith('/api/widget') ||
    pathname === '/api/health' ||
    pathname === '/api/chat/message' ||
    pathname === '/api/chat/messages' ||
    pathname === '/api/csrf' ||
    pathname === '/api/session-verify' ||
    pathname.startsWith('/api/auth') ||
    pathname.startsWith('/api/whatsapp/webhook') ||
    pathname.startsWith('/api/onboarding') ||
    pathname.startsWith('/_next') ||
    pathname === '/favicon.ico';

  if (!token && !isPublicPath) {
    if (pathname.startsWith('/api/')) {
      return new NextResponse(
        JSON.stringify({ error: 'Unauthorized. Authenticated session required.' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return NextResponse.redirect(new URL('/login', req.url));
  }

  if (token && !isPublicPath) {
    const sessionToken = token.sessionToken as string;

    let isValid = false;
    let cachedValidity: boolean | null = null;
    let sessionReason: string | null = null;

    cachedValidity = await getCachedSessionValidity(sessionToken).catch(() => null);

    if (isLocal) {
      isValid = true;
    } else if (cachedValidity !== null) {
      isValid = cachedValidity;
    } else {
      try {
        const verifyRes = await fetch(`${url.origin}/api/session-verify`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-internal-secret': process.env.INTERNAL_API_SECRET || '',
          },
          body: JSON.stringify({ sessionToken }),
        });
        const verifyData = await verifyRes.json();
        isValid = !!(verifyRes.ok && verifyData.valid);
        if (!isValid && verifyData.reason) {
          sessionReason = verifyData.reason;
        }

        await setCachedSessionValidity(sessionToken, isValid).catch(() => { });
      } catch (err) {
        console.error('[Middleware Session Verify Failed]:', err);
        isValid = false;
      }
    }

    if (!isValid) {
      if (sessionReason === 'hotel_suspended' || sessionReason === 'hotel_archived') {
        const status = sessionReason.split('_')[1];
        if (pathname.startsWith('/api/')) {
          return new NextResponse(
            JSON.stringify({ error: `Your hotel account has been ${status}.` }),
            { status: 403, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return NextResponse.redirect(new URL(`/login?error=${status}`, req.url));
      }

      if (pathname.startsWith('/api/')) {
        return new NextResponse(
          JSON.stringify({ error: 'Session has been revoked or expired.' }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return NextResponse.redirect(new URL('/login', req.url));
    }
  }

  if (token) {
    const userRole = token.role as string;
    const isSuperAdmin = userRole === 'Super Admin';

    if (pathname.startsWith('/super-admin') || pathname.startsWith('/api/super-admin')) {
      if (!isSuperAdmin) {
        if (pathname.startsWith('/api/')) {
          return new NextResponse(
            JSON.stringify({ error: 'Forbidden. Super Admin privileges required.' }),
            { status: 403, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return NextResponse.redirect(new URL('/dashboard', req.url));
      }
    }

    if (!isSuperAdmin) {
      const isManagerRoute = MANAGER_ROUTES.some((route) => pathname.startsWith(route));
      if (isManagerRoute && !['Manager', 'Hotel Admin'].includes(userRole)) {
        return new NextResponse(
          JSON.stringify({ error: 'Forbidden. Access restricted to Managers and Admins.' }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        );
      }

      const isAdminRoute = ADMIN_ROUTES.some((route) => pathname.startsWith(route));
      if (isAdminRoute && userRole !== 'Hotel Admin') {
        return new NextResponse(
          JSON.stringify({ error: 'Forbidden. Access restricted to Hotel Admins.' }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        );
      }
    }

    let targetHotelId: string | null = null;

    if (url.searchParams.has('hotel_id')) {
      targetHotelId = url.searchParams.get('hotel_id');
    } else if (url.searchParams.has('hotelId')) {
      targetHotelId = url.searchParams.get('hotelId');
    }

    if (!targetHotelId && req.headers.has('x-hotel-id')) {
      targetHotelId = req.headers.get('x-hotel-id');
    }

    if (targetHotelId && !isSuperAdmin) {
      const userHotelId = token.hotel_id as string;
      if (userHotelId !== targetHotelId) {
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


  if (!pathname.startsWith('/_next') && !pathname.startsWith('/api/health') && !isPublicPath) {
    let ipLimited = false;
    try {
      const ipRateKey = `proxy:ip:${clientIp}`;
      ipLimited = !(await rateLimiter.isAllowed(ipRateKey, 300, 60, null));
    } catch (err) {
      console.error('[Proxy] Rate limiter unavailable, allowing request:', err);
    }
    if (ipLimited) {
      logSecurityEvent(token?.hotel_id as string || null, token?.id as string || null, 'rate_limit_violation', 'medium', clientIp, { path: pathname, reason: 'IP rate limit exceeded in proxy' });
      return new NextResponse(JSON.stringify({ error: 'Rate limit exceeded. Please slow down.' }), { status: 429, headers: { 'Content-Type': 'application/json' } });
    }

    try {
      const uaResult = analyzeUserAgent(req.headers.get('user-agent') || '');
      if (uaResult.isBot) {
        await updateReputation(clientIp, true, true, token?.hotel_id as string || undefined);
        return new NextResponse(JSON.stringify({ error: 'Access denied' }), { status: 403, headers: { 'Content-Type': 'application/json' } });
      }

      const pathCheck = checkRequestPattern(clientIp, pathname, method);
      if (pathCheck.isAbusive) {
        logSecurityEvent(token?.hotel_id as string || null, token?.id as string || null, 'api_abuse_detected', 'high', clientIp, { path: pathname, reason: pathCheck.reason });
        await updateReputation(clientIp, true, true, token?.hotel_id as string || undefined);
        return new NextResponse(JSON.stringify({ error: 'Access denied' }), { status: 403, headers: { 'Content-Type': 'application/json' } });
      }

      const rep = await checkReputation(clientIp, token?.hotel_id as string || undefined);
      if (rep.isBlocked) {
        return new NextResponse(JSON.stringify({ error: 'Access denied' }), { status: 403, headers: { 'Content-Type': 'application/json' } });
      }

      if (uaResult.isSuspicious) {
        await updateReputation(clientIp, false, true, token?.hotel_id as string || undefined);
      }
    } catch (err) {
      console.error('[Proxy] Bot detection unavailable, allowing request:', err);
    }
  }

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  const isDev = process.env.NODE_ENV === 'development' || isLocal;
  const scriptSrc = isDev
    ? `script-src 'self' 'unsafe-inline' 'unsafe-eval' https://checkout.razorpay.com`
    : `script-src 'self' 'nonce-${nonce}' https://checkout.razorpay.com`;

  const cspHeaderValue = [
    `default-src 'self'`,
    scriptSrc,
    `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`,
    `img-src 'self' data: https:`,
    isDev
      ? `connect-src 'self' http: ws: https: wss: https://api.razorpay.com`
      : `connect-src 'self' https: wss: https://api.razorpay.com`,
    `font-src 'self' https://fonts.gstatic.com data:`,
    `frame-src 'self' https://api.razorpay.com https://checkout.razorpay.com`,
    `frame-ancestors 'none'`,
  ].join('; ');

  response.headers.set('Content-Security-Policy', cspHeaderValue);
  response.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  response.headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  response.headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
  response.headers.set('Cross-Origin-Embedder-Policy', 'require-corp');

  if (!isDev) {
    const reportUri = `${url.origin}/api/security/csp-report`;
    response.headers.set(
      'Content-Security-Policy',
      `${cspHeaderValue}; report-uri ${reportUri}; report-to csp-endpoint`
    );
    response.headers.set('Report-To', JSON.stringify({
      group: 'csp-endpoint',
      max_age: 10886400,
      endpoints: [{ url: reportUri }],
    }));
  }

  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|images|favicon.ico).*)',
  ],
};
