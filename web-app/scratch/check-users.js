const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

function loadEnv() {
  const envPath = path.join(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    fs.readFileSync(envPath, 'utf8').split('\n').forEach(line => {
      const m = line.trim().match(/^([\w.-]+)\s*=\s*(.*)?$/);
      if (m) {
        let v = m[2] || '';
        if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
        process.env[m[1]] = v;
      }
    });
  }
}
loadEnv();

const pool = new Pool({ connectionString: "postgresql://postgres:password@localhost:5432/radha_ai" });

async function run() {
  const client = await pool.connect();
  try {
    const hotels = await client.query('SELECT id, name FROM hotels');
    console.log('--- Hotels ---');
    console.log(hotels.rows);

    const users = await client.query('SELECT id, email, role, hotel_id, name FROM users');
    console.log('--- Users ---');
    console.log(users.rows);
  } catch (e) {
    console.error(e);
  } finally {
    client.release();
    await pool.end();
  }
}

run();
