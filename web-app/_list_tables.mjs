import { Pool } from 'pg';
const pool = new Pool({connectionString: process.env.DATABASE_URL || 'postgresql://radha_app:radha_secure_app_pass_2026@localhost:5432/radha_ai?schema=public', connectionTimeoutMillis: 5000});
try {
  const r = await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND (table_name LIKE '%revenue%' OR table_name LIKE '%rms%' OR table_name = 'revenue_metrics')");
  console.log(JSON.stringify(r.rows.map(x => x.table_name)));
} catch(e) {
  console.error(e.message);
}
await pool.end();
