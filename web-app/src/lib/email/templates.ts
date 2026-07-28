/**
 * JJ Nexus — Responsive HTML Email Templates
 * Inline CSS for maximum email client compatibility.
 */

const BASE_STYLE = `
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  background: #0f0f11;
  margin: 0;
  padding: 0;
`;

const CARD_STYLE = `
  background: #1a1a1f;
  border: 1px solid #2a2a32;
  border-radius: 12px;
  padding: 40px;
  max-width: 560px;
  margin: 40px auto;
`;

const BTN_STYLE = `
  display: inline-block;
  background: linear-gradient(135deg, #6366f1, #8b5cf6);
  color: #ffffff !important;
  text-decoration: none;
  padding: 14px 32px;
  border-radius: 8px;
  font-weight: 600;
  font-size: 15px;
  letter-spacing: 0.3px;
  margin: 24px 0;
`;

const LABEL_STYLE = `
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 1px;
  color: #6b6b80;
  font-weight: 600;
`;

const FOOTER_STYLE = `
  text-align: center;
  color: #4a4a5a;
  font-size: 12px;
  margin-top: 32px;
  padding-top: 24px;
  border-top: 1px solid #2a2a32;
`;

function baseWrapper(content: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>JJ Nexus</title>
</head>
<body style="${BASE_STYLE}">
  <div style="${CARD_STYLE}">
    <div style="text-align:center;margin-bottom:32px;">
      <span style="font-size:24px;font-weight:800;background:linear-gradient(135deg,#f97316,#ea580c);-webkit-background-clip:text;-webkit-text-fill-color:transparent;letter-spacing:-0.5px;">JJ Nexus</span>
    </div>
    ${content}
    <div style="${FOOTER_STYLE}">
      <p style="margin:0 0 4px 0;">This email was sent by JJ Nexus Luxury Hotel Technology Platform.</p>
      <p style="margin:0;">If you did not request this, please ignore this email.</p>
    </div>
  </div>
</body>
</html>`;
}

// ─── Password Reset Template ──────────────────────────────────────────────────

export function passwordResetTemplate(data: {
  name: string;
  resetUrl: string;
  expiresInMinutes: number;
}): string {
  return baseWrapper(`
    <h1 style="color:#e4e4ef;font-size:22px;font-weight:700;margin:0 0 8px 0;">Reset Your Password</h1>
    <p style="color:#8a8a9a;font-size:15px;margin:0 0 24px 0;">Hi ${data.name}, we received a request to reset your JJ Nexus password.</p>
    <div style="text-align:center;">
      <a href="${data.resetUrl}" style="${BTN_STYLE}">Reset Password</a>
    </div>
    <p style="color:#6b6b80;font-size:13px;margin:16px 0 0 0;">This link expires in <strong style="color:#a0a0b0;">${data.expiresInMinutes} minutes</strong>.</p>
    <div style="background:#13131a;border:1px solid #2a2a32;border-radius:8px;padding:16px;margin:24px 0 0 0;">
      <p style="${LABEL_STYLE}">Or copy this link:</p>
      <p style="color:#6366f1;font-size:12px;word-break:break-all;margin:6px 0 0 0;">${data.resetUrl}</p>
    </div>
  `);
}

// ─── Email Verification Template ──────────────────────────────────────────────

export function emailVerificationTemplate(data: {
  name: string;
  verifyUrl: string;
}): string {
  return baseWrapper(`
    <h1 style="color:#e4e4ef;font-size:22px;font-weight:700;margin:0 0 8px 0;">Verify Your Email</h1>
    <p style="color:#8a8a9a;font-size:15px;margin:0 0 24px 0;">Hi ${data.name}, please verify your email address to activate your JJ Nexus account.</p>
    <div style="text-align:center;">
      <a href="${data.verifyUrl}" style="${BTN_STYLE}">Verify Email Address</a>
    </div>
    <p style="color:#6b6b80;font-size:13px;margin:16px 0 0 0;">This link expires in <strong style="color:#a0a0b0;">24 hours</strong>.</p>
  `);
}

// ─── Booking Confirmation Template ───────────────────────────────────────────

export function bookingConfirmationTemplate(data: {
  guestName: string;
  hotelName: string;
  roomType: string;
  checkIn: string;
  checkOut: string;
  confirmationCode: string;
  totalAmount: string;
  currency?: string;
}): string {
  const currency = data.currency || 'INR';
  return baseWrapper(`
    <h1 style="color:#e4e4ef;font-size:22px;font-weight:700;margin:0 0 8px 0;">Booking Confirmed! 🎉</h1>
    <p style="color:#8a8a9a;font-size:15px;margin:0 0 24px 0;">Dear ${data.guestName}, your reservation at <strong style="color:#e4e4ef;">${data.hotelName}</strong> is confirmed.</p>
    <div style="background:#13131a;border:1px solid #2a2a32;border-radius:10px;padding:24px;margin:0 0 24px 0;">
      ${[
        { label: 'Confirmation Code', value: `<span style="font-family:monospace;color:#6366f1;font-size:18px;font-weight:800;">${data.confirmationCode}</span>` },
        { label: 'Room Type', value: data.roomType },
        { label: 'Check-in', value: data.checkIn },
        { label: 'Check-out', value: data.checkOut },
        { label: 'Total Amount', value: `${currency} ${data.totalAmount}` },
      ].map(({ label, value }) => `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid #2a2a32;">
          <span style="${LABEL_STYLE}">${label}</span>
          <span style="color:#e4e4ef;font-weight:600;font-size:14px;">${value}</span>
        </div>
      `).join('')}
    </div>
    <p style="color:#6b6b80;font-size:13px;">Please present your confirmation code at check-in. We look forward to welcoming you!</p>
  `);
}

// ─── Notification Template ────────────────────────────────────────────────────

export function notificationTemplate(data: {
  subject: string;
  body: string;
}): string {
  return baseWrapper(`
    <h1 style="color:#e4e4ef;font-size:20px;font-weight:700;margin:0 0 16px 0;">${data.subject}</h1>
    <div style="color:#a0a0b0;font-size:15px;line-height:1.6;">${data.body}</div>
  `);
}

// ─── Onboarding Welcome Template ──────────────────────────────────────────────

export function onboardingWelcomeTemplate(data: {
  name: string;
  hotelName: string;
  dashboardUrl: string;
}): string {
  return baseWrapper(`
    <h1 style="color:#e4e4ef;font-size:22px;font-weight:700;margin:0 0 8px 0;">Welcome to JJ Nexus! 🚀</h1>
    <p style="color:#8a8a9a;font-size:15px;margin:0 0 24px 0;">Hi ${data.name}, congratulations on setting up your property <strong style="color:#e4e4ef;">${data.hotelName}</strong>.</p>
    <p style="color:#8a8a9a;font-size:14px;line-height:1.6;">Your property management system and AI bot are ready for use. You can now configure rooms, invite staff, connect WhatsApp, and manage bookings from your dashboard.</p>
    <div style="text-align:center;margin:32px 0;">
      <a href="${data.dashboardUrl}" style="${BTN_STYLE}">Go to Dashboard</a>
    </div>
    <div style="background:#13131a;border:1px solid #2a2a32;border-radius:8px;padding:16px;">
      <p style="${LABEL_STYLE}">Dashboard Link:</p>
      <p style="color:#6366f1;font-size:12px;word-break:break-all;margin:6px 0 0 0;">${data.dashboardUrl}</p>
    </div>
  `);
}

// ─── Staff Invitation Template ────────────────────────────────────────────────

export function staffInvitationTemplate(data: {
  name: string;
  hotelName: string;
  setupUrl: string;
}): string {
  return baseWrapper(`
    <h1 style="color:#e4e4ef;font-size:22px;font-weight:700;margin:0 0 8px 0;">You've Been Invited! 👥</h1>
    <p style="color:#8a8a9a;font-size:15px;margin:0 0 24px 0;">Hi ${data.name}, you have been invited to join the staff team at <strong style="color:#e4e4ef;">${data.hotelName}</strong> on the JJ Nexus platform.</p>
    <p style="color:#8a8a9a;font-size:14px;line-height:1.6;">To activate your account and set up your secure password, please click the link below within 24 hours.</p>
    <div style="text-align:center;margin:32px 0;">
      <a href="${data.setupUrl}" style="${BTN_STYLE}">Set Up Password</a>
    </div>
    <p style="color:#6b6b80;font-size:12px;text-align:center;margin-top:16px;">Note: For security reasons, this setup link will expire in 24 hours.</p>
    <div style="background:#13131a;border:1px solid #2a2a32;border-radius:8px;padding:16px;margin:24px 0 0 0;">
      <p style="${LABEL_STYLE}">Or copy this link:</p>
      <p style="color:#6366f1;font-size:12px;word-break:break-all;margin:6px 0 0 0;">${data.setupUrl}</p>
    </div>
  `);
}

// ─── Payment Receipt Template ──────────────────────────────────────────────────

export function paymentReceiptTemplate(data: {
  guestName: string;
  hotelName: string;
  bookingRef: string;
  paymentId: string;
  amount: string;
  currency: string;
  method: string;
  date: string;
}): string {
  return baseWrapper(`
    <h1 style="color:#e4e4ef;font-size:22px;font-weight:700;margin:0 0 8px 0;">Payment Receipt 🧾</h1>
    <p style="color:#8a8a9a;font-size:15px;margin:0 0 24px 0;">Hi ${data.guestName}, we have received your payment for your stay at <strong style="color:#e4e4ef;">${data.hotelName}</strong>.</p>
    <div style="background:#13131a;border:1px solid #2a2a32;border-radius:10px;padding:24px;margin:0 0 24px 0;">
      ${[
        { label: 'Booking Reference', value: `<span style="font-family:monospace;color:#6366f1;font-size:14px;font-weight:700;">${data.bookingRef}</span>` },
        { label: 'Payment ID', value: `<span style="font-family:monospace;color:#e4e4ef;font-size:12px;">${data.paymentId}</span>` },
        { label: 'Amount Paid', value: `<strong style="color:#34d399;font-size:16px;">${data.currency} ${data.amount}</strong>` },
        { label: 'Payment Method', value: data.method },
        { label: 'Payment Date', value: data.date },
      ].map(({ label, value }) => `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid #2a2a32;">
          <span style="${LABEL_STYLE}">${label}</span>
          <span style="color:#e4e4ef;font-weight:600;font-size:13px;">${value}</span>
        </div>
      `).join('')}
    </div>
    <p style="color:#6b6b80;font-size:13px;text-align:center;">Thank you for your business. We wish you a wonderful stay!</p>
  `);
}

