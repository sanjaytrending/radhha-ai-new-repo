import NextAuth, { AuthOptions } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { db } from '@/lib/db/client';
import { decryptSecret } from '@/lib/security/secrets';
import { verifyTOTP } from '@/lib/security/totp';
import { logSecurityEvent } from '@/lib/security/audit';
import { rateLimiter } from '@/lib/security/rate-limiter';


export const authOptions: AuthOptions = {
  providers: [
    CredentialsProvider({
      name: 'Credentials',
      credentials: {
        email: { label: 'Email', type: 'text' },
        password: { label: 'Password', type: 'password' },
        mfaToken: { label: 'MFA Token', type: 'text', optional: true },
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
          } catch (e) {
            throw new Error('MFA challenge expired or invalid.');
          }

          if (decoded.purpose !== 'mfa_challenge' || !decoded.sub) {
            throw new Error('Invalid MFA challenge payload.');
          }

          const userId = decoded.sub;

          // Fetch user
          const userRes = await db.query(
            'SELECT * FROM users WHERE id = $1 LIMIT 1',
            [userId]
          );

          if (userRes.rowCount === 0) {
            throw new Error('User not found.');
          }

          const user = userRes.rows[0];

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
              await db.query(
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

          // Create session telemetry
          const sessionToken = crypto.randomBytes(32).toString('hex');
          const sessionTokenHash = crypto.createHash('sha256').update(sessionToken).digest('hex');
          const sessionMaxAge = 24 * 60 * 60;
          const expiresAt = new Date(Date.now() + sessionMaxAge * 1000);

          const country = headers['x-vercel-ip-country'] || 'Local';
          const city = headers['x-vercel-ip-city'] || 'Local';
          const deviceName = userAgent.includes('Mobile') ? 'Mobile Device' : 'Desktop Browser';

          const insertSessionQuery = `
            INSERT INTO user_sessions (
              user_id, hotel_id, session_token_hash, refresh_token_hash, 
              ip_address, user_agent, device_name, country, city, expires_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
          `;
          
          const refreshToken = crypto.randomBytes(32).toString('hex');
          const refreshTokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');

          await db.query(insertSessionQuery, [
            user.id,
            user.hotel_id,
            sessionTokenHash,
            refreshTokenHash,
            ipAddress,
            userAgent,
            deviceName,
            country,
            city,
            expiresAt
          ]);

          return {
            id: user.id,
            email: user.email,
            role: user.role,
            hotel_id: user.hotel_id,
            sessionToken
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

        // Verify password hash
        const passwordMatch = bcrypt.compareSync(credentials.password, user.password_hash);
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

        // Generate secure session identifier and its SHA-256 hash
        const sessionToken = crypto.randomBytes(32).toString('hex');
        const sessionTokenHash = crypto.createHash('sha256').update(sessionToken).digest('hex');
        const sessionMaxAge = 24 * 60 * 60;
        const expiresAt = new Date(Date.now() + sessionMaxAge * 1000);

        const country = headers['x-vercel-ip-country'] || 'Local';
        const city = headers['x-vercel-ip-city'] || 'Local';
        const deviceName = userAgent.includes('Mobile') ? 'Mobile Device' : 'Desktop Browser';

        // Write telemetry user session registry
        const insertSessionQuery = `
          INSERT INTO user_sessions (
            user_id, hotel_id, session_token_hash, refresh_token_hash, 
            ip_address, user_agent, device_name, country, city, expires_at
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        `;
        
        const refreshToken = crypto.randomBytes(32).toString('hex');
        const refreshTokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');

        await db.query(insertSessionQuery, [
          user.id,
          user.hotel_id,
          sessionTokenHash,
          refreshTokenHash,
          ipAddress,
          userAgent,
          deviceName,
          country,
          city,
          expiresAt
        ]);

        return {
          id: user.id,
          email: user.email,
          role: user.role,
          hotel_id: user.hotel_id,
          sessionToken
        };
      }
    })
  ],
  session: {
    strategy: 'jwt',
    maxAge: 24 * 60 * 60, // 24 hours
  },
  jwt: {
    secret: process.env.NEXTAUTH_SECRET,
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = (user as any).role;
        token.hotel_id = (user as any).hotel_id;
        token.sessionToken = (user as any).sessionToken;
      }
      return token;
    },
    async session({ session, token }) {
      if (token && session.user) {
        (session as any).user.id = token.id;
        (session as any).user.role = token.role;
        (session as any).user.hotel_id = token.hotel_id;
        (session as any).user.sessionToken = token.sessionToken;
      }
      return session;
    }
  },
  pages: {
    signIn: '/login',
    error: '/login',
  }
};

const handler = NextAuth(authOptions);
export { handler as GET, handler as POST };
