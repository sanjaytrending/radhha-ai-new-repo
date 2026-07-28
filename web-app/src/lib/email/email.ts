/**
 * JJ Nexus — Centralized Email Service
 * Handles email delivery using Resend as primary provider and SMTP (nodemailer) as fallback.
 * Implements exponential backoff retries, duplicate prevention, and operational email logging.
 */

import { Resend } from 'resend';
import nodemailer from 'nodemailer';
import { db } from '../db/client';
import { getChildLogger } from '../logger';
import {
  passwordResetTemplate,
  emailVerificationTemplate,
  bookingConfirmationTemplate,
  notificationTemplate,
  onboardingWelcomeTemplate,
  staffInvitationTemplate,
  paymentReceiptTemplate,
} from './templates';

const logger = getChildLogger('email-service');

export interface EmailPayload {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export interface BookingEmailData {
  guestName: string;
  hotelName: string;
  roomType: string;
  checkIn: string;
  checkOut: string;
  confirmationCode: string;
  totalAmount: string;
  currency?: string;
}

export interface PaymentReceiptEmailData {
  guestName: string;
  hotelName: string;
  bookingRef: string;
  paymentId: string;
  amount: string;
  currency: string;
  method: string;
  date: string;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Validates email format using standard regex.
 */
export function isValidEmail(email: string): boolean {
  if (!email || typeof email !== 'string') return false;
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email.trim());
}

/**
 * Check if the email was already sent to this recipient with the same subject in the last 5 minutes.
 */
async function isDuplicateEmail(recipient: string, subject: string, hotelId: string): Promise<boolean> {
  try {
    const query = `
      SELECT 1 FROM email_logs
      WHERE recipient = $1 AND subject = $2 AND hotel_id = $3 AND send_status = 'sent'
        AND timestamp >= CURRENT_TIMESTAMP - INTERVAL '5 minutes'
      LIMIT 1
    `;
    const res = await db.query(query, [
      recipient.toLowerCase().trim(),
      subject,
      (hotelId && hotelId.trim() !== '') ? hotelId : null
    ]);
    return res.rowCount !== null && res.rowCount > 0;
  } catch (err) {
    logger.error({ err }, 'Failed to check duplicate email status');
    return false; // Safe fallback: proceed with sending
  }
}

/**
 * Inserts a 'queued' log record into the email_logs table and returns its ID.
 */
export async function createEmailLogEntry(
  hotelId: string,
  recipient: string,
  subject: string
): Promise<string> {
  const query = `
    INSERT INTO email_logs (hotel_id, send_status, provider, recipient, subject)
    VALUES ($1, 'queued', 'resend', $2, $3)
    RETURNING id
  `;
  try {
    const cleanHotelId = (hotelId && hotelId.trim() !== '') ? hotelId : '';
    const res = await db.tenantQuery(cleanHotelId, query, [
      cleanHotelId || null,
      recipient.toLowerCase().trim(),
      subject
    ]);
    return res.rows[0].id;
  } catch (err) {
    logger.error({ err }, 'Failed to create queued email log entry');
    return '00000000-0000-0000-0000-000000000000';
  }
}

/**
 * Updates an existing log record's status in the email_logs table.
 */
export async function updateEmailLogStatus(
  hotelId: string,
  logId: string,
  status: 'queued' | 'processing' | 'sent' | 'failed',
  provider: 'resend' | 'smtp',
  errorMsg?: string
): Promise<void> {
  if (!logId || logId === '00000000-0000-0000-0000-000000000000') return;
  const query = `
    UPDATE email_logs
    SET send_status = $1, provider = $2, error = $3, timestamp = CURRENT_TIMESTAMP
    WHERE id = $4 AND hotel_id = $5
  `;
  try {
    const cleanHotelId = (hotelId && hotelId.trim() !== '') ? hotelId : '';
    await db.tenantQuery(cleanHotelId, query, [
      status,
      provider,
      errorMsg || null,
      logId,
      cleanHotelId || null
    ]);
  } catch (err) {
    logger.error({ err, logId, status }, 'Failed to update email log status');
  }
}

function getFromAddress(): string {
  return process.env.EMAIL_FROM || 'JJ Nexus <noreply@jjnexus.com>';
}

// ─── Resend Transporter ──────────────────────────────────────────────────────

async function sendViaResend(payload: EmailPayload): Promise<{ id: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    throw new Error('RESEND_API_KEY environment variable is not configured.');
  }
  const resend = new Resend(apiKey);
  const { data, error } = await resend.emails.send({
    from: getFromAddress(),
    to: payload.to.trim(),
    subject: payload.subject,
    html: payload.html,
    text: payload.text,
  });

  if (error) {
    throw new Error(`Resend API error: ${error.message}`);
  }

  return { id: data?.id || '' };
}

// ─── SMTP Fallback Transporter ───────────────────────────────────────────────

async function sendViaSMTP(payload: EmailPayload): Promise<void> {
  const host = process.env.SMTP_HOST;
  const port = parseInt(process.env.SMTP_PORT || '587');
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD;

  if (!host || !user || !pass) {
    throw new Error('SMTP configuration incomplete. Missing SMTP_HOST, SMTP_USER, or SMTP_PASSWORD.');
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  await transporter.sendMail({
    from: getFromAddress(),
    to: payload.to.trim(),
    subject: payload.subject,
    html: payload.html,
    text: payload.text,
  });
}

// ─── Core Sender with Retry and Fallback ────────────────────────────────────

async function sendWithRetryAndFallback(
  payload: EmailPayload,
  hotelId: string,
  logId: string
): Promise<{ provider: 'resend' | 'smtp'; messageId?: string }> {
  if (!isValidEmail(payload.to)) {
    await updateEmailLogStatus(hotelId, logId, 'failed', 'resend', `Invalid recipient email address: "${payload.to}"`);
    throw new Error(`Invalid recipient email address: "${payload.to}"`);
  }

  // Prevent duplicate sends
  const duplicate = await isDuplicateEmail(payload.to, payload.subject, hotelId);
  if (duplicate) {
    logger.warn({ recipient: payload.to, subject: payload.subject }, 'Duplicate send prevented within 5-minute window');
    await updateEmailLogStatus(hotelId, logId, 'failed', 'resend', `Duplicate send prevented for recipient: ${payload.to}`);
    throw new Error(`Duplicate send prevented for recipient: ${payload.to}`);
  }

  let lastError: any = null;
  const maxAttempts = 3;

  // Try Resend with exponential backoff retries
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      logger.info({ recipient: payload.to, subject: payload.subject, attempt }, 'Initiating email send via Resend');
      const resendResult = await sendViaResend(payload);

      await updateEmailLogStatus(hotelId, logId, 'sent', 'resend');
      logger.info({ recipient: payload.to, subject: payload.subject, messageId: resendResult.id }, 'Email sent successfully via Resend');
      return { provider: 'resend', messageId: resendResult.id };
    } catch (err: any) {
      lastError = err;
      logger.warn({ recipient: payload.to, subject: payload.subject, attempt, error: err.message }, 'Resend send attempt failed');

      if (attempt < maxAttempts) {
        const delay = 1000 * Math.pow(2, attempt - 1); // 1000ms, 2000ms
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  // Fallback to SMTP
  logger.error({ recipient: payload.to, subject: payload.subject, error: lastError?.message }, 'Resend failed all attempts. Triggering SMTP fallback');
  try {
    await sendViaSMTP(payload);
    await updateEmailLogStatus(hotelId, logId, 'sent', 'smtp');
    logger.info({ recipient: payload.to, subject: payload.subject }, 'Email sent successfully via SMTP fallback');
    return { provider: 'smtp' };
  } catch (smtpErr: any) {
    logger.error({ recipient: payload.to, subject: payload.subject, error: smtpErr.message }, 'SMTP fallback failed');
    const finalError = `Resend: ${lastError?.message || 'Unknown error'}. SMTP: ${smtpErr.message}`;
    await updateEmailLogStatus(hotelId, logId, 'failed', 'smtp', finalError);
    throw new Error(`Email delivery failed on both primary and fallback channels. Primary error: ${lastError?.message}. Fallback error: ${smtpErr.message}`);
  }
}

// ─── Public Send API ─────────────────────────────────────────────────────────

export async function sendEmail(
  hotelId: string,
  payload: EmailPayload,
  force: boolean = false,
  logId?: string
): Promise<{ provider: 'resend' | 'smtp'; messageId?: string }> {
  let activeLogId = logId;
  if (!activeLogId) {
    activeLogId = await createEmailLogEntry(hotelId, payload.to, payload.subject);
  }

  // Update to processing
  await updateEmailLogStatus(hotelId, activeLogId, 'processing', 'resend');

  const isDevMock = process.env.EMAIL_DEV_MODE === 'true';
  if (isDevMock && !force) {
    logger.info({ recipient: payload.to, subject: payload.subject }, '[Email DEV Mock] Bypassed sendEmail');
    await updateEmailLogStatus(hotelId, activeLogId, 'sent', 'resend');
    return { provider: 'resend', messageId: 'mock-dev-id' };
  }

  return await sendWithRetryAndFallback(payload, hotelId, activeLogId);
}

// ─── Transactional Dispatchers ───────────────────────────────────────────────

export async function sendPasswordResetEmail(
  hotelId: string,
  to: string,
  name: string,
  resetUrl: string,
  expiresInMinutes: number = 60,
  logId?: string
): Promise<void> {
  const html = passwordResetTemplate({ name, resetUrl, expiresInMinutes });
  await sendEmail(hotelId, {
    to,
    subject: 'Reset Your JJ Nexus Password',
    html,
    text: `Hi ${name},\n\nReset your password here: ${resetUrl}\n\nThis link expires in ${expiresInMinutes} minutes.\n\nIf you did not request this, please ignore this email.`,
  }, false, logId);
}

export async function sendVerificationEmail(
  hotelId: string,
  to: string,
  name: string,
  verifyUrl: string,
  logId?: string
): Promise<void> {
  const html = emailVerificationTemplate({ name, verifyUrl });
  await sendEmail(hotelId, {
    to,
    subject: 'Verify Your JJ Nexus Account',
    html,
    text: `Hi ${name},\n\nVerify your email: ${verifyUrl}\n\nThis link expires in 24 hours.`,
  }, false, logId);
}

export async function sendNotificationEmail(
  hotelId: string,
  to: string,
  subject: string,
  body: string,
  logId?: string
): Promise<void> {
  const html = notificationTemplate({ subject, body });
  await sendEmail(hotelId, {
    to,
    subject,
    html,
    text: body,
  }, false, logId);
}

export async function sendBookingConfirmationEmail(
  hotelId: string,
  to: string,
  data: BookingEmailData,
  logId?: string
): Promise<void> {
  const html = bookingConfirmationTemplate(data);
  await sendEmail(hotelId, {
    to,
    subject: `Booking Confirmed — ${data.hotelName}`,
    html,
    text: `Dear ${data.guestName},\n\nYour booking at ${data.hotelName} is confirmed.\nRoom: ${data.roomType}\nCheck-in: ${data.checkIn}\nCheck-out: ${data.checkOut}\nConfirmation: ${data.confirmationCode}\nTotal: ${data.currency || 'INR'} ${data.totalAmount}`,
  }, false, logId);
}

export async function sendOnboardingWelcomeEmail(
  hotelId: string,
  to: string,
  name: string,
  hotelName: string,
  dashboardUrl: string,
  logId?: string
): Promise<void> {
  const html = onboardingWelcomeTemplate({ name, hotelName, dashboardUrl });
  await sendEmail(hotelId, {
    to,
    subject: `Welcome to JJ Nexus! — ${hotelName}`,
    html,
    text: `Hi ${name},\n\nWelcome to JJ Nexus! Your property ${hotelName} has been successfully onboarded.\nAccess your dashboard: ${dashboardUrl}`,
  }, false, logId);
}

export async function sendStaffInvitationEmail(
  hotelId: string,
  to: string,
  name: string,
  hotelName: string,
  setupUrl: string,
  logId?: string
): Promise<void> {
  const html = staffInvitationTemplate({ name, hotelName, setupUrl });
  await sendEmail(hotelId, {
    to,
    subject: `Invitation to Join ${hotelName} Staff Team`,
    html,
    text: `Hi ${name},\n\nYou have been invited to join the staff team at ${hotelName} on the JJ Nexus platform.\nSet up your secure password: ${setupUrl}\nNote: This link expires in 24 hours.`,
  }, false, logId);
}

export async function sendPaymentReceiptEmail(
  hotelId: string,
  to: string,
  data: PaymentReceiptEmailData,
  logId?: string
): Promise<void> {
  const html = paymentReceiptTemplate(data);
  await sendEmail(hotelId, {
    to,
    subject: `Payment Receipt — Booking ${data.bookingRef}`,
    html,
    text: `Dear ${data.guestName},\n\nWe have received payment of ${data.currency} ${data.amount} for your stay at ${data.hotelName}.\nPayment ID: ${data.paymentId}\nPayment Method: ${data.method}\nPayment Date: ${data.date}`,
  }, false, logId);
}
