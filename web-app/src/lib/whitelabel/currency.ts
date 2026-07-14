import { db } from '../db/client';

export class CurrencyService {
  static async getCurrencies() {
    const res = await db.query('SELECT * FROM currencies WHERE is_active = TRUE ORDER BY sort_order');
    return res.rows;
  }

  static async getCurrency(code: string) {
    const res = await db.query('SELECT * FROM currencies WHERE code = $1', [code]);
    return res.rows[0] || null;
  }

  static async getPreferences(hotelId?: string, agencyId?: string) {
    if (hotelId) {
      const res = await db.query('SELECT * FROM currency_preferences WHERE hotel_id = $1', [hotelId]);
      return res.rows[0] || null;
    }
    if (agencyId) {
      const res = await db.query('SELECT * FROM currency_preferences WHERE agency_id = $1', [agencyId]);
      return res.rows[0] || null;
    }
    return null;
  }

  static async upsertPreferences(hotelId: string | undefined, agencyId: string | undefined, data: {
    base_currency: string;
    display_currency?: string;
    invoice_currency?: string;
    payment_currency?: string;
    auto_convert?: boolean;
  }) {
    if (hotelId) {
      const res = await db.query(
        `INSERT INTO currency_preferences (hotel_id, base_currency, display_currency, invoice_currency, payment_currency, auto_convert)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (hotel_id) DO UPDATE SET
           base_currency = $2,
           display_currency = COALESCE($3, currency_preferences.display_currency),
           invoice_currency = COALESCE($4, currency_preferences.invoice_currency),
           payment_currency = COALESCE($5, currency_preferences.payment_currency),
           auto_convert = COALESCE($6, currency_preferences.auto_convert),
           updated_at = CURRENT_TIMESTAMP
         RETURNING *`,
        [hotelId, data.base_currency, data.display_currency || data.base_currency,
         data.invoice_currency || data.base_currency, data.payment_currency || data.base_currency,
         data.auto_convert ?? true]
      );
      return res.rows[0];
    }
    if (agencyId) {
      const res = await db.query(
        `INSERT INTO currency_preferences (agency_id, base_currency, display_currency, invoice_currency, payment_currency, auto_convert)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (agency_id) DO UPDATE SET
           base_currency = $2,
           display_currency = COALESCE($3, currency_preferences.display_currency),
           invoice_currency = COALESCE($4, currency_preferences.invoice_currency),
           payment_currency = COALESCE($5, currency_preferences.payment_currency),
           auto_convert = COALESCE($6, currency_preferences.auto_convert),
           updated_at = CURRENT_TIMESTAMP
         RETURNING *`,
        [agencyId, data.base_currency, data.display_currency || data.base_currency,
         data.invoice_currency || data.base_currency, data.payment_currency || data.base_currency,
         data.auto_convert ?? true]
      );
      return res.rows[0];
    }
    return null;
  }

  static async getExchangeRate(from: string, to: string) {
    if (from === to) return { rate: 1, source: 'direct' };

    const res = await db.query(
      `SELECT * FROM exchange_rates
       WHERE from_currency = $1 AND to_currency = $2
       ORDER BY fetched_at DESC LIMIT 1`,
      [from, to]
    );
    return res.rows[0] || null;
  }

  static async convert(amount: number, from: string, to: string): Promise<{ amount: number; rate: number }> {
    if (from === to) return { amount, rate: 1 };

    const rate = await this.getExchangeRate(from, to);
    if (!rate) throw new Error(`No exchange rate found for ${from} to ${to}`);

    return { amount: Math.round(amount * rate.rate * 100) / 100, rate: rate.rate };
  }

  static async updateExchangeRate(from: string, to: string, rate: number, source?: string) {
    const res = await db.query(
      `INSERT INTO exchange_rates (from_currency, to_currency, rate, source)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [from, to, rate, source || 'manual']
    );
    return res.rows[0];
  }

  static async getTaxRules(hotelId?: string, regionCode?: string) {
    let query = 'SELECT * FROM tax_rules WHERE is_active = TRUE';
    const params: any[] = [];

    if (hotelId) {
      params.push(hotelId);
      query += ` AND (hotel_id = $${params.length} OR hotel_id IS NULL)`;
    }
    if (regionCode) {
      params.push(regionCode);
      query += ` AND (region_code = $${params.length} OR region_code IS NULL)`;
    }
    query += ' ORDER BY region_code NULLS LAST, name';

    const res = await db.query(query, params);
    return res.rows;
  }

  static async createTaxRule(data: {
    hotel_id?: string;
    agency_id?: string;
    region_code?: string;
    name: string;
    tax_type: string;
    rate: number;
    applies_to?: string[];
  }) {
    const res = await db.query(
      `INSERT INTO tax_rules (hotel_id, agency_id, region_code, name, tax_type, rate, applies_to)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [data.hotel_id || null, data.agency_id || null, data.region_code || null,
       data.name, data.tax_type, data.rate, JSON.stringify(data.applies_to || ['booking', 'service', 'product'])]
    );
    return res.rows[0];
  }

  static async calculateTax(amount: number, hotelId: string, category?: string): Promise<{ taxAmount: number; taxRules: any[] }> {
    const taxRules = await this.getTaxRules(hotelId);

    let totalTax = 0;
    const appliedRules: any[] = [];

    for (const rule of taxRules) {
      if (category && !rule.applies_to.includes(category)) continue;
      const taxAmount = rule.is_percentage ? amount * (rule.rate / 100) : rule.rate;
      totalTax += taxAmount;
      appliedRules.push({ name: rule.name, rate: rule.rate, amount: taxAmount });
    }

    return { taxAmount: Math.round(totalTax * 100) / 100, taxRules: appliedRules };
  }
}
