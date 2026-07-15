// Secret used to sign CSRF tokens, falling back to NextAuth secret
const NEXTAUTH_SECRET = process.env.NEXTAUTH_SECRET;
if (!NEXTAUTH_SECRET && process.env.NODE_ENV === 'production' && process.env.NEXT_PHASE !== 'phase-production-build' && process.env.SKIP_ENV_VALIDATION !== 'true') {
  throw new Error('Critical Security Failure: NEXTAUTH_SECRET environment variable is missing.');
}

const CSRF_SECRET: string = NEXTAUTH_SECRET || 'build_time_csrf_secret_placeholder';

/**
 * Returns the current 1-hour time slot (changes every 60 minutes).
 * Used to rotate CSRF tokens so they aren't static for the entire JWT lifetime.
 */
function getHourSlot(offset: number = 0): number {
  return Math.floor(Date.now() / (1000 * 60 * 60)) + offset;
}

// Get the subtle crypto interface across different runtimes (Node / Edge)
async function getSubtle() {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    return crypto.subtle;
  }
  throw new Error('Web Crypto API (crypto.subtle) is not available.');
}

// Helper to perform HMAC SHA-256 using standard Web Crypto API
async function signCsrf(sessionToken: string, hourSlot: number): Promise<string> {
  const message = `${sessionToken}:${hourSlot}`;
  const encoder = new TextEncoder();
  const keyData = encoder.encode(CSRF_SECRET);
  const messageData = encoder.encode(message);

  const subtle = await getSubtle();
  const key = await subtle.importKey(
    'raw',
    keyData,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await subtle.sign(
    'HMAC',
    key,
    messageData
  );

  return Array.from(new Uint8Array(signature))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// Constant-time string comparison for timing-attack prevention
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

/**
 * Generates a CSRF token bound to the user's session token and current hour.
 * Tokens automatically rotate every hour for improved security.
 */
export async function generateCsrfToken(sessionToken: string): Promise<string> {
  if (!sessionToken) return '';
  const hourSlot = getHourSlot();
  return signCsrf(sessionToken, hourSlot);
}

/**
 * Validates if the provided CSRF token matches the session-derived token.
 * Accepts tokens from the current hour AND the previous hour to allow
 * graceful clock-boundary crossing without breaking active sessions.
 */
export async function verifyCsrfToken(sessionToken: string, csrfToken: string): Promise<boolean> {
  if (!sessionToken || !csrfToken) return false;
  if (csrfToken.length !== 64) return false;

  // Check current hour and the previous hour (boundary tolerance)
  for (const offset of [0, -1]) {
    const hourSlot = getHourSlot(offset);
    const expectedToken = await signCsrf(sessionToken, hourSlot);
    if (timingSafeEqual(csrfToken, expectedToken)) {
      return true;
    }
  }
  return false;
}

/**
 * Validates host origin headers to prevent cross-origin request forgery.
 */
export function verifyOrigin(origin: string | null, host: string | null): boolean {
  if (!origin || !host) {
    return true; // If missing, fallback to referer checks or standard CORS
  }

  try {
    const originUrl = new URL(origin);
    // Remove protocol and port for simple domain validation
    const originHost = originUrl.host;
    return originHost === host;
  } catch {
    return false;
  }
}
