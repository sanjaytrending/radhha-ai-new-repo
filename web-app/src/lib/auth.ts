import { AuthOptions } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { db } from './db/client';
import { decryptSecret } from './security/secrets';
import { verifyTOTP } from './security/totp';
import { logSecurityEvent } from './security/audit';
import { rateLimiter } from './security/rate-limiter';
import { validatePasswordStrength, checkPasswordHistory, addPasswordHistory, checkPasswordExpiry } from './security/password-policy';
import { computeFingerprint, extractFingerprintFromHeaders, registerDevice, detectLoginAnomaly } from './security/device-recognition';

/** Private helper: creates a user_sessions row and returns the plain-text session token. */
async function createUserSession(
  userId: string,
  hotelId: string,
  ipAddress: string,
  userAgent: string,
  headers: Record<string, string>
): Promise<string> {
  const sessionToken = crypto.randomBytes(32).toString('hex');
  const sessionTokenHash = crypto.createHash('sha256').update(sessionToken).digest('hex');
  const refreshToken = crypto.randomBytes(32).toString('hex');
  const refreshTokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');

  const sessionMaxAge = 24 * 60 * 60; // 24 hours
  const expiresAt = new Date(Date.now() + sessionMaxAge * 1000);

  const country = headers['x-vercel-ip-country'] || 'Local';
  const city = headers['x-vercel-ip-city'] || 'Local';

  // Device fingerprinting
  const fingerprintComponents = extractFingerprintFromHeaders(headers);
  const fingerprintHash = computeFingerprint(fingerprintComponents);
  const deviceName = userAgent.includes('Mobile') ? 'Mobile Device' : userAgent.includes('Tablet') ? 'Tablet' : 'Desktop Browser';

  // Register device and detect anomaly
  if (userId && hotelId) {
    const { isNew } = await registerDevice(userId, fingerprintHash, headers, ipAddress).catch(() => ({ isNew: false, isTrusted: false }));
    const anomaly = await detectLoginAnomaly(userId, fingerprintHash, ipAddress, userAgent).catch(() => ({ isAnomaly: false, reasons: [], riskScore: 0 }));
    if (anomaly.isAnomaly) {
      logSecurityEvent(hotelId, userId, 'suspicious_login', 'medium', ipAddress, { reasons: anomaly.reasons, riskScore: anomaly.riskScore });
    }
  }

  // Enforce concurrent session limit (FIFO: maximum of 5 active sessions per user)
  try {
    const activeSessionsRes = await db.tenantQuery(hotelId, `
      SELECT id FROM user_sessions 
      WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > CURRENT_TIMESTAMP
      ORDER BY created_at ASC
    `, [userId]);

    const rowCount = activeSessionsRes.rowCount || 0;
    if (rowCount >= 5) {
      const excessCount = rowCount - 4; // leave room for the new session
      const idsToRevoke = activeSessionsRes.rows.slice(0, excessCount).map((r: any) => r.id);
      await db.tenantQuery(hotelId, `
        UPDATE user_sessions 
        SET revoked_at = CURRENT_TIMESTAMP 
        WHERE id = ANY($1)
      `, [idsToRevoke]);
    }
  } catch (err) {
    console.error('[Session Limit Check Failed]:', err);
  }

  const insertSessionQuery = `
    INSERT INTO user_sessions (
      user_id, hotel_id, session_token_hash, refresh_token_hash,
      ip_address, user_agent, device_name, device_fingerprint_hash, country, city, expires_at
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
  `;
  await db.tenantQuery(hotelId, insertSessionQuery, [
    userId,
    hotelId,
    sessionTokenHash,
    refreshTokenHash,
    ipAddress,
    userAgent,
    deviceName,
    fingerprintHash,
    country,
    city,
    expiresAt,
  ]);

  return sessionToken;
}

/**
 * Radha AI — Hotel Portal Authentication Configuration
 * 
 * This handles authentication for Hotel Portal users ONLY:
 *   Hotel Admin, Manager, Receptionist, Housekeeping, Staff
 * 
 * Uses cookie prefix 'hotel' to produce:
 *   hotel.session-token
 *   hotel.csrf-token
 *   hotel.callback-url
 * 
 * Super Admin users are REJECTED from this auth provider.
 * Super Admin uses a completely separate NextAuth instance at /api/auth/super-admin/[...nextauth].
 */
const isProd = process.env.NODE_ENV === 'production';
const cookiePrefix = isProd ? '__Host-' : '';

export const hotelAuthOptions: AuthOptions = {
  providers: [
    CredentialsProvider({
      id: 'hotel-credentials',
      name: 'Hotel Credentials',
      credentials: {
        email: { label: 'Email', type: 'text' },
        password: { label: 'Password', type: 'password' },
        mfaToken: { label: 'MFA Token', type: 'text', optional: true },
        remember_me: { label: 'Remember Me', type: 'text', optional: true },
      },
      async authorize(credentials, req) {
        const headers = (req as any).headers || {};
        const ipAddress = headers['x-forwarded-for'] || '0.0.0.0';
        const userAgent = headers['user-agent'] || 'Unknown';

        // 0. IP-based rate limit: 10 login attempts per minute per IP
        const loginAllowed = await rateLimiter.isAllowed(`login:${ipAddress}`, 10, 60, null);
        if (!loginAllowed) {
          logSecurityEvent(null, null, 'rate_limit_violation', 'high', ipAddress, {
            reason: 'Login rate limit exceeded',
            email: credentials?.email,
          });
          throw new Error('Too many login attempts. Please try again in a moment.');
        }

        // --- PATH 1: MFA Verification (Secure HTTP-only Cookie Challenge) ---
        if (credentials?.mfaToken && !credentials?.email && !credentials?.password) {
          const cookieHeader = headers.cookie || '';
          let mfaChallengeToken = '';
          if (cookieHeader) {
            const parts = cookieHeader.split(';');
            for (const part of parts) {
              const [name, value] = part.trim().split('=');
              if (name === 'mfa_challenge') {
                mfaChallengeToken = value;
                break;
              }
            }
          }

          if (!mfaChallengeToken) {
            throw new Error('MFA challenge expired or invalid.');
          }

          const jwtSecret = process.env.JWT_SECRET;
          if (!jwtSecret) {
            throw new Error('Server configuration error.');
          }

          let decoded: any;
          try {
            decoded = jwt.verify(mfaChallengeToken, jwtSecret);
          } catch {
            throw new Error('MFA challenge expired or invalid.');
          }

          if (decoded.purpose !== 'mfa_challenge' || !decoded.sub) {
            throw new Error('Invalid MFA challenge payload.');
          }

          const userId = decoded.sub;

          // Fetch user
          const userRes = await db.query(
            'SELECT * FROM lookup_user_by_id($1) LIMIT 1',
            [userId]
          );

          if (userRes.rowCount === 0) {
            throw new Error('User not found.');
          }

          const user = userRes.rows[0];

          // ── CRITICAL: Reject Super Admin from hotel portal ──
          if (user.role === 'Super Admin') {
            throw new Error('Invalid credentials.');
          }

          // Check if hotel is suspended or archived
          if (user.hotel_id) {
            const hotelRes = await db.query('SELECT status FROM hotels WHERE id = $1', [user.hotel_id]);
            if (hotelRes.rowCount && hotelRes.rowCount > 0) {
              const hStatus = hotelRes.rows[0].status;
              if (hStatus === 'suspended') {
                throw new Error('Your hotel account has been suspended. Please contact platform administrators.');
              }
              if (hStatus === 'archived') {
                throw new Error('Your hotel account has been archived. Please contact platform administrators.');
              }
            }
          }

          // Check lockout
          const now = new Date();
          if (user.locked_until && new Date(user.locked_until) > now) {
            throw new Error('Account is locked.');
          }

          // Verify MFA token
          if (!user.mfa_enabled || !user.mfa_secret_encrypted) {
            throw new Error('MFA configuration error.');
          }

          const { decrypted: mfaSecret } = decryptSecret(user.mfa_secret_encrypted);
          let mfaValid = verifyTOTP(mfaSecret, credentials.mfaToken.replace(/\s/g, ''));

          // Backup code fallback
          if (!mfaValid && credentials.mfaToken.trim().length === 8) {
            const cleanCode = credentials.mfaToken.toUpperCase().trim();
            const codeHash = crypto.createHash('sha256').update(cleanCode).digest('hex');
            const storedCodes: string[] = user.mfa_backup_codes || [];
            const matchIndex = storedCodes.findIndex((h: string) => h === codeHash);

            if (matchIndex !== -1) {
              mfaValid = true;
              const updatedCodes = storedCodes.filter((_, i) => i !== matchIndex);
              await db.tenantQuery(
                user.hotel_id,
                `UPDATE users SET mfa_backup_codes = $1 WHERE id = $2`,
                [updatedCodes.length > 0 ? updatedCodes : null, user.id]
              );
            }
          }

          if (!mfaValid) {
            // Increment progressive lockout
            const attempts = user.failed_login_attempts + 1;
            let lockedUntil: Date | null = null;
            if (attempts >= 5) {
              lockedUntil = new Date(Date.now() + 15 * 60 * 1000);
            }
            await db.tenantQuery(user.hotel_id, 'UPDATE users SET failed_login_attempts = $1, locked_until = $2 WHERE id = $3', [attempts, lockedUntil, user.id]);

            logSecurityEvent(user.hotel_id, user.id, 'failed_login', 'medium', ipAddress, {
              email: user.email,
              reason: 'Invalid MFA verification token'
            });

            throw new Error('Invalid MFA verification token.');
          }

          // Success: reset attempts
          await db.tenantQuery(user.hotel_id, 'UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = CURRENT_TIMESTAMP WHERE id = $1', [user.id]);

          // Create session via shared helper
          const sessionToken = await createUserSession(
            user.id,
            user.hotel_id,
            ipAddress,
            userAgent,
            headers
          );

          return {
            id: user.id,
            email: user.email,
            role: user.role,
            hotel_id: user.hotel_id,
            sessionToken,
            rememberMe: credentials?.remember_me === 'true',
          };
        }

        // --- PATH 2: Standard/Direct Login (No MFA Active) ---
        if (!credentials?.email || !credentials?.password) {
          throw new Error('Email and password are required.');
        }

        const userQuery = 'SELECT * FROM lookup_user_by_email($1) LIMIT 1';
        const userRes = await db.query(userQuery, [credentials.email.toLowerCase().trim()]);

        if (userRes.rowCount === 0) {
          logSecurityEvent(null, null, 'failed_login', 'low', ipAddress, {
            email: credentials.email,
            reason: 'Email not registered'
          });
          throw new Error('Invalid credentials.');
        }

        const user = userRes.rows[0];

        // ── CRITICAL: Reject Super Admin from hotel portal ──
        if (user.role === 'Super Admin') {
          logSecurityEvent(null, user.id, 'failed_login', 'medium', ipAddress, {
            email: credentials.email,
            reason: 'Super Admin attempted hotel portal login',
            portal: 'hotel',
          });
          throw new Error('Invalid credentials.');
        }

        // Check if hotel is suspended or archived
        if (user.hotel_id) {
          const hotelRes = await db.query('SELECT status FROM hotels WHERE id = $1', [user.hotel_id]);
          if (hotelRes.rowCount && hotelRes.rowCount > 0) {
            const hStatus = hotelRes.rows[0].status;
            if (hStatus === 'suspended') {
              throw new Error('Your hotel account has been suspended. Please contact platform administrators.');
            }
            if (hStatus === 'archived') {
              throw new Error('Your hotel account has been archived. Please contact platform administrators.');
            }
          }
        }

        // Progressive account lockout validation
        const now = new Date();
        if (user.locked_until && new Date(user.locked_until) > now) {
          logSecurityEvent(user.hotel_id, user.id, 'suspicious_login', 'high', ipAddress, {
            email: credentials.email,
            reason: 'Attempted login to locked account',
            locked_until: user.locked_until
          });
          throw new Error(`Account is locked. Please try again after ${new Date(user.locked_until).toLocaleTimeString()}.`);
        }

        // Check password expiry
        const expiryCheck = await checkPasswordExpiry(user.id, user.hotel_id);
        if (expiryCheck.expired) {
          throw new Error('PASSWORD_EXPIRED');
        }

        // Verify password hash
        const passwordMatch = await bcrypt.compare(credentials.password, user.password_hash);
        if (!passwordMatch) {
          const attempts = user.failed_login_attempts + 1;
          let lockedUntil: Date | null = null;
          let severity: 'low' | 'medium' | 'high' | 'critical' = 'low';

          if (attempts >= 15) {
            lockedUntil = new Date(Date.now() + 24 * 60 * 60 * 1000);
            severity = 'critical';
          } else if (attempts >= 10) {
            lockedUntil = new Date(Date.now() + 60 * 60 * 1000);
            severity = 'high';
          } else if (attempts >= 5) {
            lockedUntil = new Date(Date.now() + 15 * 60 * 1000);
            severity = 'medium';
          }

          const updateLockQuery = `
            UPDATE users 
            SET failed_login_attempts = $1, locked_until = $2 
            WHERE id = $3
          `;
          await db.tenantQuery(user.hotel_id, updateLockQuery, [attempts, lockedUntil, user.id]);

          logSecurityEvent(user.hotel_id, user.id, 'failed_login', severity, ipAddress, {
            email: credentials.email,
            attempts,
            locked_until: lockedUntil
          });

          throw new Error('Invalid credentials.');
        }

        // Fallback: If MFA is enabled but they called direct login, prompt for it
        if (user.mfa_enabled) {
          throw new Error('MFA_REQUIRED');
        }

        // Successful login sequence: Reset attempts counter
        const resetAttemptsQuery = `
          UPDATE users 
          SET failed_login_attempts = 0, locked_until = NULL, last_login_at = CURRENT_TIMESTAMP 
          WHERE id = $1
        `;
        await db.tenantQuery(user.hotel_id, resetAttemptsQuery, [user.id]);

        // Create session via shared helper
        const sessionToken = await createUserSession(
          user.id,
          user.hotel_id,
          ipAddress,
          userAgent,
          headers
        );

        return {
          id: user.id,
          email: user.email,
          role: user.role,
          hotel_id: user.hotel_id,
          sessionToken,
          rememberMe: credentials?.remember_me === 'true',
        };
      }
    })
  ],

  session: {
    strategy: 'jwt',
    maxAge: 30 * 24 * 60 * 60, // 30 days max (controlled per-session via jwt callback)
  },

  jwt: {
    secret: process.env.NEXTAUTH_SECRET,
  },

  cookies: {
    sessionToken: {
      name: `${cookiePrefix}hotel.session-token`,
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: isProd,
      },
    },
    csrfToken: {
      name: `${cookiePrefix}hotel.csrf-token`,
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: isProd,
      },
    },
    callbackUrl: {
      name: `${cookiePrefix}hotel.callback-url`,
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: isProd,
      },
    },
  },

  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = (user as any).role;
        token.hotel_id = (user as any).hotel_id;
        token.sessionToken = (user as any).sessionToken;
        token.rememberMe = (user as any).rememberMe;
        token.iss = 'radha-ai';
        token.aud = 'radha-ai-hotel-portal';
        token.portal = 'hotel';
        if (!token.jti) {
          token.jti = crypto.randomUUID();
        }
        // If "Remember Me" was NOT checked, expire after 24 hours
        if (!(user as any).rememberMe) {
          (token as any).maxAge = 24 * 60 * 60;
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (token && session.user) {
        (session as any).user.id = token.id;
        (session as any).user.role = token.role;
        (session as any).user.hotel_id = token.hotel_id;
        (session as any).user.sessionToken = token.sessionToken;
        (session as any).user.iss = token.iss;
        (session as any).user.aud = token.aud;
        (session as any).user.portal = token.portal;
        (session as any).user.jti = token.jti;
      }
      return session;
    }
  },

  pages: {
    signIn: '/login',
    error: '/login',
  }
};

/**
 * Backward-compatible export.
 * 
 * All existing hotel API routes import { authOptions } from '@/lib/auth'.
 * This alias ensures they continue to work without modification.
 */
export const authOptions = hotelAuthOptions;
