import { getToken } from 'next-auth/jwt';
import { NextRequest, NextResponse } from 'next/server';
import { evaluateABAC, checkTenantIsolation, AccessContext, Action } from './abac';

export interface RouteSecurityConfig {
  methods: Action[];
  roles: string[];
  resourceType: string;
  tenantIsolation: boolean;
  csrfProtected: boolean;
  rateLimitKey?: string;
  rateLimitWindow?: number;
  rateLimitMax?: number;
}

export const ROUTE_SECURITY_REGISTRY: Record<string, RouteSecurityConfig> = {
  '/api/bookings': { methods: ['create', 'read', 'update', 'delete'], roles: ['Hotel Admin', 'Manager', 'Receptionist'], resourceType: 'bookings', tenantIsolation: true, csrfProtected: true },
  '/api/bookings/[id]': { methods: ['read', 'update', 'delete'], roles: ['Hotel Admin', 'Manager', 'Receptionist'], resourceType: 'bookings', tenantIsolation: true, csrfProtected: true },
  '/api/rooms': { methods: ['create', 'read', 'update', 'delete'], roles: ['Hotel Admin', 'Manager', 'Receptionist'], resourceType: 'rooms', tenantIsolation: true, csrfProtected: true },
  '/api/guests': { methods: ['create', 'read', 'update'], roles: ['Hotel Admin', 'Manager', 'Receptionist', 'Staff'], resourceType: 'guests', tenantIsolation: true, csrfProtected: true },
  '/api/chat': { methods: ['create', 'read', 'update'], roles: ['Hotel Admin', 'Manager', 'Receptionist', 'Staff'], resourceType: 'chat', tenantIsolation: true, csrfProtected: false },
  '/api/payments': { methods: ['create', 'read'], roles: ['Hotel Admin', 'Manager'], resourceType: 'payments', tenantIsolation: true, csrfProtected: true },
  '/api/analytics': { methods: ['read'], roles: ['Hotel Admin', 'Manager'], resourceType: 'analytics', tenantIsolation: true, csrfProtected: false },
  '/api/settings': { methods: ['read', 'update'], roles: ['Hotel Admin'], resourceType: 'settings', tenantIsolation: true, csrfProtected: true },
  '/api/whatsapp': { methods: ['create', 'read', 'update', 'delete'], roles: ['Hotel Admin'], resourceType: 'whatsapp', tenantIsolation: true, csrfProtected: true },
  '/api/staff': { methods: ['create', 'read', 'update', 'delete'], roles: ['Hotel Admin'], resourceType: 'staff', tenantIsolation: true, csrfProtected: true },
  '/api/super-admin': { methods: ['manage'], roles: ['Super Admin'], resourceType: 'super-admin', tenantIsolation: false, csrfProtected: true },
  '/api/knowledge': { methods: ['create', 'read', 'update', 'delete'], roles: ['Hotel Admin', 'Manager'], resourceType: 'knowledge', tenantIsolation: true, csrfProtected: true },
  '/api/campaigns': { methods: ['create', 'read', 'update', 'delete'], roles: ['Hotel Admin', 'Manager'], resourceType: 'campaigns', tenantIsolation: true, csrfProtected: true },
  '/api/automation': { methods: ['create', 'read', 'update', 'delete'], roles: ['Hotel Admin', 'Manager'], resourceType: 'automation', tenantIsolation: true, csrfProtected: true },
};

function matchRoute(pathname: string): { config: RouteSecurityConfig; params: Record<string, string> } | null {
  for (const [pattern, config] of Object.entries(ROUTE_SECURITY_REGISTRY)) {
    const regexStr = pattern.replace(/\[id\]/g, '([^/]+)').replace(/\[([^\]]+)\]/g, '([^/]+)');
    const regex = new RegExp(`^${regexStr}`);
    const match = pathname.match(regex);
    if (match) {
      const paramNames = [...pattern.matchAll(/\[([^\]]+)\]/g)].map(m => m[1]);
      const params: Record<string, string> = {};
      paramNames.forEach((name, i) => {
        params[name] = match[i + 1];
      });
      return { config, params };
    }
  }
  return null;
}

const methodToAction: Record<string, Action> = {
  GET: 'read',
  POST: 'create',
  PUT: 'update',
  PATCH: 'update',
  DELETE: 'delete',
};

export async function authorizeRequest(
  req: NextRequest,
  pathname: string
): Promise<{ authorized: boolean; response?: NextResponse; context?: AccessContext }> {
  const routeMatch = matchRoute(pathname);
  if (!routeMatch) {
    return { authorized: true };
  }

  const { config } = routeMatch;
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  if (!token) {
    return { authorized: false, response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }

  // Enforce read-only impersonation session guards
  if (token.impersonated === true) {
    const isReadOnly = token.impersonation_mode === 'readonly' || !token.impersonation_mode;
    const isStateChanging = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
    if (isReadOnly && isStateChanging) {
      return { 
        authorized: false, 
        response: NextResponse.json({ error: 'Forbidden: Impersonation session is read-only.' }, { status: 403 }) 
      };
    }
  }

  const action = methodToAction[req.method] || 'read';
  if (!config.methods.includes(action)) {
    return { authorized: false, response: NextResponse.json({ error: 'Method not allowed for this resource' }, { status: 405 }) };
  }

  if (!config.roles.includes(token.role as string) && token.role !== 'Super Admin') {
    return { authorized: false, response: NextResponse.json({ error: 'Forbidden: insufficient role' }, { status: 403 }) };
  }

  const context: AccessContext = {
    userId: token.id as string,
    hotelId: token.hotel_id as string,
    role: token.role as string,
    permissions: [],
    ipAddress: req.headers.get('x-forwarded-for') || '0.0.0.0',
    userAgent: req.headers.get('user-agent') || '',
    resourceType: config.resourceType,
    action,
    attributes: {
      requestHotelId: req.nextUrl.searchParams.get('hotel_id') || req.headers.get('x-hotel-id') || token.hotel_id,
    },
  };

  if (config.tenantIsolation && token.role !== 'Super Admin') {
    if (!checkTenantIsolation(context)) {
      return { authorized: false, response: NextResponse.json({ error: 'Forbidden: tenant isolation violation' }, { status: 403 }) };
    }
  }

  const abacResult = await evaluateABAC(context);
  if (!abacResult.allowed) {
    return { authorized: false, response: NextResponse.json({ error: abacResult.reason || 'Access denied' }, { status: 403 }) };
  }

  return { authorized: true, context };
}
