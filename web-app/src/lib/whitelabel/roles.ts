import { db } from '../db/client';
import { logger } from '../logger';

const ROLE_HIERARCHY: Record<string, string[]> = {
  master_admin: ['platform_admin'],
  platform_admin: ['agency_owner', 'agency_admin'],
  agency_owner: ['agency_admin', 'agency_staff'],
  agency_admin: ['agency_staff', 'hotel_owner'],
  hotel_owner: ['hotel_admin'],
  hotel_admin: ['general_manager', 'finance_manager', 'marketing_manager', 'revenue_manager', 'crm_manager', 'ai_supervisor'],
  general_manager: ['front_office_manager', 'housekeeping_manager', 'maintenance_manager', 'restaurant_manager', 'spa_manager'],
  front_office_manager: ['receptionist', 'reservation_agent'],
  housekeeping_manager: ['housekeeping_staff'],
  maintenance_manager: ['maintenance_staff'],
  restaurant_manager: ['restaurant_staff'],
  spa_manager: ['spa_staff'],
  revenue_manager: [],
  marketing_manager: [],
  crm_manager: ['support_agent'],
  ai_supervisor: [],
  finance_manager: [],
  receptionist: [],
  reservation_agent: [],
  housekeeping_staff: [],
  maintenance_staff: [],
  restaurant_staff: [],
  spa_staff: [],
  support_agent: [],
  guest: [],
  visitor: [],
};

export class RoleService {
  static async getAllRoles() {
    const res = await db.query(
      'SELECT * FROM role_definitions ORDER BY level DESC'
    );
    return res.rows;
  }

  static async getRole(slug: string) {
    const res = await db.query(
      'SELECT * FROM role_definitions WHERE slug = $1',
      [slug]
    );
    return res.rows[0] || null;
  }

  static async getPermissionsForRole(roleSlug: string): Promise<any[]> {
    const res = await db.query(
      `SELECT rp.*, rd.level FROM role_permissions rp
       JOIN role_definitions rd ON rd.slug = rp.role_slug
       WHERE rp.role_slug = $1
       ORDER BY rp.priority DESC, rp.resource`,
      [roleSlug]
    );

    const inheritedPermissions: any[] = [];
    const children = ROLE_HIERARCHY[roleSlug] || [];
    for (const childSlug of children) {
      const childPerms = await this.getPermissionsForRole(childSlug);
      inheritedPermissions.push(...childPerms);
    }

    return [...res.rows, ...inheritedPermissions];
  }

  static async getUserEffectivePermissions(userId: string, hotelId?: string, agencyId?: string) {
    const assignRes = await db.query(
      `SELECT ra.*, rd.level FROM role_assignments ra
       JOIN role_definitions rd ON rd.slug = ra.role_slug
       WHERE ra.user_id = $1 AND ra.is_active = TRUE
         AND (ra.expires_at IS NULL OR ra.expires_at > CURRENT_TIMESTAMP)
       ORDER BY rd.level DESC`,
      [userId]
    );

    const allPermissions: any[] = [];
    for (const assignment of assignRes.rows) {
      const perms = await this.getPermissionsForRole(assignment.role_slug);
      allPermissions.push(...perms);
    }

    const overrideRes = await db.query(
      `SELECT * FROM permission_overrides
       WHERE user_id = $1 AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)`,
      [userId]
    );

    for (const override of overrideRes.rows) {
      allPermissions.push({
        resource: override.resource,
        action: override.action,
        effect: override.effect,
        priority: 9999,
        is_override: true,
      });
    }

    return allPermissions;
  }

  static async assignRole(userId: string, roleSlug: string, data: {
    hotel_id?: string;
    agency_id?: string;
    granted_by?: string;
    expires_at?: string;
  }) {
    const role = await this.getRole(roleSlug);
    if (!role) throw new Error(`Role ${roleSlug} not found`);

    const res = await db.query(
      `INSERT INTO role_assignments (user_id, role_slug, hotel_id, agency_id, granted_by, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (user_id, role_slug, hotel_id, agency_id) DO UPDATE SET
         is_active = TRUE,
         granted_at = CURRENT_TIMESTAMP,
         expires_at = $6
       RETURNING *`,
      [userId, roleSlug, data.hotel_id || null, data.agency_id || null,
       data.granted_by || null, data.expires_at || null]
    );

    await db.query('UPDATE users SET role = $1 WHERE id = $2', [role.name, userId]);
    logger.info({ userId, roleSlug }, 'Role assigned');
    return res.rows[0];
  }

  static async removeRole(userId: string, roleSlug: string) {
    await db.query(
      `UPDATE role_assignments SET is_active = FALSE WHERE user_id = $1 AND role_slug = $2`,
      [userId, roleSlug]
    );
    logger.info({ userId, roleSlug }, 'Role removed');
  }

  static async getUserRoles(userId: string) {
    const res = await db.query(
      `SELECT ra.*, rd.name, rd.level, rd.role_type
       FROM role_assignments ra
       JOIN role_definitions rd ON rd.slug = ra.role_slug
       WHERE ra.user_id = $1 AND ra.is_active = TRUE
       ORDER BY rd.level DESC`,
      [userId]
    );
    return res.rows;
  }

  static async createCustomRole(data: {
    name: string;
    slug: string;
    description?: string;
    parent_role_id?: string;
    permissions?: Array<{ resource: string; action: string; effect?: string }>;
  }) {
    const res = await db.query(
      `INSERT INTO role_definitions (name, slug, description, role_type, parent_role_id, is_system, level)
       VALUES ($1, $2, $3, 'custom', $4, FALSE, 500)
       ON CONFLICT (slug) DO UPDATE SET name = $1, description = $3, updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [data.name, data.slug, data.description || null, data.parent_role_id || null]
    );

    if (data.permissions) {
      for (const perm of data.permissions) {
        await db.query(
          `INSERT INTO role_permissions (role_slug, resource, action, effect)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (role_slug, resource, action) DO UPDATE SET effect = $4`,
          [data.slug, perm.resource, perm.action, perm.effect || 'allow']
        );
      }
    }

    return res.rows[0];
  }

  static async addPermissionOverride(userId: string, data: {
    resource: string;
    action: string;
    effect: 'allow' | 'deny';
    hotel_id?: string;
    agency_id?: string;
    granted_by?: string;
    reason?: string;
    expires_at?: string;
  }) {
    const res = await db.query(
      `INSERT INTO permission_overrides (user_id, resource, action, effect, hotel_id, agency_id, granted_by, reason, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (user_id, resource, action) DO UPDATE SET
         effect = $3, reason = $8, expires_at = $9, granted_by = $7
       RETURNING *`,
      [userId, data.resource, data.action, data.effect,
       data.hotel_id || null, data.agency_id || null,
       data.granted_by || null, data.reason || null, data.expires_at || null]
    );
    return res.rows[0];
  }

  static async checkPermission(userId: string, resource: string, action: string, hotelId?: string): Promise<boolean> {
    const overrides = await db.query(
      `SELECT * FROM permission_overrides
       WHERE user_id = $1 AND resource = $2 AND action = $3
         AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)
       LIMIT 1`,
      [userId, resource, action]
    );

    if (overrides.rows.length > 0) {
      return overrides.rows[0].effect === 'allow';
    }

    const roles = await this.getUserRoles(userId);
    for (const role of roles) {
      const perms = await this.getPermissionsForRole(role.role_slug);
      const match = perms.find(
        p => (p.resource === '*' || p.resource === resource) && (p.action === '*' || p.action === action)
      );
      if (match) return match.effect === 'allow';
    }

    return false;
  }

  static async getAllUsersWithRole(roleSlug: string, hotelId?: string) {
    let query = `SELECT u.* FROM users u
                  JOIN role_assignments ra ON ra.user_id = u.id
                  WHERE ra.role_slug = $1 AND ra.is_active = TRUE`;
    const params: any[] = [roleSlug];

    if (hotelId) {
      params.push(hotelId);
      query += ` AND (ra.hotel_id = $${params.length} OR ra.hotel_id IS NULL)`;
    }

    const res = await db.query(query, params);
    return res.rows;
  }
}
