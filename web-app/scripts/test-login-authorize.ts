import path from 'path';
import fs from 'fs';
import bcrypt from 'bcryptjs';

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://postgres:password@localhost:5432/jjnexus_dev';

import { db } from '../src/lib/db/client';
import { hotelAuthOptions } from '../src/lib/auth';

async function testAuthorize() {
  console.log('=== TESTING NEXTAUTH AUTHORIZE FUNCTION ===\n');

  const email = 'admin@hotel.com';
  const password = 'LocalAdmin123!';

  const userRes = await db.query('SELECT * FROM lookup_user_by_email($1) LIMIT 1', [email]);
  const user = userRes.rows[0];

  console.log('User Role:', user.role);
  console.log('User Hotel ID:', user.hotel_id);

  const passwordMatch = await bcrypt.compare(password, user.password_hash);
  console.log('1. Password Match:', passwordMatch);

  const { checkPasswordExpiry } = await import('../src/lib/security/password-policy');
  const expiryCheck = await checkPasswordExpiry(user.id, user.hotel_id);
  console.log('2. Password Expiry Check:', expiryCheck);

  const hotelRes = await db.query('SELECT status FROM hotels WHERE id = $1', [user.hotel_id]);
  console.log('3. Hotel Status Query:', hotelRes.rows);

  const { rateLimiter } = await import('../src/lib/security/rate-limiter');
  const loginAllowed = await rateLimiter.isAllowed(`login:127.0.0.1`, 10, 60, null);
  console.log('4. Rate Limiter Allowed:', loginAllowed);

  // Call authorize provider directly
  const provider = hotelAuthOptions.providers[0] as any;
  try {
    const result = await provider.authorize({ email, password }, { headers: { 'x-forwarded-for': '127.0.0.1', 'user-agent': 'TestBrowser' } });
    console.log('\n5. Authorize Result:', result);
  } catch (err: any) {
    console.error('\n5. Authorize Error:', err);
  }

  process.exit(0);
}

testAuthorize().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
