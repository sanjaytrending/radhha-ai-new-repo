import { db } from '@/lib/db/client';
import { createPaymentOrder } from '@/lib/payments/razorpay';
import Razorpay from 'razorpay';

function getRazorpayClient(): Razorpay {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    throw new Error('RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be configured.');
  }
  return new Razorpay({ key_id: keyId, key_secret: keySecret });
}

export interface PaymentLinkResult {
  id: string;
  hotelId: string;
  bookingId: string | null;
  guestId: string;
  conversationId: string | null;
  amount: number;
  purpose: string;
  status: string;
  paymentUrl: string | null;
  razorpayOrderId: string | null;
  expiresAt: string | null;
  paidAt: string | null;
  createdAt: string;
}

export async function createPaymentLink(
  hotelId: string,
  bookingId: string,
  guestId: string,
  conversationId: string | null,
  amount: number,
  purpose: 'deposit' | 'full_payment' | 'balance' | 'refund' | 'other',
  expiresInHours: number = 48
): Promise<PaymentLinkResult> {
  const amountInPaise = Math.round(amount * 100);
  const order = await createPaymentOrder(bookingId, amountInPaise, 'INR', {
    hotel_id: hotelId,
    purpose,
  });

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
  if (process.env.NODE_ENV === 'production' && appUrl.includes('localhost')) {
    throw new Error('NEXT_PUBLIC_APP_URL must be set in production — payment links cannot use localhost');
  }
  const paymentUrl = `${appUrl}/payment/${order.orderId}`;

  const expiresAt = new Date(Date.now() + expiresInHours * 60 * 60 * 1000).toISOString();

  const res = await db.tenantQuery(
    hotelId,
    `INSERT INTO payment_links (hotel_id, booking_id, guest_id, conversation_id, amount, purpose, status, payment_url, razorpay_order_id, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7, $8, $9)
     RETURNING id, hotel_id, booking_id, guest_id, conversation_id, amount, purpose, status, payment_url, razorpay_order_id, expires_at, paid_at, created_at`,
    [hotelId, bookingId, guestId, conversationId, amount, purpose, paymentUrl, order.orderId, expiresAt]
  );

  const row = res.rows[0];
  return mapRow(row);
}

export async function getPaymentLink(hotelId: string, linkId: string): Promise<PaymentLinkResult | null> {
  const res = await db.tenantQuery(
    hotelId,
    `SELECT id, hotel_id, booking_id, guest_id, conversation_id, amount, purpose, status, payment_url, razorpay_order_id, expires_at, paid_at, created_at
     FROM payment_links WHERE id = $1 AND hotel_id = $2`,
    [linkId, hotelId]
  );

  if (res.rowCount === 0) return null;
  return mapRow(res.rows[0]);
}

export async function listPaymentLinks(
  hotelId: string,
  filters?: {
    status?: string;
    purpose?: string;
    bookingId?: string;
    limit?: number;
    offset?: number;
  }
): Promise<PaymentLinkResult[]> {
  let sql = `
    SELECT id, hotel_id, booking_id, guest_id, conversation_id, amount, purpose, status, payment_url, razorpay_order_id, expires_at, paid_at, created_at
    FROM payment_links WHERE hotel_id = $1
  `;
  const params: any[] = [hotelId];
  let idx = 2;

  if (filters?.status) {
    sql += ` AND status = $${idx++}`;
    params.push(filters.status);
  }
  if (filters?.purpose) {
    sql += ` AND purpose = $${idx++}`;
    params.push(filters.purpose);
  }
  if (filters?.bookingId) {
    sql += ` AND booking_id = $${idx++}`;
    params.push(filters.bookingId);
  }

  sql += ' ORDER BY created_at DESC';

  if (filters?.limit) {
    sql += ` LIMIT $${idx++}`;
    params.push(filters.limit);
  }
  if (filters?.offset) {
    sql += ` OFFSET $${idx++}`;
    params.push(filters.offset);
  }

  const res = await db.tenantQuery(hotelId, sql, params);
  return res.rows.map(mapRow);
}

export async function checkPaymentStatus(linkId: string): Promise<{ status: string; paid: boolean }> {
  const lookupRes = await db.query(
    `SELECT hotel_id, razorpay_order_id, status FROM payment_links WHERE id = $1`,
    [linkId]
  );

  if (lookupRes.rowCount === 0) throw new Error('Payment link not found.');

  const { hotel_id, razorpay_order_id, status: currentStatus } = lookupRes.rows[0];
  if (!razorpay_order_id) throw new Error('Payment link has no Razorpay order reference.');

  const rz = getRazorpayClient();
  const order = await rz.orders.fetch(razorpay_order_id);

  const isPaid = order.status === 'paid';

  if (isPaid && currentStatus !== 'paid') {
    await db.tenantQuery(
      hotel_id,
      `UPDATE payment_links SET status = 'paid', paid_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
      [linkId]
    );
  }

  return { status: order.status, paid: isPaid };
}

export async function expireStaleLinks(): Promise<number> {
  const res = await db.query(
    `UPDATE payment_links SET status = 'expired', updated_at = CURRENT_TIMESTAMP
     WHERE status = 'pending' AND expires_at < CURRENT_TIMESTAMP
     RETURNING id`
  );
  return res.rowCount || 0;
}

function mapRow(row: any): PaymentLinkResult {
  return {
    id: row.id,
    hotelId: row.hotel_id,
    bookingId: row.booking_id,
    guestId: row.guest_id,
    conversationId: row.conversation_id,
    amount: parseFloat(row.amount),
    purpose: row.purpose,
    status: row.status,
    paymentUrl: row.payment_url,
    razorpayOrderId: row.razorpay_order_id,
    expiresAt: row.expires_at,
    paidAt: row.paid_at,
    createdAt: row.created_at,
  };
}
