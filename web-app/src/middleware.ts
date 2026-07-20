import { NextResponse, type NextRequest } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { verifyOrigin, verifyCsrfToken } from './lib/security/csrf';
import { getClientIp } from './lib/security/proxy';

const MANAGER_ROUTES = ['/api/analytics', '/dashboard/analytics', '/api/settings', '/dashboard/settings'];
const ADMIN_ROUTES = ['/api/whatsapp/accounts', '/dashboard/security'];

// 1. Edge-safe in-memory session cache
const sessionCache = new Map<string, { valid: boolean; cachedAt: number }>();

async function getCachedSessionValidity(sessionToken: string): Promise<boolean | null> {
  const cached = sessionCache.get(sessionToken);
  if (!cached) return null;
  if (Date.now() - cached.cachedAt > 30_000) {
    sessionCache.delete(sessionToken);
    return null;
  }
  return cached.valid;
}

async function setCachedSessionValidity(sessionToken: string, valid: boolean): Promise<void> {
  sessionCache.set(sessionToken, { valid, cachedAt: Date.now() });
}

// 2. Edge-safe in-memory sliding window IP rate limiter
const rateLimitMap = new Map<string, number[]>();

function checkIpRateLimit(ip: string, maxRequests = 300, windowSeconds = 60): boolean {
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  
  let timestamps = rateLimitMap.get(ip) || [];
  // Filter out timestamps outside the window
  timestamps = timestamps.filter(ts => now - ts < windowMs);
  
  if (timestamps.length >= maxRequests) {
    rateLimitMap.set(ip, timestamps);
    return false;
  }
  
  timestamps.push(now);
  rateLimitMap.set(ip, timestamps);
  return true;
}

// 3. Edge-safe Bot Detection rules and helper functions
const KNOWN_BOT_UA_PATTERNS = [
  /googlebot/i, /bingbot/i, /slurp/i, /duckduckbot/i, /baiduspider/i,
  /yandexbot/i, /facebookexternalhit/i, /facebot/i, /twitterbot/i,
  /rogerbot/i, /linkedinbot/i, /embedly/i, /quora\s+link/i,
  /showyoubot/i, /outbrain/i, /pinterest/i, /slackbot/i, /vkshare/i,
  /w3c_validator/i, /redditbot/i, /applebot/i, /whatsapp/i,
  /flipboard/i, /tumblr/i, /bitlybot/i, /semrush/i, /ahrefsbot/i,
  /dotbot/i, /mj12bot/i, /crawler/i, /spider/i, /scanner/i,
];

const SUSPICIOUS_UA_PATTERNS = [
  /curl\//i, /wget/i, /python-requests/i, /python-urllib/i,
  /go-http-client/i, /java\/[\d.]+/i, /libwww-perl/i, /perl/i,
  /ruby/i, /php\/[\d.]+/i, /httpie/i, /axios/i, /node-fetch/i,
  /postman/i, /insomnia/i, /scrapy/i, /^$/, /^[\s]*$/,
  /powershell/i, /nmap/i, /sqlmap/i, /nikto/i, /masscan/i,
];

function checkBotUA(userAgent: string): { isBot: boolean; isSuspicious: boolean; reason?: string } {
  if (!userAgent || userAgent.trim().length === 0) {
    return { isBot: false, isSuspicious: true, reason: 'Empty or missing User-Agent' };
  }
  
  if (userAgent.length > 500) {
    return { isBot: false, isSuspicious: true, reason: 'Excessively long User-Agent' };
  }

  for (const pattern of KNOWN_BOT_UA_PATTERNS) {
    if (pattern.test(userAgent)) {
      return { isBot: true, isSuspicious: false, reason: `Known crawler/bot: ${pattern}` };
    }
  }

  for (const pattern of SUSPICIOUS_UA_PATTERNS) {
    if (pattern.test(userAgent)) {
      return { isBot: false, isSuspicious: true, reason: `Suspicious client: ${pattern}` };
    }
  }

  if (!/Mozilla/i.test(userAgent)) {
    return { isBot: false, isSuspicious: true, reason: 'Non-Mozilla User-Agent' };
  }

  return { isBot: false, isSuspicious: false };
}

function checkRequestPattern(path: string) {
  const suspiciousPaths = [
    '/admin', '/wp-admin', '/wp-login', '/.env', '/.git',
    '/api/admin', '/api/debug', '/api/test', '/api/internal',
    '/phpmyadmin', '/sqlite', '/backup',
  ];

  for (const sp of suspiciousPaths) {
    if (path.toLowerCase().startsWith(sp)) {
      return { isAbusive: true, reason: `Targeted restricted path: ${sp}` };
    }
  }

  const methodOverride = path.includes('_method=') || path.includes('X-HTTP-Method-Override');
  if (methodOverride) {
    return { isAbusive: true, reason: 'HTTP method override attempt detected' };
  }

  return { isAbusive: false };
}

export async function middleware(req: NextRequest) {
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

  // CSRF Protection checks
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const origin = req.headers.get('origin');
    const host = req.headers.get('host');
    if (origin && !verifyOrigin(origin, host)) {
      // Non-blocking log to internal endpoint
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
        // Non-blocking log to internal endpoint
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

  // Security checks: Rate limiting & Bot detection
  if (!pathname.startsWith('/_next') && !pathname.startsWith('/api/health') && !isPublicPath) {
    // 1. Edge-safe IP Rate Limiting (300 req/min)
    const allowed = checkIpRateLimit(clientIp, 300, 60);
    if (!allowed) {
      fetch(`${url.origin}/api/security/log-event`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-internal-secret': process.env.INTERNAL_API_SECRET || '',
        },
        body: JSON.stringify({
          hotelId: token?.hotel_id || null,
          userId: token?.id || null,
          eventType: 'rate_limit_violation',
          severity: 'medium',
          ipAddress: clientIp,
          details: { path: pathname, reason: 'IP rate limit exceeded in edge proxy' }
        })
      }).catch(() => {});

      return new NextResponse(
        JSON.stringify({ error: 'Rate limit exceeded. Please slow down.' }),
        { status: 429, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // 2. Edge-safe Bot Detection
    const userAgent = req.headers.get('user-agent') || '';
    const botCheck = checkBotUA(userAgent);
    if (botCheck.isBot) {
      fetch(`${url.origin}/api/security/log-event`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-internal-secret': process.env.INTERNAL_API_SECRET || '',
        },
        body: JSON.stringify({
          hotelId: token?.hotel_id || null,
          userId: token?.id || null,
          eventType: 'api_abuse_detected',
          severity: 'high',
          ipAddress: clientIp,
          details: { path: pathname, reason: botCheck.reason }
        })
      }).catch(() => {});

      return new NextResponse(
        JSON.stringify({ error: 'Access denied' }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // 3. Edge-safe Request Pattern scan
    const pathCheck = checkRequestPattern(pathname);
    if (pathCheck.isAbusive) {
      fetch(`${url.origin}/api/security/log-event`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-internal-secret': process.env.INTERNAL_API_SECRET || '',
        },
        body: JSON.stringify({
          hotelId: token?.hotel_id || null,
          userId: token?.id || null,
          eventType: 'api_abuse_detected',
          severity: 'high',
          ipAddress: clientIp,
          details: { path: pathname, reason: pathCheck.reason }
        })
      }).catch(() => {});

      return new NextResponse(
        JSON.stringify({ error: 'Access denied' }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      );
    }
  }

  const isRsc = req.headers.has('RSC') || req.headers.has('rsc');
  const isApi = pathname.startsWith('/api/');
  const acceptHeader = req.headers.get('accept') || '';
  const isHtml = acceptHeader.includes('text/html');

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  if (!isRsc && !isApi && isHtml) {
    const isDev = process.env.NODE_ENV === 'development' || isLocal;
    
    // Check if the current page path is public.
    // Static public pages (like /login or /pricing) can have 'unsafe-inline' for compatibility,
    // while authenticated routes (like /dashboard/*) are protected with the cryptographically secure nonce.
    const isPublicPage = pathname === '/' || pathname === '/login' || pathname === '/pricing' || pathname === '/onboarding' || pathname === '/widget';
    
    const scriptSrc = isDev
      ? `script-src 'self' 'unsafe-inline' 'unsafe-eval' https://checkout.razorpay.com`
      : isPublicPage
        ? `script-src 'self' 'unsafe-inline' https://checkout.razorpay.com`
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
    // COEP removed: app does not use SharedArrayBuffer, and require-corp blocks cross-origin fonts/scripts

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
  }

  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|images|favicon.ico).*)',
  ],
};
