import { Pool } from 'pg';

async function main() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL || 'postgresql://radha_app:radha_secure_app_pass_2026@127.0.0.1:5432/radha_ai?schema=public'
  });

  try {
    const hotels = await pool.query('SELECT COUNT(*)::int as cnt FROM hotels');
    console.log('Hotels:', hotels.rows[0].cnt);

    const hotelList = await pool.query('SELECT id, name FROM hotels LIMIT 5');
    console.log('Sample hotels:', JSON.stringify(hotelList.rows));

    const rooms = await pool.query('SELECT COUNT(*)::int as cnt FROM rooms');
    console.log('Rooms:', rooms.rows[0].cnt);

    const rt = await pool.query('SELECT COUNT(*)::int as cnt FROM room_types');
    console.log('Room types:', rt.rows[0].cnt);

    const bookings = await pool.query('SELECT COUNT(*)::int as cnt FROM bookings');
    console.log('Bookings:', bookings.rows[0].cnt);

    const revenueMetrics = await pool.query('SELECT COUNT(*)::int as cnt FROM revenue_metrics');
    console.log('Revenue metrics:', revenueMetrics.rows[0].cnt);

    const competitorPricing = await pool.query('SELECT COUNT(*)::int as cnt FROM competitor_pricing');
    console.log('Competitor pricing:', competitorPricing.rows[0].cnt);

    const demandForecasts = await pool.query('SELECT COUNT(*)::int as cnt FROM demand_forecasts');
    console.log('Demand forecasts:', demandForecasts.rows[0].cnt);

    const rateRecs = await pool.query('SELECT COUNT(*)::int as cnt FROM rate_recommendations');
    console.log('Rate recommendations:', rateRecs.rows[0].cnt);

    const pricingRules = await pool.query('SELECT COUNT(*)::int as cnt FROM dynamic_pricing_rules');
    console.log('Pricing rules:', pricingRules.rows[0].cnt);

  } catch (err) {
    console.error('Error:', err);
  } finally {
    await pool.end();
  }
}

main();
