import { db } from '../db/client';
import { logger } from '../logger';
import { AgencyService } from './agency';
import crypto from 'crypto';

interface ProvisioningConfig {
  name: string;
  address?: string;
  region_code?: string;
  agency_id?: string;
  template_id?: string;
  admin_email?: string;
  admin_password?: string;
  room_count?: number;
  staff_count?: number;
}

const PROVISIONING_STEPS = [
  { name: 'create_hotel', group: 'core', weight: 10 },
  { name: 'create_admin_user', group: 'core', weight: 10 },
  { name: 'setup_room_types', group: 'pms', weight: 15 },
  { name: 'setup_rooms', group: 'pms', weight: 15 },
  { name: 'setup_staff', group: 'pms', weight: 10 },
  { name: 'setup_ai_persona', group: 'ai', weight: 10 },
  { name: 'setup_knowledge_base', group: 'ai', weight: 5 },
  { name: 'setup_whatsapp', group: 'channels', weight: 10 },
  { name: 'setup_branding', group: 'branding', weight: 5 },
  { name: 'setup_revenue_rules', group: 'revenue', weight: 5 },
  { name: 'setup_crm', group: 'crm', weight: 3 },
  { name: 'setup_campaigns', group: 'marketing', weight: 2 },
];

export class ProvisioningService {
  static async startProvisioning(config: ProvisioningConfig): Promise<{ jobId: string; hotelId?: string }> {
    const hotelRes = await db.query(
      `INSERT INTO hotels (name, address, region_code, agency_id, status)
       VALUES ($1, $2, $3, $4, 'provisioning')
       RETURNING id`,
      [config.name, config.address || null, config.region_code || 'us', config.agency_id || null]
    );
    const hotelId = hotelRes.rows[0].id;

    const jobRes = await db.query(
      `INSERT INTO provisioning_jobs (agency_id, hotel_id, template_id, status, progress)
       VALUES ($1, $2, $3, 'running', 0)
       RETURNING id`,
      [config.agency_id || null, hotelId, config.template_id || null]
    );
    const jobId = jobRes.rows[0].id;

    this.executeNextSteps(jobId, hotelId, config).catch(err => {
      logger.error({ jobId, hotelId, err }, 'Provisioning job failed');
    });

    if (config.agency_id) {
      await AgencyService.logAudit(
        config.agency_id, null, 'hotel_provisioning_started', 'provisioning_jobs', jobId,
        { hotelId, hotelName: config.name }
      );
    }

    return { jobId, hotelId };
  }

  static async getProvisioningStatus(jobId: string) {
    const jobRes = await db.query(
      `SELECT pj.*, pt.tasks_completed, pt.tasks_total
       FROM provisioning_jobs pj
       LEFT JOIN (
         SELECT job_id,
           COUNT(*) FILTER (WHERE status = 'completed') as tasks_completed,
           COUNT(*) as tasks_total
         FROM provisioning_tasks GROUP BY job_id
       ) pt ON pt.job_id = pj.id
       WHERE pj.id = $1`,
      [jobId]
    );
    if (jobRes.rows.length === 0) return null;

    const tasksRes = await db.query(
      `SELECT * FROM provisioning_tasks WHERE job_id = $1 ORDER BY created_at`,
      [jobId]
    );
    return { ...jobRes.rows[0], tasks: tasksRes.rows };
  }

  static async getTemplates(agencyId?: string) {
    if (agencyId) {
      const res = await db.query(
        `SELECT * FROM provisioning_templates
         WHERE agency_id = $1 OR is_global = TRUE
         ORDER BY is_global DESC, name`,
        [agencyId]
      );
      return res.rows;
    }
    const res = await db.query(
      `SELECT * FROM provisioning_templates WHERE is_global = TRUE ORDER BY name`
    );
    return res.rows;
  }

  static async createTemplate(data: {
    agency_id?: string;
    name: string;
    description?: string;
    category: string;
    config: Record<string, any>;
    created_by?: string;
  }) {
    const res = await db.query(
      `INSERT INTO provisioning_templates (agency_id, name, description, category, config, created_by, is_global)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [data.agency_id || null, data.name, data.description || null, data.category,
       JSON.stringify(data.config), data.created_by || null, !data.agency_id]
    );
    return res.rows[0];
  }

  static async cloneHotel(sourceHotelId: string, newName: string, agencyId?: string) {
    const sourceRes = await db.query('SELECT * FROM hotels WHERE id = $1', [sourceHotelId]);
    if (sourceRes.rows.length === 0) throw new Error('Source hotel not found');
    const source = sourceRes.rows[0];

    return this.startProvisioning({
      name: newName,
      address: source.address,
      region_code: source.region_code,
      agency_id: agencyId || source.agency_id,
    });
  }

  private static async executeNextSteps(jobId: string, hotelId: string, config: ProvisioningConfig) {
    for (const step of PROVISIONING_STEPS) {
      try {
        await db.query(
          `INSERT INTO provisioning_tasks (job_id, task_name, task_group, status)
           VALUES ($1, $2, $3, 'running')`,
          [jobId, step.name, step.group]
        );

        await this.executeStep(step.name, hotelId, config);

        await db.query(
          `UPDATE provisioning_tasks SET status = 'completed', progress = 100, completed_at = CURRENT_TIMESTAMP
           WHERE job_id = $1 AND task_name = $2`,
          [jobId, step.name]
        );

        const progress = Math.round(
          (PROVISIONING_STEPS.indexOf(step) + 1) / PROVISIONING_STEPS.length * 100
        );
        await db.query(
          `UPDATE provisioning_jobs SET progress = $1 WHERE id = $2`,
          [progress, jobId]
        );
      } catch (err: any) {
        logger.error({ jobId, hotelId, step: step.name, err }, 'Provisioning step failed');
        await db.query(
          `UPDATE provisioning_tasks SET status = 'failed', error_message = $1, completed_at = CURRENT_TIMESTAMP
           WHERE job_id = $2 AND task_name = $3`,
          [err.message, jobId, step.name]
        );
        await db.query(
          `UPDATE provisioning_jobs SET status = 'failed', progress = $1, error_message = $2, completed_at = CURRENT_TIMESTAMP
           WHERE id = $3`,
          [Math.round(PROVISIONING_STEPS.indexOf(step) / PROVISIONING_STEPS.length * 100), err.message, jobId]
        );
        return;
      }
    }

    await db.query(
      `UPDATE hotels SET status = 'active' WHERE id = $1`,
      [hotelId]
    );
    await db.query(
      `UPDATE provisioning_jobs SET status = 'completed', progress = 100, completed_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [jobId]
    );
    logger.info({ jobId, hotelId }, 'Hotel provisioning completed');
  }

  private static async executeStep(stepName: string, hotelId: string, config: ProvisioningConfig) {
    switch (stepName) {
      case 'create_hotel':
        break;

      case 'create_admin_user':
        if (config.admin_email) {
          const { hashPassword } = await import('../../lib/auth');
          const hashed = crypto.createHash('sha256').update(config.admin_password || 'changeme123').digest('hex');
          await db.query(
            `INSERT INTO users (email, password_hash, role, hotel_id, name, agency_id)
             VALUES ($1, $2, 'Hotel Admin', $3, $4, $5)`,
            [config.admin_email, hashed, hotelId, 'Admin', config.agency_id || null]
          );
        }
        break;

      case 'setup_room_types': {
        const defaultTypes = [
          { name: 'Standard Room', capacity: 2, base_price: 100 },
          { name: 'Deluxe Room', capacity: 2, base_price: 180 },
          { name: 'Suite', capacity: 4, base_price: 350 },
        ];
        for (const rt of defaultTypes) {
          await db.query(
            `INSERT INTO room_types (hotel_id, name, capacity, base_price)
             VALUES ($1, $2, $3, $4)`,
            [hotelId, rt.name, rt.capacity, rt.base_price]
          );
        }
        break;
      }

      case 'setup_rooms': {
        const typesRes = await db.query('SELECT id FROM room_types WHERE hotel_id = $1 ORDER BY base_price', [hotelId]);
        const roomCount = config.room_count || 20;
        let roomNumber = 101;
        for (let i = 0; i < roomCount; i++) {
          const typeIdx = i % typesRes.rows.length;
          await db.query(
            `INSERT INTO rooms (hotel_id, room_number, room_type_id, status)
             VALUES ($1, $2, $3, 'available')`,
            [hotelId, String(roomNumber++), typesRes.rows[typeIdx].id]
          );
        }
        break;
      }

      case 'setup_staff': {
        const roles = ['Receptionist', 'Housekeeping Staff', 'Maintenance Staff'];
        for (const role of roles) {
          const staffEmail = `${role.toLowerCase().replace(/\s+/g, '.')}@${config.name.toLowerCase().replace(/\s+/g, '')}.com`;
          const hashed = crypto.createHash('sha256').update('staff123').digest('hex');
          await db.query(
            `INSERT INTO users (email, password_hash, role, hotel_id, agency_id)
             VALUES ($1, $2, $3, $4, $5)`,
            [staffEmail, hashed, role, hotelId, config.agency_id || null]
          );
        }
        break;
      }

      case 'setup_ai_persona':
        await db.query(
          `INSERT INTO ai_personas (hotel_id, name, display_name, tone, greeting_message, is_default, is_active)
           VALUES ($1, $2, $3, 'professional', $4, TRUE, TRUE)`,
          [hotelId, `${config.name} Assistant`, `${config.name} Assistant`,
           `Welcome to ${config.name}! How can I assist you today?`]
        );
        break;

      case 'setup_knowledge_base':
        break;

      case 'setup_whatsapp':
        break;

      case 'setup_branding':
        await db.query(
          `INSERT INTO brand_themes (hotel_id, name, is_default, is_active)
           VALUES ($1, 'Default', TRUE, TRUE)`,
          [hotelId]
        );
        break;

      case 'setup_revenue_rules':
        break;

      case 'setup_crm':
        break;

      case 'setup_campaigns':
        break;
    }
  }
}
