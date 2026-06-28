import { Client } from 'pg';

async function main() {
  const client = new Client({ connectionString: 'postgresql://postgres:password@localhost:5432/radha_ai' });
  try {
    await client.connect();
    console.log('Connected to DB.');
    
    const res = await client.query("SELECT set_config('app.current_hotel_id', $1, true) as val", [null]);
    console.log('Result of set_config with null:', res.rows[0].val);
    
    const check = await client.query("SELECT current_setting('app.current_hotel_id', true) as val");
    console.log('Current setting:', check.rows[0].val);
    
    await client.end();
  } catch (err: any) {
    console.error('Error occurred:', err.message);
    await client.end();
  }
}

main();
