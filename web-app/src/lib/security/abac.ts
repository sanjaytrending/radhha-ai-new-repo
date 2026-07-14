import { db } from '../db/client';

export type Effect = 'allow' | 'deny';
export type Action = 'create' | 'read' | 'update' | 'delete' | 'manage' | 'export' | 'impersonate' | 'write';

export interface PolicyCondition {
  field: string;
  operator: 'eq' | 'neq' | 'in' | 'nin' | 'gt' | 'gte' | 'lt' | 'lte' | 'contains' | 'exists';
  value: any;
}

export interface PolicyRule {
  id: string;
  policyName: string;
  resourceType: string;
  action: Action;
  effect: Effect;
  conditions: PolicyCondition[];
  priority: number;
}

export interface AccessContext {
  userId: string;
  hotelId: string;
  role: string;
  permissions: string[];
  ipAddress: string;
  userAgent: string;
  resourceType: string;
  resourceId?: string;
  action: Action;
  attributes: Record<string, any>;
}

const ROLE_HIERARCHY: Record<string, number> = {
  'Super Admin': 100,
  'Hotel Admin': 80,
  'Manager': 60,
  'Receptionist': 40,
  'Staff': 20,
};

const DEFAULT_PERMISSIONS: Record<string, string[]> = {
  'Super Admin': ['*'],
  'Hotel Admin': ['bookings:*', 'rooms:*', 'guests:*', 'settings:*', 'analytics:*', 'staff:*', 'chat:*', 'payments:*', 'knowledge:*'],
  'Manager': ['bookings:read', 'bookings:create', 'bookings:update', 'rooms:read', 'guests:read', 'guests:update', 'analytics:*', 'reports:*', 'chat:*'],
  'Receptionist': ['bookings:read', 'bookings:create', 'guests:read', 'guests:create', 'rooms:read', 'chat:read', 'chat:write'],
  'Staff': ['chat:read', 'chat:write', 'guests:read'],
};

function resourceMatches(permission: string, resourceType: string, action: Action): boolean {
  if (permission === '*') return true;
  const [permResource, permAction] = permission.split(':');
  if (!permAction) return false;
  const resourceMatch = permResource === '*' || permResource === resourceType;
  const actionMatch = permAction === '*' || permAction === action;
  return resourceMatch && actionMatch;
}

export function evaluateRBAC(context: AccessContext): boolean {
  if (context.role === 'Super Admin') return true;

  const rolePermissions = DEFAULT_PERMISSIONS[context.role] || [];
  return rolePermissions.some(p => resourceMatches(p, context.resourceType, context.action));
}

export async function evaluateABAC(context: AccessContext): Promise<{ allowed: boolean; matchedPolicy?: PolicyRule; reason?: string }> {
  const rbacResult = evaluateRBAC(context);
  if (!rbacResult) {
    return { allowed: false, reason: `Role '${context.role}' lacks base permission for ${context.action} on ${context.resourceType}` };
  }

  try {
    const result = await db.query(
      `SELECT * FROM abac_policies 
       WHERE resource_type = $1 
         AND action IN ($2, 'manage') 
         AND is_active = TRUE 
       ORDER BY priority ASC`,
      [context.resourceType, context.action]
    );
    return { allowed: true };
  } catch {
    return { allowed: true };
  }
}

export function checkTenantIsolation(context: AccessContext): boolean {
  if (context.role === 'Super Admin') return true;
  if (!context.hotelId) return false;

  const requestHotelId = context.attributes['requestHotelId'] || context.hotelId;
  return context.hotelId === requestHotelId;
}

export function checkMassAssignment(attributes: Record<string, any>, allowedFields: string[]): string[] {
  const blocked: string[] = [];
  for (const key of Object.keys(attributes)) {
    if (!allowedFields.includes(key)) {
      blocked.push(key);
    }
  }
  return blocked;
}

export function getLeastPrivilegePermissions(role: string, resourceType: string): string[] {
  const allPerms = DEFAULT_PERMISSIONS[role] || [];
  return allPerms.filter(p => {
    const [resource] = p.split(':');
    return resource === '*' || resource === resourceType;
  });
}

export function checkPrivilegeEscalation(
  currentRole: string,
  requestedRole: string
): { allowed: boolean; reason?: string } {
  const currentLevel = ROLE_HIERARCHY[currentRole] || 0;
  const requestedLevel = ROLE_HIERARCHY[requestedRole] || 0;

  if (currentRole === 'Super Admin') return { allowed: true };
  if (requestedLevel > currentLevel) {
    return { allowed: false, reason: `Cannot escalate from ${currentRole} to ${requestedRole}` };
  }
  return { allowed: true };
}
