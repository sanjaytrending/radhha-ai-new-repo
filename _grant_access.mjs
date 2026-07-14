import { Pool } from 'pg';

// Connect as superuser via localhost trust auth
const pool = new Pool({
  host: 'localhost',
  port: 5432,
  database: 'radha_ai',
  user: 'postgres',
  connectionTimeoutMillis: 5000,
});

try {
  // Grant schema permissions
  await pool.query('GRANT ALL ON SCHEMA public TO radha_app');
  console.log('✅ GRANT ALL ON SCHEMA public TO radha_app');
  
  // Grant on existing tables
  await pool.query("GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO radha_app");
  console.log('✅ GRANT ALL PRIVILEGES ON ALL TABLES');
  
  await pool.query("GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO radha_app");
  console.log('✅ GRANT ALL PRIVILEGES ON ALL SEQUENCES');
  
  // Also grant create on schema
  await pool.query("ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO radha_app");
  console.log('✅ ALTER DEFAULT PRIVILEGES');

  console.log('\n✅ All permissions granted successfully');
} catch (err) {
  console.error('❌ Error:', err.message);
} finally {
  await pool.end();
}
