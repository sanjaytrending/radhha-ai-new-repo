import { Client } from 'pg';

async function testMockVector() {
  const client = new Client({ connectionString: 'postgresql://postgres:password@localhost:5432/radha_ai' });
  try {
    await client.connect();
    console.log('Connected to radha_ai.');
    
    // Drop existing if any
    await client.query(`
      DROP OPERATOR IF EXISTS <=> (vector, vector);
      DROP FUNCTION IF EXISTS cosine_distance(float8[], float8[]);
      DROP FUNCTION IF EXISTS cosine_distance(vector, vector);
    `);

    await client.query(`
      CREATE OR REPLACE FUNCTION cosine_distance(a vector, b vector)
      RETURNS float8 AS $$
      DECLARE
        dot float8 := 0;
        norm_a float8 := 0;
        norm_b float8 := 0;
        i int;
        a_arr float8[] := a::float8[];
        b_arr float8[] := b::float8[];
      BEGIN
        IF array_length(a_arr, 1) IS NULL OR array_length(b_arr, 1) IS NULL THEN
          RETURN 1.0;
        END IF;
        IF array_length(a_arr, 1) != array_length(b_arr, 1) THEN
          RETURN 1.0;
        END IF;
        FOR i IN 1..array_length(a_arr, 1) LOOP
          dot := dot + a_arr[i] * b_arr[i];
          norm_a := norm_a + a_arr[i] * a_arr[i];
          norm_b := norm_b + b_arr[i] * b_arr[i];
        END LOOP;
        IF norm_a = 0 OR norm_b = 0 THEN
          RETURN 1.0;
        END IF;
        RETURN 1.0 - (dot / (sqrt(norm_a) * sqrt(norm_b)));
      END;
      $$ LANGUAGE plpgsql IMMUTABLE STRICT;
    `);
    console.log('Function cosine_distance created.');

    await client.query(`
      CREATE OPERATOR <=> (
        LEFTARG = vector,
        RIGHTARG = vector,
        FUNCTION = cosine_distance,
        COMMUTATOR = <=>
      );
    `);
    console.log('Operator <=> created.');

    // Test query
    const res = await client.query(`
      SELECT ARRAY[1.0, 2.0]::vector <=> ARRAY[2.0, 3.0]::vector AS distance
    `);
    console.log('Distance Result:', res.rows[0].distance);

    await client.end();
  } catch (err: any) {
    console.error('Failed:', err.message);
    await client.end();
  }
}

testMockVector();
