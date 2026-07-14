import { Pool } from 'pg';
const pool = new Pool({connectionString: process.env.DATABASE_URL || 'postgresql://radha_app:radha_secure_app_pass_2026@127.0.0.1:5432/radha_ai?schema=public'});
const r = await pool.query("SELECT conname, pg_get_constraintdef(oid) as condef FROM pg_constraint WHERE conrelid = 'bookings'::regclass AND contype = 'c'");
console.log(JSON.stringify(r.rows, null, 2));
await pool.end();
