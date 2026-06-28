/**
 * Radha AI — Razorpay Payment Gateway Integration
 */

import Razorpay from 'razorpay';
import crypto from 'crypto';

function getRazorpayClient(): Razorpay {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    throw new Error('RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be configured.');
  }
  return new Razorpay({ key_id: keyId, key_secret: keySecret });
}

export interface RazorpayOrderResult {
  orderId: string;
  amount: number;
  currency: string;
  keyId: string;
}

/**
 * Creates a Razorpay payment order linked to a booking.
 * Amount must be provided in the smallest currency unit (paise for INR).
 */
export async function createPaymentOrder(
  bookingId: string,
  amountInPaise: number,
  currency: string = 'INR',
  notes: Record<string, string> = {}
): Promise<RazorpayOrderResult> {
  const rz = getRazorpayClient();
  const order = await rz.orders.create({
    amount: amountInPaise,
    currency,
    receipt: `booking_${bookingId.substring(0, 20)}`,
    notes: { booking_id: bookingId, ...notes },
  });

  return {
    orderId: order.id,
    amount: order.amount as number,
    currency: order.currency,
    keyId: process.env.RAZORPAY_KEY_ID!,
  };
}

/**
 * Verifies Razorpay payment signature using HMAC-SHA256.
 * This MUST be called server-side before marking any payment as successful.
 */
export function verifyPaymentSignature(
  razorpayOrderId: string,
  razorpayPaymentId: string,
  razorpaySignature: string
): boolean {
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keySecret) {
    throw new Error('RAZORPAY_KEY_SECRET is not configured.');
  }
  const body = `${razorpayOrderId}|${razorpayPaymentId}`;
  const expectedSig = crypto
    .createHmac('sha256', keySecret)
    .update(body)
    .digest('hex');

  if (razorpaySignature.length !== expectedSig.length) {
    return false;
  }

  return crypto.timingSafeEqual(
    Buffer.from(razorpaySignature),
    Buffer.from(expectedSig)
  );
}

/**
 * Verifies a Razorpay webhook signature.
 */
export function verifyWebhookSignature(rawBody: string, signature: string): boolean {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) {
    throw new Error('RAZORPAY_WEBHOOK_SECRET is not configured.');
  }
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');

  if (signature.length !== expectedSig.length) {
    return false;
  }

  return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSig));
}

/**
 * Initiates a refund for a captured payment.
 */
export async function initiateRefund(
  paymentId: string,
  amountInPaise: number,
  reason: string = 'customer_request'
): Promise<{ refundId: string; amount: number; status: string }> {
  const rz = getRazorpayClient();
  const refund = await rz.payments.refund(paymentId, {
    amount: amountInPaise,
    notes: { reason },
  });
  return {
    refundId: refund.id,
    amount: refund.amount as number,
    status: refund.status,
  };
}

/**
 * Fetches a Razorpay payment by ID.
 */
export async function fetchPayment(paymentId: string): Promise<any> {
  const rz = getRazorpayClient();
  return rz.payments.fetch(paymentId);
}
