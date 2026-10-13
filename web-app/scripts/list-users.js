const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

const envPath = path.join(process.cwd(), '.env.local');
if (fs.existsSync(envPath)) {
  fs.readFileSync(envPath, 'utf8').split('\n').forEach(line => {
    const m = line.match(/^\s*([\w.-]+)\s*=\s*"?(.*?)"?\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  });
}

const p = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  connectionTimeoutMillis: 8000,
});

async function main() {
  const res = await p.query('SELECT id, email, name, role, hotel_id FROM users ORDER BY created_at');
  console.log('Users:');
  res.rows.forEach(u => {
    console.log(`  ${u.email} | role=${u.role} | hotel=${u.hotel_id || '(none)'} | name=${u.name}`);
  });
  await p.end();
}
main().catch(e => { console.error(e.message); p.end(); });
