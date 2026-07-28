import { db } from '../db/client';
import { logger } from '../logger';
import { CurrencyService } from './currency';

export class BillingService {
  static async getPlans(category?: string) {
    let query = 'SELECT * FROM billing_plans WHERE is_active = TRUE';
    const params: any[] = [];
    if (category) {
      params.push(category);
      query += ` AND category = $${params.length}`;
    }
    query += ' ORDER BY sort_order, base_price';
    const res = await db.query(query, params);
    return res.rows;
  }

  static async getPlan(planCode: string) {
    const res = await db.query('SELECT * FROM billing_plans WHERE plan_code = $1', [planCode]);
    return res.rows[0] || null;
  }

  static async createPlan(data: {
    plan_code: string;
    name: string;
    description?: string;
    category: string;
    billing_cycle: string;
    base_price: number;
    currency?: string;
    features?: string[];
    limits?: Record<string, any>;
  }) {
    const res = await db.query(
      `INSERT INTO billing_plans (plan_code, name, description, category, billing_cycle, base_price, currency, features, limits)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (plan_code) DO UPDATE SET
         name = $2, description = $3, base_price = $6, features = $8, limits = $9, updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [
        data.plan_code, data.name, data.description || null, data.category,
        data.billing_cycle, data.base_price, data.currency || 'USD',
        JSON.stringify(data.features || []), JSON.stringify(data.limits || {}),
      ]
    );
    return res.rows[0];
  }

  static async createSubscription(data: {
    hotel_id?: string;
    agency_id?: string;
    plan_id: string;
    billing_cycle?: string;
    trial_days?: number;
  }) {
    const plan = await db.query('SELECT * FROM billing_plans WHERE id = $1', [data.plan_id]);
    if (plan.rows.length === 0) throw new Error('Plan not found');

    const now = new Date();
    const periodEnd = new Date(now);
    const cycle = data.billing_cycle || plan.rows[0].billing_cycle;
    switch (cycle) {
      case 'weekly': periodEnd.setDate(periodEnd.getDate() + 7); break;
      case 'monthly': periodEnd.setMonth(periodEnd.getMonth() + 1); break;
      case 'quarterly': periodEnd.setMonth(periodEnd.getMonth() + 3); break;
      case 'annual': periodEnd.setFullYear(periodEnd.getFullYear() + 1); break;
    }

    let trialEnd: Date | null = null;
    if (data.trial_days) {
      trialEnd = new Date(now);
      trialEnd.setDate(trialEnd.getDate() + data.trial_days);
    }

    const res = await db.query(
      `INSERT INTO subscriptions (hotel_id, agency_id, plan_id, status, current_period_start, current_period_end, trial_end)
       VALUES ($1, $2, $3, 'active', $4, $5, $6)
       RETURNING *`,
      [
        data.hotel_id || null, data.agency_id || null, data.plan_id,
        now.toISOString().split('T')[0], periodEnd.toISOString().split('T')[0],
        trialEnd?.toISOString().split('T')[0] || null,
      ]
    );

    if (data.hotel_id) {
      await db.query('UPDATE hotels SET subscription_plan_id = $1 WHERE id = $2', [data.plan_id, data.hotel_id]);
    }

    logger.info({ subscriptionId: res.rows[0].id, plan: plan.rows[0].plan_code }, 'Subscription created');
    return res.rows[0];
  }

  static async getSubscription(id: string) {
    const res = await db.query(
      `SELECT s.*, bp.name as plan_name, bp.plan_code, bp.base_price, bp.currency, bp.features, bp.limits
       FROM subscriptions s
       JOIN billing_plans bp ON bp.id = s.plan_id
       WHERE s.id = $1`,
      [id]
    );
    return res.rows[0] || null;
  }

  static async getHotelSubscription(hotelId: string) {
    const res = await db.query(
      `SELECT s.*, bp.name as plan_name, bp.plan_code, bp.base_price, bp.currency, bp.features, bp.limits
       FROM subscriptions s
       JOIN billing_plans bp ON bp.id = s.plan_id
       WHERE s.hotel_id = $1 AND s.status IN ('active', 'past_due', 'trialing')
       LIMIT 1`,
      [hotelId]
    );
    return res.rows[0] || null;
  }

  static async getAgencySubscription(agencyId: string) {
    const res = await db.query(
      `SELECT s.*, bp.name as plan_name, bp.plan_code, bp.base_price, bp.currency, bp.features, bp.limits
       FROM subscriptions s
       JOIN billing_plans bp ON bp.id = s.plan_id
       WHERE s.agency_id = $1 AND s.status IN ('active', 'past_due', 'trialing')
       LIMIT 1`,
      [agencyId]
    );
    return res.rows[0] || null;
  }

  static async cancelSubscription(id: string) {
    await db.query(
      `UPDATE subscriptions SET status = 'canceled', canceled_at = CURRENT_TIMESTAMP, auto_renew = FALSE WHERE id = $1`,
      [id]
    );
  }

  static async pauseSubscription(id: string) {
    await db.query(
      `UPDATE subscriptions SET status = 'suspended' WHERE id = $1`,
      [id]
    );
  }

  static async resumeSubscription(id: string) {
    await db.query(
      `UPDATE subscriptions SET status = 'active' WHERE id = $1`,
      [id]
    );
  }

  static async autoRenewSubscriptions() {
    const expiring = await db.query(
      `SELECT s.*, bp.base_price, bp.currency FROM subscriptions s
       JOIN billing_plans bp ON bp.id = s.plan_id
       WHERE s.status = 'active' AND s.auto_renew = TRUE
         AND s.current_period_end <= CURRENT_DATE + INTERVAL '1 day'`
    );

    for (const sub of expiring.rows) {
      const now = new Date();
      const periodEnd = new Date(now);
      periodEnd.setMonth(periodEnd.getMonth() + 1);

      await db.query(
        `UPDATE subscriptions SET
           current_period_start = $1,
           current_period_end = $2,
           updated_at = CURRENT_TIMESTAMP
         WHERE id = $3`,
        [now.toISOString().split('T')[0], periodEnd.toISOString().split('T')[0], sub.id]
      );

      await this.generateInvoice({
        hotel_id: sub.hotel_id,
        agency_id: sub.agency_id,
        subscription_id: sub.id,
        currency: sub.currency,
        line_items: [{ description: `${sub.plan_code} - Renewal`, quantity: 1, unit_price: parseFloat(sub.base_price), amount: parseFloat(sub.base_price) }],
      });
    }

    return { renewed: expiring.rows.length };
  }

  static async checkOverdueSubscriptions() {
    const overdue = await db.query(
      `SELECT * FROM subscriptions
       WHERE status = 'active' AND current_period_end < CURRENT_DATE - INTERVAL '3 days'`
    );

    for (const sub of overdue.rows) {
      await db.query(
        `UPDATE subscriptions SET status = 'past_due' WHERE id = $1`,
        [sub.id]
      );

      const daysOverdue = Math.floor((Date.now() - new Date(sub.current_period_end).getTime()) / (1000 * 60 * 60 * 24));
      if (daysOverdue >= 30) {
        await db.query(`UPDATE subscriptions SET status = 'suspended' WHERE id = $1`, [sub.id]);
        if (sub.hotel_id) {
          await db.query('UPDATE hotels SET status = $1 WHERE id = $2', ['suspended', sub.hotel_id]);
        }
        logger.warn({ subscriptionId: sub.id, hotelId: sub.hotel_id }, 'Subscription suspended for non-payment');
      }
    }

    return { past_due: overdue.rows.length };
  }

  static async generateInvoice(data: {
    hotel_id?: string;
    agency_id?: string;
    subscription_id?: string;
    currency?: string;
    line_items: Array<{ description: string; quantity: number; unit_price: number; amount: number }>;
  }) {
    const invoiceNumber = `INV-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const subtotal = data.line_items.reduce((sum, item) => sum + item.amount, 0);

    let taxAmount = 0;
    if (data.hotel_id) {
      const taxCalc = await CurrencyService.calculateTax(subtotal, data.hotel_id);
      taxAmount = taxCalc.taxAmount;
    }

    const total = subtotal + taxAmount;
    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + 15);

    const res = await db.query(
      `INSERT INTO invoices (hotel_id, agency_id, subscription_id, invoice_number, status, currency, subtotal, tax_amount, total_amount, due_date, line_items)
       VALUES ($1, $2, $3, $4, 'pending', $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [
        data.hotel_id || null, data.agency_id || null, data.subscription_id || null,
        invoiceNumber, data.currency || 'USD', subtotal, taxAmount, total,
        dueDate.toISOString().split('T')[0], JSON.stringify(data.line_items),
      ]
    );

    return res.rows[0];
  }

  static async getInvoices(hotelId?: string, agencyId?: string, status?: string) {
    let query = 'SELECT * FROM invoices WHERE 1=1';
    const params: any[] = [];

    if (hotelId) { params.push(hotelId); query += ` AND hotel_id = $${params.length}`; }
    if (agencyId) { params.push(agencyId); query += ` AND agency_id = $${params.length}`; }
    if (status) { params.push(status); query += ` AND status = $${params.length}`; }

    query += ' ORDER BY created_at DESC LIMIT 50';
    const res = await db.query(query, params);
    return res.rows;
  }

  static async markInvoicePaid(invoiceId: string, paymentMethod?: string, paymentIntentId?: string) {
    const res = await db.query(
      `UPDATE invoices SET status = 'paid', amount_paid = total_amount, paid_at = CURRENT_TIMESTAMP,
         payment_method = $2, payment_intent_id = $3, updated_at = CURRENT_TIMESTAMP
       WHERE id = $1 RETURNING *`,
      [invoiceId, paymentMethod || null, paymentIntentId || null]
    );
    return res.rows[0];
  }

  static async recordUsage(data: {
    hotel_id: string;
    category: string;
    usage_amount: number;
    unit: string;
    rate?: number;
    metadata?: Record<string, any>;
  }) {
    const res = await db.query(
      `INSERT INTO usage_records (hotel_id, billing_period_start, billing_period_end, category, usage_amount, unit, rate, total_cost)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        data.hotel_id,
        new Date().toISOString().split('T')[0],
        new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        data.category, data.usage_amount, data.unit,
        data.rate || 0, (data.usage_amount * (data.rate || 0)),
      ]
    );
    return res.rows[0];
  }

  static async getUsageSummary(hotelId: string, periodStart: string, periodEnd: string) {
    const res = await db.query(
      `SELECT category, SUM(usage_amount) as total_usage, SUM(total_cost) as total_cost
       FROM usage_records
       WHERE hotel_id = $1 AND billing_period_start >= $2 AND billing_period_end <= $3
       GROUP BY category`,
      [hotelId, periodStart, periodEnd]
    );
    return res.rows;
  }

  static async createLicense(data: {
    hotel_id?: string;
    agency_id?: string;
    plan_id?: string;
    max_activations?: number;
    metadata?: Record<string, any>;
  }) {
    const licenseKey = `JJNEXUS-${crypto.randomBytes(8).toString('hex').toUpperCase()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const res = await db.query(
      `INSERT INTO license_keys (license_key, hotel_id, agency_id, plan_id, max_activations, metadata)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        licenseKey, data.hotel_id || null, data.agency_id || null,
        data.plan_id || null, data.max_activations || 1,
        JSON.stringify(data.metadata || {}),
      ]
    );
    return res.rows[0];
  }

  static async validateLicense(licenseKey: string) {
    const res = await db.query(
      `SELECT * FROM license_keys
       WHERE license_key = $1 AND status = 'active' AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)`,
      [licenseKey]
    );
    if (res.rows.length === 0) return null;

    const license = res.rows[0];
    if (license.activation_count >= license.max_activations) return null;

    await db.query(
      `UPDATE license_keys SET activation_count = activation_count + 1, activated_at = COALESCE(activated_at, CURRENT_TIMESTAMP) WHERE id = $1`,
      [license.id]
    );
    return license;
  }
}

import crypto from 'crypto';
