const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

function loadEnv() {
  const envPath = path.join(process.cwd(), '.env.local');
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf8');
    content.split('\n').forEach((line) => {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        let val = match[2] || '';
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        process.env[match[1]] = val.trim();
      }
    });
  }
}

loadEnv();

const dbUrl = process.env.DATABASE_URL;

if (!dbUrl) {
  console.log('No DATABASE_URL in .env.local');
  process.exit(1);
}

const pool = new Pool({
  connectionString: dbUrl,
  ssl: { rejectUnauthorized: false },
  connectionTimeoutMillis: 5000,
});

async function main() {
  try {
    const res = await pool.query(`
      SELECT h.id, h.name, h.address, h.model_config, h.created_at,
             COUNT(DISTINCT u.id) as user_count,
             COUNT(DISTINCT r.id) as room_count,
             COUNT(DISTINCT b.id) as booking_count,
             COUNT(DISTINCT c.id) as conversation_count
      FROM hotels h
      LEFT JOIN users u ON u.hotel_id = h.id
      LEFT JOIN rooms r ON r.hotel_id = h.id
      LEFT JOIN bookings b ON b.hotel_id = h.id
      LEFT JOIN conversations c ON c.hotel_id = h.id
      GROUP BY h.id
      ORDER BY h.created_at DESC
    `);
    console.log('SUCCESS:', JSON.stringify(res.rows, null, 2));
  } catch (err) {
    console.log('DB_ERROR:', err.message);
  } finally {
    await pool.end();
  }
}

main();
