const { Pool } = require('pg');

async function run() {
  const connectionString = "postgresql://postgres:password@localhost:5432/radha_ai";
  const pool = new Pool({ connectionString });
  const client = await pool.connect();
  try {
    console.log('Querying hotels table...');
    const res = await client.query('SELECT id, name, model_config FROM hotels');
    console.log('Found hotels:', res.rows.length);
    for (const row of res.rows) {
      console.log(`Hotel: ${row.name} (${row.id}), current model_config:`, row.model_config);
      const newConfig = { provider: 'gemini', model: 'gemini-2.0-flash' };
      console.log(`Updating model_config to:`, newConfig);
      await client.query(
        'UPDATE hotels SET model_config = $1 WHERE id = $2',
        [JSON.stringify(newConfig), row.id]
      );
      console.log('Update complete.');
    }
  } catch (err) {
    console.error('Error:', err.message);
  } finally {
    client.release();
    await pool.end();
  }
}

run();
