/**
 * Radha AI — Centralized Email Service
 * Supports Resend (preferred) and SMTP (nodemailer) via EMAIL_PROVIDER env var.
 */

import { Resend } from 'resend';
import nodemailer from 'nodemailer';
import {
  passwordResetTemplate,
  emailVerificationTemplate,
  bookingConfirmationTemplate,
  notificationTemplate,
} from './templates';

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

// ─── Provider Selection ───────────────────────────────────────────────────────

function getProvider(): 'resend' | 'smtp' {
  const p = (process.env.EMAIL_PROVIDER || 'resend').toLowerCase();
  return p === 'smtp' ? 'smtp' : 'resend';
}

function getFromAddress(): string {
  return process.env.EMAIL_FROM || 'Radha AI <noreply@radha.ai>';
}

// ─── Resend Transport ─────────────────────────────────────────────────────────

async function sendViaResend(payload: EmailPayload): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    throw new Error('RESEND_API_KEY is not configured. Set EMAIL_PROVIDER=smtp or provide the key.');
  }
  const resend = new Resend(apiKey);
  const { error } = await resend.emails.send({
    from: getFromAddress(),
    to: payload.to,
    subject: payload.subject,
    html: payload.html,
    text: payload.text,
  });
  if (error) {
    throw new Error(`Resend email delivery failed: ${error.message}`);
  }
}

// ─── SMTP Transport ───────────────────────────────────────────────────────────

async function sendViaSMTP(payload: EmailPayload): Promise<void> {
  const host = process.env.SMTP_HOST;
  const port = parseInt(process.env.SMTP_PORT || '587');
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD;

  if (!host || !user || !pass) {
    throw new Error('SMTP configuration incomplete. Required: SMTP_HOST, SMTP_USER, SMTP_PASSWORD.');
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  await transporter.sendMail({
    from: getFromAddress(),
    to: payload.to,
    subject: payload.subject,
    html: payload.html,
    text: payload.text,
  });
}

// ─── Core Send Function ───────────────────────────────────────────────────────

/**
 * Sends an email using the configured provider (Resend or SMTP).
 * In development mode (NODE_ENV !== 'production'), logs to console instead of sending.
 */
export async function sendEmail(payload: EmailPayload): Promise<void> {
  if (process.env.NODE_ENV === 'development' && process.env.EMAIL_DEV_MODE === 'true') {
    console.log('[Email DEV] Would send email:', {
      to: payload.to,
      subject: payload.subject,
      preview: payload.text?.substring(0, 100) || payload.html.substring(0, 100),
    });
    return;
  }

  const provider = getProvider();
  if (provider === 'smtp') {
    await sendViaSMTP(payload);
  } else {
    await sendViaResend(payload);
  }
}

// ─── Transactional Email Functions ───────────────────────────────────────────

/**
 * Sends a password reset email with a secure one-time link.
 */
export async function sendPasswordResetEmail(
  to: string,
  name: string,
  resetUrl: string,
  expiresInMinutes: number = 60
): Promise<void> {
  const html = passwordResetTemplate({ name, resetUrl, expiresInMinutes });
  await sendEmail({
    to,
    subject: 'Reset Your Radha AI Password',
    html,
    text: `Hi ${name},\n\nReset your password here: ${resetUrl}\n\nThis link expires in ${expiresInMinutes} minutes.\n\nIf you did not request this, please ignore this email.`,
  });
}

/**
 * Sends an email verification link to a new user.
 */
export async function sendVerificationEmail(
  to: string,
  name: string,
  verifyUrl: string
): Promise<void> {
  const html = emailVerificationTemplate({ name, verifyUrl });
  await sendEmail({
    to,
    subject: 'Verify Your Radha AI Account',
    html,
    text: `Hi ${name},\n\nVerify your email: ${verifyUrl}\n\nThis link expires in 24 hours.`,
  });
}

/**
 * Sends a generic notification email to a staff user.
 */
export async function sendNotificationEmail(
  to: string,
  subject: string,
  body: string
): Promise<void> {
  const html = notificationTemplate({ subject, body });
  await sendEmail({
    to,
    subject,
    html,
    text: body,
  });
}

/**
 * Sends a booking confirmation email to a guest.
 */
export async function sendBookingConfirmationEmail(
  to: string,
  data: BookingEmailData
): Promise<void> {
  const html = bookingConfirmationTemplate(data);
  await sendEmail({
    to,
    subject: `Booking Confirmed — ${data.hotelName}`,
    html,
    text: `Dear ${data.guestName},\n\nYour booking at ${data.hotelName} is confirmed.\nRoom: ${data.roomType}\nCheck-in: ${data.checkIn}\nCheck-out: ${data.checkOut}\nConfirmation: ${data.confirmationCode}\nTotal: ${data.currency || 'INR'} ${data.totalAmount}`,
  });
}
