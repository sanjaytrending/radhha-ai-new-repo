import NextAuth from 'next-auth';
import { superAdminAuthOptions } from '@/lib/auth-super-admin';

/**
 * Super Admin NextAuth Route Handler
 * 
 * This is a completely separate NextAuth instance for Super Admin authentication.
 * It uses 'sa.*' cookie names, ensuring zero overlap with the hotel portal's
 * 'hotel.*' cookies.
 * 
 * Route: /api/auth/super-admin/[...nextauth]
 */
const handler = NextAuth(superAdminAuthOptions);
export { handler as GET, handler as POST };
