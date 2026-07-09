import { db } from '@/lib/db/client';
import crypto from 'node:crypto';

export interface CouponInput {
  discount_type: 'percentage' | 'fixed';
  discount_value: number;
  min_booking_amount?: number;
  max_discount?: number;
  usage_limit?: number;
  valid_from: string;
  valid_until: string;
  guest_id?: string;
}

function generateCouponCode(length: number = 10): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = crypto.randomBytes(length);
  let code = '';
  for (let i = 0; i < length; i++) {
    code += chars[bytes[i] % chars.length];
  }
  return code;
}

export async function createCoupon(
  hotelId: string,
  data: CouponInput & { campaign_id?: string; code?: string }
) {
  const code = data.code || generateCouponCode();

  const sql = `
    INSERT INTO coupons (hotel_id, campaign_id, code, discount_type, discount_value, min_booking_amount, max_discount, usage_limit, valid_from, valid_until, guest_id)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
    RETURNING id, hotel_id, campaign_id, code, discount_type, discount_value, min_booking_amount, max_discount, usage_limit, used_count, valid_from, valid_until, guest_id, is_active, created_at
  `;
  const result = await db.tenantQuery(hotelId, sql, [
    hotelId,
    data.campaign_id || null,
    code,
    data.discount_type,
    data.discount_value,
    data.min_booking_amount || null,
    data.max_discount || null,
    data.usage_limit || null,
    data.valid_from,
    data.valid_until,
    data.guest_id || null,
  ]);

  return result.rows[0];
}

export async function validateCoupon(
  code: string,
  bookingAmount: number
): Promise<{
  valid: boolean;
  coupon?: any;
  discount_amount?: number;
  error?: string;
}> {
  const lookupRes = await db.query('SELECT hotel_id FROM coupons WHERE code = $1', [code]);
  const hotelId = lookupRes.rows[0]?.hotel_id;
  if (!hotelId) {
    return { valid: false, error: 'Coupon not found.' };
  }

  const sql = `
    SELECT * FROM coupons
    WHERE code = $1 AND hotel_id = $2 AND is_active = TRUE
    LIMIT 1
  `;
  const result = await db.tenantQuery(hotelId, sql, [code, hotelId]);

  if (result.rowCount === 0) {
    return { valid: false, error: 'Coupon not found or inactive.' };
  }

  const coupon = result.rows[0];

  const now = new Date();
  const validFrom = new Date(coupon.valid_from);
  const validUntil = new Date(coupon.valid_until);

  if (now < validFrom) {
    return { valid: false, error: 'Coupon is not yet valid.' };
  }

  if (now > validUntil) {
    return { valid: false, error: 'Coupon has expired.' };
  }

  if (coupon.usage_limit && coupon.used_count >= coupon.usage_limit) {
    return { valid: false, error: 'Coupon usage limit reached.' };
  }

  if (coupon.min_booking_amount && bookingAmount < parseFloat(coupon.min_booking_amount)) {
    return { valid: false, error: `Minimum booking amount of ${coupon.min_booking_amount} required.` };
  }

  let discountAmount = 0;
  if (coupon.discount_type === 'percentage') {
    discountAmount = (bookingAmount * parseFloat(coupon.discount_value)) / 100;
    if (coupon.max_discount && discountAmount > parseFloat(coupon.max_discount)) {
      discountAmount = parseFloat(coupon.max_discount);
    }
  } else {
    discountAmount = Math.min(parseFloat(coupon.discount_value), bookingAmount);
  }

  return {
    valid: true,
    coupon,
    discount_amount: Math.round(discountAmount * 100) / 100,
  };
}

export async function applyCoupon(
  code: string,
  bookingId: string
): Promise<{ success: boolean; error?: string }> {
  const lookupRes = await db.query('SELECT hotel_id FROM coupons WHERE code = $1', [code]);
  const hotelId = lookupRes.rows[0]?.hotel_id;
  if (!hotelId) {
    return { success: false, error: 'Coupon not found.' };
  }

  return db.tenantTransaction(hotelId, async (client) => {
    const couponRes = await client.query(
      'SELECT * FROM coupons WHERE code = $1 AND hotel_id = $2 AND is_active = TRUE FOR UPDATE',
      [code, hotelId]
    );

    if (couponRes.rowCount === 0) {
      throw new Error('Coupon not found or inactive.');
    }

    const coupon = couponRes.rows[0];

    if (coupon.usage_limit && coupon.used_count >= coupon.usage_limit) {
      throw new Error('Coupon usage limit reached.');
    }

    const bookingRes = await client.query(
      'SELECT total_amount FROM bookings WHERE id = $1 AND hotel_id = $2 FOR UPDATE',
      [bookingId, hotelId]
    );

    if (bookingRes.rowCount === 0) {
      throw new Error('Booking not found.');
    }

    const bookingAmount = parseFloat(bookingRes.rows[0].total_amount);

    let discountAmount = 0;
    if (coupon.discount_type === 'percentage') {
      discountAmount = (bookingAmount * parseFloat(coupon.discount_value)) / 100;
      if (coupon.max_discount && discountAmount > parseFloat(coupon.max_discount)) {
        discountAmount = parseFloat(coupon.max_discount);
      }
    } else {
      discountAmount = Math.min(parseFloat(coupon.discount_value), bookingAmount);
    }

    discountAmount = Math.round(discountAmount * 100) / 100;

    await client.query(
      `UPDATE bookings SET discount_amount = discount_amount + $1, total_amount = total_amount - $1 WHERE id = $2`,
      [discountAmount, bookingId]
    );

    await client.query(
      `UPDATE coupons SET used_count = used_count + 1 WHERE id = $1`,
      [coupon.id]
    );

    return { success: true };
  });
}

export async function getGuestCoupons(guestId: string) {
  const lookupRes = await db.query('SELECT hotel_id FROM guests WHERE id = $1', [guestId]);
  const hotelId = lookupRes.rows[0]?.hotel_id;
  if (!hotelId) return [];

  const sql = `
    SELECT * FROM coupons
    WHERE hotel_id = $1 AND (guest_id = $2 OR guest_id IS NULL)
      AND is_active = TRUE
      AND valid_from <= CURRENT_TIMESTAMP
      AND valid_until >= CURRENT_TIMESTAMP
      AND (usage_limit IS NULL OR used_count < usage_limit)
    ORDER BY valid_until ASC
  `;
  const result = await db.tenantQuery(hotelId, sql, [hotelId, guestId]);
  return result.rows;
}

export async function generateCampaignCoupons(
  campaignId: string,
  count: number,
  discountType: 'percentage' | 'fixed',
  discountValue: number,
  options?: {
    minBookingAmount?: number;
    maxDiscount?: number;
    usageLimit?: number;
    validFrom?: string;
    validUntil?: string;
  }
) {
  const lookupRes = await db.query('SELECT hotel_id, valid_from, valid_until FROM campaigns WHERE id = $1', [campaignId]);
  if (lookupRes.rowCount === 0) throw new Error('Campaign not found');

  const { hotel_id: hotelId, valid_from: defaultValidFrom, valid_until: defaultValidUntil } = lookupRes.rows[0];

  const coupons: any[] = [];
  const batchSize = 100;

  for (let i = 0; i < count; i += batchSize) {
    const currentBatch = Math.min(batchSize, count - i);
    const values: string[] = [];
    const params: any[] = [];

    for (let j = 0; j < currentBatch; j++) {
      const code = generateCouponCode();
      const baseIdx = j * 10;
      values.push(`($${baseIdx + 1}, $${baseIdx + 2}, $${baseIdx + 3}, $${baseIdx + 4}, $${baseIdx + 5}, $${baseIdx + 6}, $${baseIdx + 7}, $${baseIdx + 8}, $${baseIdx + 9}, $${baseIdx + 10})`);
      params.push(
        hotelId,
        campaignId,
        code,
        discountType,
        discountValue,
        options?.minBookingAmount || null,
        options?.maxDiscount || null,
        options?.usageLimit || 1,
        options?.validFrom || defaultValidFrom,
        options?.validUntil || defaultValidUntil
      );
    }

    const sql = `
      INSERT INTO coupons (hotel_id, campaign_id, code, discount_type, discount_value, min_booking_amount, max_discount, usage_limit, valid_from, valid_until)
      VALUES ${values.join(', ')}
      ON CONFLICT (code) DO NOTHING
      RETURNING id, code, discount_type, discount_value, valid_from, valid_until
    `;

    const result = await db.tenantQuery(hotelId, sql, params);
    coupons.push(...result.rows);
  }

  return coupons;
}
