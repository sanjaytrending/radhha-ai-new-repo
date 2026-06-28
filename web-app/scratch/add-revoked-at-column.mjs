import pg from 'pg';

const connectionString = process.env.DATABASE_URL || "postgresql://postgres:password@localhost:5432/radha_ai?schema=public";
const pool = new pg.Pool({ connectionString });

async function run() {
  const client = await pool.connect();
  try {
    console.log("Checking user_sessions table columns...");
    const checkRes = await client.query(`
      SELECT column_name 
      FROM information_schema.columns 
      WHERE table_name = 'user_sessions' AND column_name = 'revoked_at'
    `);
    
    if (checkRes.rowCount === 0) {
      console.log("Adding revoked_at column to user_sessions table...");
      await client.query(`
        ALTER TABLE user_sessions 
        ADD COLUMN revoked_at TIMESTAMP WITH TIME ZONE
      `);
      console.log("Successfully added revoked_at column!");
    } else {
      console.log("revoked_at column already exists.");
    }
  } catch (err) {
    console.error("Error executing DDL:", err);
  } finally {
    client.release();
    await pool.end();
  }
}

run();
