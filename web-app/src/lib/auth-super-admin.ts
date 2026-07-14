import { AuthOptions } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import bcrypt from 'bcryptjs';
import { db } from './db/client';
import { logSecurityEvent } from './security/audit';
import { rateLimiter } from './security/rate-limiter';

/**
 * Radha AI — Super Admin Authentication Configuration
 * 
 * This is a completely isolated NextAuth instance for the Super Admin portal.
 * It uses a separate cookie prefix ('sa') so that Super Admin sessions
 * NEVER collide with Hotel Portal sessions.
 * 
 * Cookie names produced:
 *   sa.session-token
 *   sa.csrf-token
 *   sa.callback-url
 */
export const superAdminAuthOptions: AuthOptions = {
  providers: [
    CredentialsProvider({
      id: 'super-admin-credentials',
      name: 'Super Admin Credentials',
      credentials: {
        email: { label: 'Email', type: 'text' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials, req) {
        const headers = (req as any).headers || {};
        const ipAddress = headers['x-forwarded-for'] || '0.0.0.0';

        // Rate limit: 10 login attempts per minute per IP
        const loginAllowed = await rateLimiter.isAllowed(`sa_login:${ipAddress}`, 10, 60, null);
        if (!loginAllowed) {
          logSecurityEvent(null, null, 'rate_limit_violation', 'high', ipAddress, {
            reason: 'Super Admin login rate limit exceeded',
            email: credentials?.email,
          });
          throw new Error('Too many login attempts. Please try again in a moment.');
        }

        if (!credentials?.email || !credentials?.password) {
          throw new Error('Email and password are required.');
        }

        // Lookup user by email
        const userQuery = 'SELECT * FROM lookup_user_by_email($1) LIMIT 1';
        const userRes = await db.query(userQuery, [credentials.email.toLowerCase().trim()]);

        if (userRes.rowCount === 0) {
          logSecurityEvent(null, null, 'failed_login', 'medium', ipAddress, {
            email: credentials.email,
            reason: 'Super Admin login attempt — email not found',
            portal: 'super-admin',
          });
          throw new Error('Invalid credentials.');
        }

        const user = userRes.rows[0];

        // ── CRITICAL: Only allow Super Admin role ──
        if (user.role !== 'Super Admin') {
          logSecurityEvent(null, null, 'failed_login', 'high', ipAddress, {
            email: credentials.email,
            reason: 'Non-Super Admin attempted Super Admin portal login',
            portal: 'super-admin',
            actualRole: user.role,
          });
          throw new Error('Invalid credentials.');
        }

        // Progressive account lockout
        const now = new Date();
        if (user.locked_until && new Date(user.locked_until) > now) {
          logSecurityEvent(user.hotel_id, user.id, 'suspicious_login', 'high', ipAddress, {
            email: credentials.email,
            reason: 'Attempted login to locked Super Admin account',
            locked_until: user.locked_until,
          });
          throw new Error(`Account is locked. Please try again after ${new Date(user.locked_until).toLocaleTimeString()}.`);
        }

        // Verify password
        const passwordMatch = bcrypt.compareSync(credentials.password, user.password_hash);
        if (!passwordMatch) {
          const attempts = user.failed_login_attempts + 1;
          let lockedUntil: Date | null = null;
          let severity: 'low' | 'medium' | 'high' | 'critical' = 'medium';

          if (attempts >= 10) {
            lockedUntil = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24h
            severity = 'critical';
          } else if (attempts >= 5) {
            lockedUntil = new Date(Date.now() + 30 * 60 * 1000); // 30 min
            severity = 'high';
          } else if (attempts >= 3) {
            lockedUntil = new Date(Date.now() + 15 * 60 * 1000); // 15 min
            severity = 'medium';
          }

          // Super Admin has no hotel_id, use direct query
          await db.query(
            'UPDATE users SET failed_login_attempts = $1, locked_until = $2 WHERE id = $3',
            [attempts, lockedUntil, user.id]
          );

          logSecurityEvent(null, user.id, 'failed_login', severity, ipAddress, {
            email: credentials.email,
            attempts,
            locked_until: lockedUntil,
            portal: 'super-admin',
          });

          throw new Error('Invalid credentials.');
        }

        // Success: Reset attempts counter
        await db.query(
          'UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = CURRENT_TIMESTAMP WHERE id = $1',
          [user.id]
        );

        // Successful login is tracked via last_login_at update above.
        // Security event logging is reserved for threat-related events.

        return {
          id: user.id,
          email: user.email,
          name: user.name || user.email,
          role: user.role,
        };
      },
    }),
  ],

  session: {
    strategy: 'jwt',
    maxAge: 8 * 60 * 60, // 8 hours — shorter for Super Admin security
  },

  jwt: {
    secret: process.env.NEXTAUTH_SECRET,
  },

  cookies: {
    sessionToken: {
      name: 'sa.session-token',
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: process.env.NODE_ENV === 'production',
      },
    },
    csrfToken: {
      name: 'sa.csrf-token',
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: process.env.NODE_ENV === 'production',
      },
    },
    callbackUrl: {
      name: 'sa.callback-url',
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: process.env.NODE_ENV === 'production',
      },
    },
  },

  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.email = user.email;
        token.role = (user as any).role;
        // ── CRITICAL: NO hotel_id, NO tenant context ──
      }
      return token;
    },
    async session({ session, token }) {
      if (token && session.user) {
        (session as any).user.id = token.id;
        (session as any).user.role = token.role;
        // ── CRITICAL: NO hotel_id, NO tenant context ──
      }
      return session;
    },
  },

  pages: {
    signIn: '/login?portal=super-admin',
    error: '/login?portal=super-admin',
  },
};
