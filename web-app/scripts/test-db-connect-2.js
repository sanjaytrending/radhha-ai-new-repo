const { Client } = require('pg');

const connStrings = [
  'postgresql://postgres.pfjujlzfwswujyjnvlup:RadhaHotelDbPass2026@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres?schema=public',
  'postgresql://postgres.pfjujlzfwswujyjnvlup:RadhaHotelDbPass2026@aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres?schema=public',
  'postgresql://postgres.pfjujlzfwswujyjnvlup:RadhaHotelDbPass2026@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres',
  'postgresql://postgres.pfjujlzfwswujyjnvlup:RadhaHotelDbPass2026@aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres',
];

async function testAll() {
  for (const cs of connStrings) {
    console.log('\nTesting:', cs.replace(/:RadhaHotelDbPass2026@/, ':****@'));
    const client = new Client({ connectionString: cs, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 10000 });
    try {
      await client.connect();
      const res = await client.query('SELECT 1 as result, current_database()');
      console.log('✅ SUCCESS! Result:', res.rows[0]);
      await client.end();
    } catch (err) {
      console.log('❌ FAILED:', err.message);
    }
  }
}

testAll();
