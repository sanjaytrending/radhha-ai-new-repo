import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { rateLimiter } from '@/lib/security/rate-limiter';
import { sendEmail, isValidEmail } from '@/lib/email/email';

export async function POST(req: Request) {
  try {
    // 1. Resolve Session and verify Super Admin privilege
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
    }

    const user = session.user as any;
    if (user.role !== 'Super Admin') {
      return NextResponse.json({ error: 'Forbidden: Super Admin access required.' }, { status: 403 });
    }

    // 2. Enforce Rate Limiting (5 requests per hour per Super Admin user)
    const rateLimitKey = `email_test_user:${user.id}`;
    const rateLimit = await rateLimiter.isRateLimited(rateLimitKey, 5, 3600, user.hotel_id);
    if (rateLimit.limited) {
      return NextResponse.json({
        error: 'Too many requests. Super Admin test endpoint is restricted to 5 requests/hour.',
        reset: rateLimit.reset
      }, { status: 429 });
    }

    // 3. Parse and Validate Request Payload
    const body = await req.json().catch(() => ({}));
    const { to, type = 'custom', recipientName = 'Super Admin Test Recipient' } = body;

    if (!to || !isValidEmail(to)) {
      return NextResponse.json({ error: 'Valid recipient email (to) is required.' }, { status: 400 });
    }

    const hotelId = user.hotel_id || '00000000-0000-0000-0000-000000000000';
    let subject = '';
    let html = '';
    let text = '';

    // Generate payload based on email type
    const baseUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000';
    switch (type) {
      case 'welcome':
        subject = 'JJ NEXUS Onboarding Test';
        html = `<h1>Onboarding Welcome Test</h1><p>Hello ${recipientName}, this is a test of the admin onboarding welcome template via Super Admin console.</p>`;
        break;
      case 'invitation':
        subject = 'Staff Invitation Setup Test';
        html = `<h1>Staff Invitation Test</h1><p>Hello ${recipientName}, you have been invited. Click the link to set up your password: <a href="${baseUrl}/reset-password?token=test_token">Set Up Password</a></p>`;
        break;
      case 'booking':
        subject = 'Booking Confirmation Test';
        html = `<h1>Booking Confirmed Test</h1><p>Hello ${recipientName}, your booking for Deluxe Room is confirmed.</p>`;
        break;
      case 'receipt':
        subject = 'Payment Receipt Test';
        html = `<h1>Payment Receipt Test</h1><p>Hello ${recipientName}, we received your payment of INR 2500.</p>`;
        break;
      default:
        subject = 'JJ NEXUS Super Admin Service Test';
        html = `
          <div style="font-family:sans-serif; background:#0f0f11; padding:40px; color:#e4e4ef; text-align:center;">
            <h1 style="color:#6366f1;">Email Integration Test</h1>
            <p style="color:#8a8a9a;">This is a diagnostic email sent by the Super Admin testing console.</p>
            <p style="color:#6b6b80; font-size:12px;">Timestamp: ${new Date().toISOString()}</p>
          </div>
        `;
        text = 'JJ NEXUS Email Service Test. If you received this, the Resend integration is active and online.';
    }

    loggerInfo(`Super Admin initiated email test to ${to} of type ${type}`);

    // 4. Dispatch Email synchronously with force=true to bypass dev mock limits
    const start = Date.now();
    const result = await sendEmail(
      hotelId,
      { to, subject, html, text },
      true // force real delivery even in dev mode
    );
    const duration = Date.now() - start;

    return NextResponse.json({
      success: true,
      message: 'Test email dispatched successfully.',
      diagnostics: {
        providerUsed: result.provider,
        messageId: result.messageId || 'N/A (SMTP)',
        durationMs: duration,
        timestamp: new Date().toISOString(),
        configCheck: {
          hasResendKey: !!process.env.RESEND_API_KEY,
          resendKeySnippet: process.env.RESEND_API_KEY ? `${process.env.RESEND_API_KEY.substring(0, 7)}...` : 'missing',
          emailProvider: process.env.EMAIL_PROVIDER,
          emailFrom: process.env.EMAIL_FROM,
        }
      }
    });

  } catch (err: any) {
    console.error('[POST Email Test Route Error]:', err);
    return NextResponse.json({
      success: false,
      error: err.message || 'Internal Server Error',
      diagnostics: {
        errorStack: err.stack,
        configCheck: {
          hasResendKey: !!process.env.RESEND_API_KEY,
          emailProvider: process.env.EMAIL_PROVIDER,
        }
      }
    }, { status: 500 });
  }
}

// Inline helper for clean logs
function loggerInfo(msg: string) {
  try {
    const { getChildLogger } = require('@/lib/logger');
    getChildLogger('email-test-endpoint').info(msg);
  } catch {
    console.log(`[Email Test Info]: ${msg}`);
  }
}
