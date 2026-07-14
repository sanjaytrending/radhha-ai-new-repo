import { Pool } from 'pg';
const pool = new Pool({connectionString: process.env.DATABASE_URL || 'postgresql://radha_app:radha_secure_app_pass_2026@localhost:5432/radha_ai?schema=public', connectionTimeoutMillis: 5000});
try {
  const r = await pool.query("SELECT current_user, current_database() as db, version()");
  console.log(JSON.stringify(r.rows[0]));
  
  // Check if user can create in schema
  const r2 = await pool.query("SELECT has_schema_privilege(current_user, 'public', 'CREATE') as can_create");
  console.log('Can CREATE in public:', r2.rows[0].can_create);
  
  // Check for revenue tables
  const r3 = await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND (table_name LIKE '%revenue%' OR table_name LIKE '%rms%' OR table_name = 'revenue_metrics')");
  console.log('Revenue tables:', JSON.stringify(r3.rows.map(x => x.table_name)));
} catch(e) {
  console.error(e.message);
}
await pool.end();
