import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';

/**
 * Radha AI — Edge Middleware for Authentication Isolation
 * 
 * This middleware enforces strict portal-level authentication boundaries:
 *   - /super-admin/*  → requires 'sa.session-token' cookie (Super Admin only)
 *   - /dashboard/*    → requires 'hotel.session-token' cookie (Hotel users only)
 *   - /api/super-admin/* → requires Super Admin auth
 *   - /api/*          → pass-through (API routes validate internally via getServerSession)
 * 
 * The two portals can NEVER share or interfere with each other's sessions.
 */

const SUPER_ADMIN_COOKIE = 'sa.session-token';
const HOTEL_COOKIE = 'hotel.session-token';

/** Routes that require Super Admin authentication */
const SUPER_ADMIN_ROUTES = ['/super-admin'];
/** API routes that require Super Admin authentication */
const SUPER_ADMIN_API_ROUTES = ['/api/super-admin', '/api/auth/super-admin'];

/** Routes that require Hotel authentication */
const HOTEL_ROUTES = ['/dashboard'];

/** Public routes that don't require any authentication */
const PUBLIC_ROUTES = [
  '/login',
  '/forgot-password',
  '/reset-password',
  '/onboarding',
  '/pricing',
  '/widget',
  '/api/auth', // NextAuth internal routes (but NOT /api/auth/super-admin which is handled separately)
  '/api/health',
  '/api/whatsapp/webhook',
  '/api/csrf',
  '/api/cron',
  '/api/metrics',
];

function isPublicRoute(pathname: string): boolean {
  // Root page is public
  if (pathname === '/') return true;
  
  // MFA challenge page
  if (pathname.startsWith('/mfa-challenge')) return true;

  // Static assets
  if (pathname.startsWith('/_next') || pathname.startsWith('/favicon')) return true;
  
  // Check public route prefixes
  for (const route of PUBLIC_ROUTES) {
    if (pathname.startsWith(route)) {
      // Exception: /api/auth/super-admin should NOT be public — it's handled by super admin routes
      if (route === '/api/auth' && pathname.startsWith('/api/auth/super-admin')) {
        return false;
      }
      return true;
    }
  }
  
  return false;
}

function isSuperAdminRoute(pathname: string): boolean {
  for (const route of SUPER_ADMIN_ROUTES) {
    if (pathname.startsWith(route)) return true;
  }
  for (const route of SUPER_ADMIN_API_ROUTES) {
    if (pathname.startsWith(route)) return true;
  }
  return false;
}

function isHotelRoute(pathname: string): boolean {
  for (const route of HOTEL_ROUTES) {
    if (pathname.startsWith(route)) return true;
  }
  return false;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1. Public routes — allow through
  if (isPublicRoute(pathname)) {
    return NextResponse.next();
  }

  // 2. Super Admin routes — validate sa.* cookie
  if (isSuperAdminRoute(pathname)) {
    const token = await getToken({
      req: request,
      secret: process.env.NEXTAUTH_SECRET,
      cookieName: SUPER_ADMIN_COOKIE,
    });

    if (!token || token.role !== 'Super Admin') {
      // API routes get 401
      if (pathname.startsWith('/api/')) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      // Page routes redirect to login
      const loginUrl = new URL('/login?portal=super-admin', request.url);
      return NextResponse.redirect(loginUrl);
    }

    // Authenticated Super Admin — allow through
    return NextResponse.next();
  }

  // 3. Hotel Dashboard routes — validate hotel.* cookie
  if (isHotelRoute(pathname)) {
    const token = await getToken({
      req: request,
      secret: process.env.NEXTAUTH_SECRET,
      cookieName: HOTEL_COOKIE,
    });

    if (!token || !token.hotel_id) {
      const loginUrl = new URL('/login', request.url);
      return NextResponse.redirect(loginUrl);
    }

    // Reject Super Admin from hotel dashboard (they should use impersonation)
    if (token.role === 'Super Admin') {
      const loginUrl = new URL('/login', request.url);
      return NextResponse.redirect(loginUrl);
    }

    // Authenticated hotel user — allow through
    return NextResponse.next();
  }

  // 4. Other API routes — pass through (validated internally by getServerSession)
  if (pathname.startsWith('/api/')) {
    return NextResponse.next();
  }

  // 5. All other routes — allow through
  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization)
     * - favicon.ico, sitemap, robots
     * - public folder files
     */
    '/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|public/).*)',
  ],
};
