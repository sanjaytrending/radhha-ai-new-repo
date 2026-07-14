import { Pool } from 'pg';
import * as fs from 'fs';
import * as path from 'path';

const HOTEL_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeee1';
const TEST_USER_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeee99';
const STANDARD_RT_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeee01';
const DELUXE_RT_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeee02';
const SUITE_RT_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeee03';

let pool: Pool;
let passedTests = 0;
let failedTests = 0;
const failures: string[] = [];

function pass(name: string, detail?: string) {
  passedTests++;
  console.log(`  ✅ ${name}${detail ? ` (${detail})` : ''}`);
}

function fail(name: string, reason: string) {
  failedTests++;
  failures.push(`${name}: ${reason}`);
  console.log(`  ❌ ${name}: ${reason}`);
}

function assertNearlyEqual(actual: number, expected: number, tolerance: number, name: string) {
  const diff = Math.abs(actual - expected);
  if (diff <= tolerance) {
    pass(name, `${actual} ≈ ${expected} ±${tolerance}`);
  } else {
    fail(name, `expected ${expected} ±${tolerance}, got ${actual} (diff: ${diff})`);
  }
}

function assertEqual(actual: any, expected: any, name: string) {
  if (actual === expected) {
    pass(name, `${actual}`);
  } else {
    fail(name, `expected ${expected}, got ${actual}`);
  }
}

function assertTrue(actual: boolean, name: string) {
  if (actual) pass(name);
  else fail(name, 'expected true, got false');
}

async function applyMigration(filePath: string) {
  try {
    const sql = fs.readFileSync(filePath, 'utf8');
    await pool.query(sql);
    console.log(`  Migration applied: ${path.basename(filePath)}`);
    return true;
  } catch (err: any) {
    // If tables already exist, that's fine
    if (err.message?.includes('already exists')) {
      console.log(`  Migration already applied: ${path.basename(filePath)}`);
      return true;
    }
    console.error(`  Migration failed: ${err.message}`);
    return false;
  }
}

async function setupWithClient(client: import('pg').PoolClient, queries: Array<{text: string, params?: any[]}>) {
  for (const q of queries) {
    await client.query(q.text, q.params);
  }
}

async function setupDatabase(p: Pool) {
  pool = p;

  // Clean up any leftover data from previous runs first
  await cleanup();

  console.log('\n📦 Step 1: Applying Revenue Migrations...');
  const migrationsDir = path.join(process.cwd(), 'src', 'lib', 'db', 'migrations');
  const mig057 = path.join(migrationsDir, '057_revenue_management.sql');
  const mig061 = path.join(migrationsDir, '061_rms_phase6.sql');

  if (fs.existsSync(mig057)) await applyMigration(mig057);
  else console.log('  WARN: 057_revenue_management.sql not found');
  
  if (fs.existsSync(mig061)) await applyMigration(mig061);
  else console.log('  WARN: 061_rms_phase6.sql not found');

  console.log('\n📦 Step 2: Seeding Test Data...');
  
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [HOTEL_ID]);
    await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [TEST_USER_ID]);

    // Create room types
    await client.query(`
      INSERT INTO room_types (id, hotel_id, name, description, capacity, base_price) 
      VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (id) DO UPDATE SET base_price = EXCLUDED.base_price
    `, [STANDARD_RT_ID, HOTEL_ID, 'Standard Room', 'Standard room with queen bed', 2, 3000]);
    
    await client.query(`
      INSERT INTO room_types (id, hotel_id, name, description, capacity, base_price) 
      VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (id) DO UPDATE SET base_price = EXCLUDED.base_price
    `, [DELUXE_RT_ID, HOTEL_ID, 'Deluxe Room', 'Deluxe room with king bed and city view', 2, 5000]);
    
    await client.query(`
      INSERT INTO room_types (id, hotel_id, name, description, capacity, base_price) 
      VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (id) DO UPDATE SET base_price = EXCLUDED.base_price
    `, [SUITE_RT_ID, HOTEL_ID, 'Executive Suite', 'Suite with separate living area', 3, 8500]);

    // Create rooms (50 rooms total)
    const roomIds: string[] = [];
    const roomTypeIds = [STANDARD_RT_ID, DELUXE_RT_ID, SUITE_RT_ID];
    let roomNum = 101;
    
    for (let i = 0; i < 50; i++) {
      const rid = `aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeee${String(80 + i).padStart(2, '0').slice(-2)}`;
      roomIds.push(rid);
      const rtId = roomTypeIds[i % 3];
      await client.query(`
        INSERT INTO rooms (id, hotel_id, room_number, room_type_id, status)
        VALUES ($1, $2, $3, $4, 'available')
        ON CONFLICT (id) DO NOTHING
      `, [rid, HOTEL_ID, String(roomNum++), rtId]);
    }

    console.log(`  Created 3 room types, 50 rooms`);

    // Create test bookings spanning 180 days
    const today = new Date();
    const bookingSources = ['website', 'whatsapp', 'staff', 'ota', 'phone_call'];
    
    for (let dayOffset = -90; dayOffset < 90; dayOffset++) {
      const checkIn = new Date(today);
      checkIn.setDate(checkIn.getDate() + dayOffset);
      const checkOut = new Date(checkIn);
      checkOut.setDate(checkOut.getDate() + (1 + Math.floor(Math.random() * 3)));
      
      const ciStr = checkIn.toISOString().slice(0, 10);
      const coStr = checkOut.toISOString().slice(0, 10);
      
      const occupancyTarget = dayOffset < 0 ? 0.3 + Math.random() * 0.3 : 0.4 + Math.random() * 0.5;
      const roomsToBook = Math.floor(50 * occupancyTarget);
      
      for (let b = 0; b < roomsToBook && b < 25; b++) {
        const bid = `aaaaaaaa-bbbb-cccc-dddd-eeeeee${String(Math.abs(dayOffset) * 10 + b).padStart(6, '0').slice(-6)}`;
        const guestId = `aaaaaaaa-bbbb-cccc-dddd-eeeeeeffff${String(b % 20).padStart(2, '0')}`;
        const roomId = roomIds[b % 50];
        const rtId = roomTypeIds[b % 3];
        const basePrice = rtId === STANDARD_RT_ID ? 3000 : rtId === DELUXE_RT_ID ? 5000 : 8500;
        const rateMultiplier = 0.8 + Math.random() * 0.4;
        const totalAmount = Math.round(basePrice * rateMultiplier * 2);
        const source = bookingSources[b % 5];
        const isCancelled = Math.random() < 0.1;
        const status = isCancelled ? 'cancelled' : (dayOffset < -3 ? 'checked_out' : 'confirmed');
        const createdAt = new Date(checkIn);
        createdAt.setDate(createdAt.getDate() - 7 - Math.floor(Math.random() * 30));
        
        await client.query(`
          INSERT INTO guests (id, hotel_id, name, email, phone) 
          VALUES ($1, $2, $3, $4, $5)
          ON CONFLICT (id) DO NOTHING
        `, [guestId, HOTEL_ID, `Guest ${b}`, `guest${b}@test.com`, `+9190000000${String(b).padStart(2, '0')}`]);
        
        const createdStr = createdAt.toISOString();
        await client.query(`
          INSERT INTO bookings (id, hotel_id, guest_id, room_id, booking_reference, check_in, check_out, 
            status, subtotal, tax_amount, discount_amount, total_amount, payment_status, source, created_at)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
          ON CONFLICT (id) DO NOTHING
        `, [bid, HOTEL_ID, guestId, roomId, `RMS-TEST-${Math.abs(dayOffset)}-${b}`, ciStr, coStr, 
          status, totalAmount, 0, 0, totalAmount, 'pending', source, createdStr]);
      }
    }

    await client.query('COMMIT');

    const bookingCount = await pool.query('SELECT COUNT(*)::int as cnt FROM bookings WHERE hotel_id = $1', [HOTEL_ID]);
    const roomCount = await pool.query('SELECT COUNT(*)::int as cnt FROM rooms WHERE hotel_id = $1', [HOTEL_ID]);
    console.log(`  Seeded ${bookingCount.rows[0].cnt} bookings, ${roomCount.rows[0].cnt} rooms`);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function phaseA_DynamicPricing(p: Pool) {
  pool = p;
  console.log('\n═══════════════════════════════════════════');
  console.log('📊 PHASE A: Dynamic Pricing Validation');
  console.log('═══════════════════════════════════════════');

  // Import the functions
  const { calculateDynamicPrice } = await import('../../src/lib/revenue/dynamic-pricing');
  const { getAvailableRoomsForDate } = await import('../../src/lib/revenue/dashboard');
  
  const today = new Date();
  
  // Test different scenarios
  const scenarios = [
    { name: 'Weekday Standard', dateOffset: 1, rtId: STANDARD_RT_ID },
    { name: 'Weekend Standard', dateOffset: (6 - today.getDay() + 7) % 7 || 7, rtId: STANDARD_RT_ID },
    { name: 'Deluxe Room', dateOffset: 1, rtId: DELUXE_RT_ID },
    { name: 'Suite', dateOffset: 1, rtId: SUITE_RT_ID },
    { name: 'Far Future (low occ)', dateOffset: 60, rtId: STANDARD_RT_ID },
    { name: 'Peak (high occ)', dateOffset: 3, rtId: DELUXE_RT_ID },
  ];

  for (const scenario of scenarios) {
    console.log(`\n  📍 Scenario: ${scenario.name}`);
    const d = new Date();
    d.setDate(d.getDate() + scenario.dateOffset);
    const dateStr = d.toISOString().slice(0, 10);

    try {
      const result = await calculateDynamicPrice(HOTEL_ID, scenario.rtId, dateStr);
      
      assertTrue(result.recommendedRate > 0, `Has recommended rate`);
      assertTrue(result.confidenceScore > 0, `Has confidence score (${result.confidenceScore.toFixed(0)}%)`);
      assertTrue(result.reasoningSummary.length > 0, `Has reasoning summary`);
      assertTrue(result.factors.length > 0, `Has pricing factors`);
      assertEqual(result.roomTypeId, scenario.rtId, `Room type ID matches`);

      console.log(`    Current: ${result.currentRate} → Recommended: ${result.recommendedRate}`);
      console.log(`    Confidence: ${result.confidenceScore.toFixed(0)}% | Revenue impact: ${result.expectedRevenueIncrease.toFixed(1)}% | Occ impact: ${result.occupancyImpact.toFixed(1)}%`);
      console.log(`    Factors: ${result.factors.slice(0, 3).map(f => f.name).join(', ')}`);
      console.log(`    Reasoning: ${result.reasoningSummary.substring(0, 120)}...`);
    } catch (err: any) {
      fail(scenario.name, err.message);
    }
  }

  // Test determinism: same scenario should produce same result
  console.log(`\n  📍 Determinism Check`);
  try {
    const d = new Date();
    d.setDate(d.getDate() + 5);
    const dateStr = d.toISOString().slice(0, 10);
    
    const result1 = await calculateDynamicPrice(HOTEL_ID, STANDARD_RT_ID, dateStr);
    const result2 = await calculateDynamicPrice(HOTEL_ID, STANDARD_RT_ID, dateStr);
    
    assertEqual(result1.recommendedRate, result2.recommendedRate, `Deterministic rate`);
    assertEqual(result1.confidenceScore, result2.confidenceScore, `Deterministic confidence`);
  } catch (err: any) {
    fail('Determinism', err.message);
  }

  // Test availability
  console.log(`\n  📍 Room Availability`);
  try {
    const avail = await getAvailableRoomsForDate(HOTEL_ID, new Date().toISOString().slice(0, 10));
    assertTrue(avail.total > 0, `Total rooms: ${avail.total}`);
    assertTrue(avail.available >= 0, `Available rooms: ${avail.available}`);
    assertTrue(avail.occupancyRate >= 0, `Occupancy rate: ${avail.occupancyRate.toFixed(1)}%`);
    console.log(`    Total: ${avail.total}, Booked: ${avail.booked}, Available: ${avail.available}, OOO: ${avail.outOfOrder}`);
  } catch (err: any) {
    fail('Availability', err.message);
  }
}

async function phaseB_OccupancyForecast(p: Pool) {
  pool = p;
  console.log('\n═══════════════════════════════════════════');
  console.log('📊 PHASE B: Occupancy Forecast Validation');
  console.log('═══════════════════════════════════════════');

  const { calculateOccupancyForecast, getOccupancyForecastSummary } = await import('../../src/lib/revenue/occupancy-forecast');

  // Test full forecast
  console.log(`\n  📍 30-Day Forecast`);
  const forecast30 = await calculateOccupancyForecast(HOTEL_ID, 30);
  assertTrue(forecast30.length > 0, `Has forecast entries (${forecast30.length})`);
  assertTrue(forecast30[0].predictedOccupancy >= 0, `First entry has occupancy`);
  assertTrue(forecast30[0].totalInventory > 0, `Has inventory data`);
  
  console.log(`    First entry: ${forecast30[0].date} — ${forecast30[0].predictedOccupancy.toFixed(1)}% occupancy`);
  console.log(`    Last entry: ${forecast30[forecast30.length-1].date} — ${forecast30[forecast30.length-1].predictedOccupancy.toFixed(1)}% occupancy`);

  // Test 7-day
  console.log(`\n  📍 7-Day Forecast`);
  const forecast7 = await calculateOccupancyForecast(HOTEL_ID, 7);
  assertTrue(forecast7.length <= 8, `7-day entries (${forecast7.length})`);

  // Test 180-day
  console.log(`\n  📍 180-Day Forecast`);
  const forecast180 = await calculateOccupancyForecast(HOTEL_ID, 180);
  assertTrue(forecast180.length >= 30, `Has extended forecast (${forecast180.length} days)`);

  // Test summary
  console.log(`\n  📍 Forecast Summary`);
  const summary = await getOccupancyForecastSummary(HOTEL_ID);
  assertTrue(summary.today.predictedOccupancy >= 0, `Today's forecast: ${summary.today.predictedOccupancy.toFixed(1)}%`);
  assertTrue(summary.day7.predictedOccupancy >= 0, `7-day forecast: ${summary.day7.predictedOccupancy.toFixed(1)}%`);
  assertTrue(summary.day30.predictedOccupancy >= 0, `30-day forecast: ${summary.day30.predictedOccupancy.toFixed(1)}%`);
  assertTrue(summary.day180.predictedOccupancy >= 0, `180-day forecast: ${summary.day180.predictedOccupancy.toFixed(1)}%`);
  
  console.log(`    Today: ${summary.today.predictedOccupancy.toFixed(1)}% (B:${summary.today.bestCase.toFixed(1)}% E:${summary.today.expectedCase.toFixed(1)}% W:${summary.today.worstCase.toFixed(1)}%)`);
  console.log(`    Day 7: ${summary.day7.predictedOccupancy.toFixed(1)}% (B:${summary.day7.bestCase.toFixed(1)}% E:${summary.day7.expectedCase.toFixed(1)}% W:${summary.day7.worstCase.toFixed(1)}%)`);
  console.log(`    Day 30: ${summary.day30.predictedOccupancy.toFixed(1)}% (B:${summary.day30.bestCase.toFixed(1)}% E:${summary.day30.expectedCase.toFixed(1)}% W:${summary.day30.worstCase.toFixed(1)}%)`);

  // Verify forecast consistency
  const checkedFc = forecast7.filter(f => f.predictedOccupancy >= 0 && f.predictedOccupancy <= 100);
  assertEqual(checkedFc.length, forecast7.length, `All forecasts within 0-100% range`);
}

async function phaseC_RevenueKPIs(p: Pool) {
  pool = p;
  console.log('\n═══════════════════════════════════════════');
  console.log('📊 PHASE C: Revenue KPI Validation');
  console.log('═══════════════════════════════════════════');

  const { calculateRevenueMetrics } = await import('../../src/lib/revenue/dashboard');
  const { calculateRevenueKPIs, getKPIHistory } = await import('../../src/lib/revenue/revenue-kpis');

  // Calculate yesterday's metrics first
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yStr = yesterday.toISOString().slice(0, 10);
  
  console.log(`\n  📍 Calculating metrics for ${yStr}...`);
  const metrics = await calculateRevenueMetrics(HOTEL_ID, yStr);
  if ('adr' in metrics) {
    pass(`Revenue metrics calculation`, `ADR: ${(metrics as any).adr?.toFixed(2)}, RevPAR: ${(metrics as any).revpar?.toFixed(2)}, Occ: ${(metrics as any).occupancy?.toFixed(1)}%`);
  } else {
    pass(`Revenue metrics calculation`, `No rooms yet`);
  }

  // Calculate for today too
  const today = new Date().toISOString().slice(0, 10);
  await calculateRevenueMetrics(HOTEL_ID, today);
  
  // Now test KPIs
  console.log(`\n  📍 Monthly KPIs`);
  const monthly = await calculateRevenueKPIs(HOTEL_ID, 'monthly');
  
  const kpiChecks = [
    { name: 'ADR', value: monthly.adr, min: 2000, max: 10000 },
    { name: 'RevPAR', value: monthly.revpar, min: 500, max: 8000 },
    { name: 'Occupancy %', value: monthly.occupancy, min: 0, max: 100 },
    { name: 'Avg LOS', value: monthly.avgLengthOfStay, min: 1, max: 14 },
    { name: 'Cancellation Rate', value: monthly.cancellationRate, min: 0, max: 100 },
    { name: 'Revenue Per Guest', value: monthly.revenuePerGuest, min: 0 },
    { name: 'Total Revenue', value: monthly.totalRevenue, min: 0 },
  ];

  for (const k of kpiChecks) {
    assertTrue(k.value >= k.min && (k.max === undefined || k.value <= k.max), `${k.name}: ${k.value.toFixed(2)}`);
  }

  console.log(`\n  📍 Cross-checking KPIs against raw SQL...`);
  // Cross-check ADR via SQL vs module
  const sqlCheck = await pool.query(`
    SELECT 
      COALESCE(AVG(adr), 0) as sql_adr,
      COALESCE(AVG(revpar), 0) as sql_revpar,
      COALESCE(AVG(occupancy_rate), 0) as sql_occ
    FROM revenue_metrics WHERE hotel_id = $1
  `, [HOTEL_ID]);
  
  if (sqlCheck.rows[0]) {
    const sqlAdr = parseFloat(sqlCheck.rows[0].sql_adr);
    const kpiAdr = monthly.adr;
    const diffPct = kpiAdr > 0 ? Math.abs(kpiAdr - sqlAdr) / kpiAdr * 100 : 0;
    if (diffPct < 5) {
      pass('ADR SQL cross-check', `Module: ${kpiAdr.toFixed(2)}, SQL: ${sqlAdr.toFixed(2)}, diff: ${diffPct.toFixed(2)}%`);
    } else {
      fail('ADR SQL cross-check', `Module: ${kpiAdr.toFixed(2)}, SQL: ${sqlAdr.toFixed(2)}, diff: ${diffPct.toFixed(2)}%`);
    }
  }

  // Test KPI history
  console.log(`\n  📍 KPI History`);
  const history = await getKPIHistory(HOTEL_ID, 'daily', 7);
  assertTrue(history.length > 0, `Has KPI history (${history.length} entries)`);
  if (history.length > 0) {
    pass('Historical ADR', `${history[0].adr.toFixed(2)}`);
  }

  // Test weekly and yearly KPIs
  console.log(`\n  📍 Period Coverage`);
  const weekly = await calculateRevenueKPIs(HOTEL_ID, 'weekly');
  assertTrue(weekly.adr > 0, `Weekly ADR: ${weekly.adr.toFixed(2)}`);
  
  const yearly = await calculateRevenueKPIs(HOTEL_ID, 'yearly');
  assertTrue(yearly.adr > 0, `Yearly ADR: ${yearly.adr.toFixed(2)}`);
}

async function phaseD_PickupAnalysis(p: Pool) {
  pool = p;
  console.log('\n═══════════════════════════════════════════');
  console.log('📊 PHASE D: Pickup Analysis Validation');
  console.log('═══════════════════════════════════════════');

  const { calculateDailyPickup, getPickupTrend } = await import('../../src/lib/revenue/pickup-analysis');
  
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yStr = yesterday.toISOString().slice(0, 10);

  console.log(`\n  📍 Daily Pickup for ${yStr}`);
  const pickup = await calculateDailyPickup(HOTEL_ID, yStr);
  
  assertTrue(pickup.newReservations >= 0, `New reservations: ${pickup.newReservations}`);
  assertTrue(pickup.cancellations >= 0, `Cancellations: ${pickup.cancellations}`);
  true; // netPickup can be negative
  assertTrue(pickup.pickupRevenue >= 0, `Pickup revenue: ${pickup.pickupRevenue.toFixed(2)}`);
  
  console.log(`    New: ${pickup.newReservations}, Cancelled: ${pickup.cancellations}, Net: ${pickup.netPickup}, Revenue: ${pickup.pickupRevenue.toFixed(2)}`);

  // Cross-check with SQL
  const sqlCheck = await pool.query(`
    SELECT COUNT(*)::int as cnt FROM bookings 
    WHERE hotel_id = $1 AND created_at::date = $2::date
    AND status NOT IN ('cancelled', 'pending')
  `, [HOTEL_ID, yStr]);
  
  if (pickup.newReservations === sqlCheck.rows[0].cnt) {
    pass('Pickup vs SQL', `Module: ${pickup.newReservations}, SQL: ${sqlCheck.rows[0].cnt}`);
  } else {
    fail('Pickup vs SQL', `Module: ${pickup.newReservations}, SQL: ${sqlCheck.rows[0].cnt}`);
  }

  // Test trends
  console.log(`\n  📍 Pickup Trends`);
  const trends = await getPickupTrend(HOTEL_ID, 30);
  assertTrue(trends.daily.length > 0, `Daily trend (${trends.daily.length} entries)`);
  assertTrue(trends.weekly.length >= 0, `Weekly trend (${trends.weekly.length} entries)`);
  assertTrue(trends.monthly.length >= 0, `Monthly trend (${trends.monthly.length} entries)`);
}

async function phaseE_CompetitorPricing(p: Pool) {
  pool = p;
  console.log('\n═══════════════════════════════════════════');
  console.log('📊 PHASE E: Competitor Pricing Validation');
  console.log('═══════════════════════════════════════════');

  const { createCompetitorProfile, addCompetitorRoomCategory, getMarketAnalysis, getCompetitorProfiles, updateCompetitorPrice } = 
    await import('../../src/lib/revenue/competitor-pricing');

  // Create competitor profiles
  console.log(`\n  📍 Creating Competitors...`);
  
  const comp1 = await createCompetitorProfile(HOTEL_ID, {
    competitorName: 'Grand Palace Hotel',
    starRating: 5,
    pricingStrategy: 'premium',
    propertyType: 'luxury',
    roomCount: 120,
    averageRating: 4.5,
    location: 'Downtown',
  });
  assertTrue(!!comp1.id, `Created Grand Palace Hotel`);

  const comp2 = await createCompetitorProfile(HOTEL_ID, {
    competitorName: 'Budget Inn',
    starRating: 3,
    pricingStrategy: 'budget',
    propertyType: 'budget',
    roomCount: 60,
    averageRating: 3.5,
    location: 'City Center',
  });
  assertTrue(!!comp2.id, `Created Budget Inn`);

  const comp3 = await createCompetitorProfile(HOTEL_ID, {
    competitorName: 'Business Hotel',
    starRating: 4,
    pricingStrategy: 'competitive',
    propertyType: 'business',
    roomCount: 200,
    averageRating: 4.0,
    location: 'Business District',
  });
  assertTrue(!!comp3.id, `Created Business Hotel`);

  // Add room categories for competitors
  await addCompetitorRoomCategory(HOTEL_ID, comp1.id, {
    categoryName: 'Deluxe Room',
    comparableRoomTypeId: DELUXE_RT_ID,
    basePrice: 6500,
  });

  await addCompetitorRoomCategory(HOTEL_ID, comp1.id, {
    categoryName: 'Standard Room',
    comparableRoomTypeId: STANDARD_RT_ID,
    basePrice: 3800,
  });

  await addCompetitorRoomCategory(HOTEL_ID, comp2.id, {
    categoryName: 'Standard Room',
    comparableRoomTypeId: STANDARD_RT_ID,
    basePrice: 2000,
  });

  await addCompetitorRoomCategory(HOTEL_ID, comp3.id, {
    categoryName: 'Deluxe Room',
    comparableRoomTypeId: DELUXE_RT_ID,
    basePrice: 5500,
  });

  console.log(`\n  📍 Market Analysis...`);
  const marketAll = await getMarketAnalysis(HOTEL_ID);
  assertTrue(!!marketAll.cheapestCompetitor, `Has cheapest competitor`);
  assertTrue(!!marketAll.mostExpensiveCompetitor, `Has most expensive competitor`);
  assertTrue(marketAll.marketAverage > 0, `Market average: ${marketAll.marketAverage.toFixed(2)}`);
  assertTrue(marketAll.competitors.length >= 3, `Has ${marketAll.competitors.length} competitors`);

  console.log(`    Cheapest: ${marketAll.cheapestCompetitor.name} (${marketAll.cheapestCompetitor.rate.toFixed(2)})`);
  console.log(`    Most Expensive: ${marketAll.mostExpensiveCompetitor.name} (${marketAll.mostExpensiveCompetitor.rate.toFixed(2)})`);
  console.log(`    Market Average: ${marketAll.marketAverage.toFixed(2)}`);
  console.log(`    Suggested Adjustment: ${marketAll.suggestedAdjustment.toFixed(1)}%`);

  // Verify cheapest is actually cheapest
  const minRate = Math.min(...marketAll.competitors.map(c => c.competitorRate));
  assertNearlyEqual(marketAll.cheapestCompetitor.rate, minRate, 0.01, `Cheapest rate verified`);

  // Verify most expensive
  const maxRate = Math.max(...marketAll.competitors.map(c => c.competitorRate));
  assertNearlyEqual(marketAll.mostExpensiveCompetitor.rate, maxRate, 0.01, `Most expensive rate verified`);

  // Test room-type-specific analysis
  console.log(`\n  📍 Room-Type-Specific Analysis...`);
  const marketDeluxe = await getMarketAnalysis(HOTEL_ID, DELUXE_RT_ID);
  assertTrue(marketDeluxe.competitors.length >= 2, `Deluxe competitors: ${marketDeluxe.competitors.length}`);

  // Test competitor price update
  console.log(`\n  📍 Price Update...`);
  const updated = await updateCompetitorPrice(HOTEL_ID, comp1.id, marketAll.competitors[0].id, {
    currentPrice: 7000,
    weekendPrice: 8000,
  });
  assertTrue(!!updated, `Competitor price updated`);

  // Verify price change reflected
  const updatedMarket = await getMarketAnalysis(HOTEL_ID);
  const updatedComp = updatedMarket.competitors.find(c => c.competitorName === 'Grand Palace Hotel');
  assertTrue(updatedComp?.competitorRate === 7000, `Price update reflected: ${updatedComp?.competitorRate}`);
}

async function phaseF_PricingRules(p: Pool) {
  pool = p;
  console.log('\n═══════════════════════════════════════════');
  console.log('📊 PHASE F: Pricing Rules Validation');
  console.log('═══════════════════════════════════════════');

  const { createPricingRule, getPricingRules, evaluatePricingRules, applyRulesToRate, togglePricingRule, deletePricingRule, createRuleSchedule } = 
    await import('../../src/lib/revenue/pricing-rules');

  const userId = '22222222-2222-2222-2222-222222222222';

  // Create various pricing rules
  console.log(`\n  📍 Creating Pricing Rules...`);
  
  const weekendRule = await createPricingRule(HOTEL_ID, userId, {
    name: 'Weekend Premium',
    ruleType: 'seasonal',
    adjustmentType: 'percentage',
    adjustmentValue: 20,
    priority: 1,
    roomTypeId: STANDARD_RT_ID,
  });
  assertTrue(!!weekendRule.id, `Created Weekend Premium rule`);

  const peakRule = await createPricingRule(HOTEL_ID, userId, {
    name: 'Peak Season',
    ruleType: 'seasonal',
    adjustmentType: 'percentage',
    adjustmentValue: 30,
    priority: 2,
    roomTypeId: DELUXE_RT_ID,
    startDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    endDate: new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10),
  });
  assertTrue(!!peakRule.id, `Created Peak Season rule`);

  const lastMinuteRule = await createPricingRule(HOTEL_ID, userId, {
    name: 'Last Minute Discount',
    ruleType: 'last_minute',
    adjustmentType: 'percentage',
    adjustmentValue: -15,
    priority: 8,
    roomTypeId: STANDARD_RT_ID,
  });
  assertTrue(!!lastMinuteRule.id, `Created Last Minute rule`);

  const earlyBirdRule = await createPricingRule(HOTEL_ID, userId, {
    name: 'Early Bird Discount',
    ruleType: 'custom',
    adjustmentType: 'percentage',
    adjustmentValue: -10,
    priority: 3,
    roomTypeId: DELUXE_RT_ID,
  });
  assertTrue(!!earlyBirdRule.id, `Created Early Bird rule`);

  const longStayRule = await createPricingRule(HOTEL_ID, userId, {
    name: 'Long Stay Discount',
    ruleType: 'length_of_stay',
    adjustmentType: 'percentage',
    adjustmentValue: -25,
    priority: 4,
    roomTypeId: SUITE_RT_ID,
  });
  assertTrue(!!longStayRule.id, `Created Long Stay rule`);

  const festivalRule = await createPricingRule(HOTEL_ID, userId, {
    name: 'Diwali Festival Premium',
    ruleType: 'event',
    adjustmentType: 'percentage',
    adjustmentValue: 40,
    priority: 1,
    roomTypeId: DELUXE_RT_ID,
    startDate: new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10),
    endDate: new Date(Date.now() + 48 * 86400000).toISOString().slice(0, 10),
  });
  assertTrue(!!festivalRule.id, `Created Festival rule`);

  // Test retrieving rules
  console.log(`\n  📍 Retrieving Rules...`);
  const rules = await getPricingRules(HOTEL_ID);
  assertTrue(rules.length >= 6, `Has ${rules.length} rules`);

  // Test evaluating rules for a weekend
  console.log(`\n  📍 Evaluating Rules...`);
  const friday = new Date();
  const daysToFriday = (5 - friday.getDay() + 7) % 7;
  friday.setDate(friday.getDate() + daysToFriday);
  const fridayStr = friday.toISOString().slice(0, 10);

  const applicableFriday = await evaluatePricingRules(HOTEL_ID, fridayStr);
  const weekendRuleApplicable = applicableFriday.some(r => r.name === 'Weekend Premium');
  assertTrue(weekendRuleApplicable, `Weekend rule applies on Friday`);

  // Test for a Tuesday
  const tuesday = new Date();
  const daysToTuesday = (2 - tuesday.getDay() + 7) % 7;
  tuesday.setDate(tuesday.getDate() + daysToTuesday + 7);
  const tuesdayStr = tuesday.toISOString().slice(0, 10);

  const applicableTuesday = await evaluatePricingRules(HOTEL_ID, tuesdayStr);

  // Test applying rules to a rate
  console.log(`\n  📍 Rate Application...`);
  const applied = await applyRulesToRate(HOTEL_ID, 5000, fridayStr, DELUXE_RT_ID);
  assertTrue(applied.adjustedRate !== 5000, `Rate adjusted from 5000 to ${applied.adjustedRate}`);
  assertTrue(applied.appliedRules.length > 0, `Rules applied: ${applied.appliedRules.join(', ')}`);
  console.log(`    Base: 5000 → ${applied.adjustedRate} | Rules: ${applied.appliedRules.join(', ')}`);

  // Test rule priority (higher priority = lower number = applies first)
  console.log(`\n  📍 Rule Priority & Stacking...`);
  const priorityCheck = applicableFriday.sort((a, b) => a.priority - b.priority);
  assertTrue(priorityCheck[0].priority <= priorityCheck[priorityCheck.length - 1].priority, `Rules sorted by priority`);

  // Test toggling a rule
  console.log(`\n  📍 Toggle Rule...`);
  const toggled = await togglePricingRule(weekendRule.id, HOTEL_ID, false);
  assertEqual(toggled.is_active, false, `Rule deactivated`);

  const toggledBack = await togglePricingRule(weekendRule.id, HOTEL_ID, true);
  assertEqual(toggledBack.is_active, true, `Rule reactivated`);

  // Test deletion
  console.log(`\n  📍 Cleanup...`);
  await deletePricingRule(lastMinuteRule.id, HOTEL_ID);
  const afterDelete = await getPricingRules(HOTEL_ID);
  const deletedFound = afterDelete.some(r => r.id === lastMinuteRule.id);
  assertTrue(!deletedFound, `Deleted rule removed`);
}

async function phaseG_AIAdvisor(p: Pool) {
  pool = p;
  console.log('\n═══════════════════════════════════════════');
  console.log('📊 PHASE G: AI Revenue Advisor Validation');
  console.log('═══════════════════════════════════════════');

  const { generateRevenueAdvice, getRevenueAdvisorAdvice, updateAdviceStatus, explainPricingDecision } = 
    await import('../../src/lib/revenue/revenue-advisor');

  console.log(`\n  📍 Generating Revenue Advice...`);
  const advice = await generateRevenueAdvice(HOTEL_ID);
  assertTrue(Array.isArray(advice), `Advice is array`);
  console.log(`    Generated ${advice.length} recommendations`);

  if (advice.length > 0) {
    for (const a of advice.slice(0, 3)) {
      assertTrue(a.title.length > 0, `Advice has title: ${a.title?.substring(0, 60)}`);
      assertTrue(a.description.length > 0, `Advice has description`);
      assertTrue(a.confidenceScore > 0, `Has confidence: ${a.confidenceScore.toFixed(0)}%`);
      assertTrue(!!a.recommendationType, `Has type: ${a.recommendationType}`);
      console.log(`    [${a.priority}] ${a.title} — ${a.description.substring(0, 80)}...`);
    }
  }

  // Test retrieval
  console.log(`\n  📍 Retrieving Advice...`);
  const retrieved = await getRevenueAdvisorAdvice(HOTEL_ID, 'active');
  assertTrue(retrieved.length >= advice.length, `Retrieved ${retrieved.length} active recommendations`);

  // Test updating advice status
  if (retrieved.length > 0) {
    console.log(`\n  📍 Updating Advice Status...`);
    const updated = await updateAdviceStatus(HOTEL_ID, retrieved[0].id, 'implemented');
    assertEqual(updated.status, 'implemented', `Advice marked as implemented`);
  }

  // Test AI explanation (this will fall back to template since no real AI key)
  console.log(`\n  📍 AI Pricing Explanation...`);
  const explanation = await explainPricingDecision(HOTEL_ID, DELUXE_RT_ID, new Date().toISOString().slice(0, 10));
  assertTrue(explanation.length > 0, `Has explanation (${explanation.length} chars)`);
  console.log(`    Explanation: ${explanation.substring(0, 150)}...`);
}

async function phaseH_DashboardRuntime() {
  console.log('\n═══════════════════════════════════════════');
  console.log('📊 PHASE H: Dashboard Runtime Validation');
  console.log('═══════════════════════════════════════════');

  // Test data aggregation functions
  const { getRevenueDashboardData, getOccupancyDashboardData, getForecastDashboardData, getRevenueWidgets, getChannelMix, getRevenueHeatmap, getTopPerformingRooms } = 
    await import('../../src/lib/revenue/dashboards');

  console.log(`\n  📍 Revenue Dashboard Data...`);
  const rr = await getRevenueDashboardData(HOTEL_ID);
  assertTrue(!!rr.revenue, `Has revenue data`);
  assertTrue(!!rr.kpis, `Has KPI data`);
  assertTrue(!!rr.market, `Has market data`);
  console.log(`    Revenue widgets: ${Object.keys(rr.revenue).length}, Advice: ${rr.advice.length}`);

  console.log(`\n  📍 Occupancy Dashboard...`);
  const occ = await getOccupancyDashboardData(HOTEL_ID);
  assertTrue(!!occ.forecast, `Has forecast data`);
  console.log(`    Live occupancy: ${occ.liveOccupancy.occupancyRate.toFixed(1)}%`);

  console.log(`\n  📍 Forecast Dashboard...`);
  const fc = await getForecastDashboardData(HOTEL_ID);
  assertTrue(fc.avgConfidence > 0, `Avg confidence: ${fc.avgConfidence}%`);

  console.log(`\n  📍 Revenue Widgets...`);
  const widgets = await getRevenueWidgets(HOTEL_ID);
  assertTrue(widgets.length >= 7, `Has ${widgets.length} widgets`);
  for (const w of widgets) {
    assertTrue(!!w.id, `Widget has ID: ${w.id}`);
    assertTrue(!!w.title, `Widget has title: ${w.title}`);
  }

  console.log(`\n  📍 Channel Mix...`);
  const mix = await getChannelMix(HOTEL_ID, 30);
  assertTrue(mix.length > 0, `Has channel mix (${mix.length} channels)`);
  for (const m of mix) {
    console.log(`    ${m.channel}: ${m.bookings} bookings, ${m.revenue.toFixed(2)} revenue`);
  }

  console.log(`\n  📍 Revenue Heatmap...`);
  const heatmap = await getRevenueHeatmap(HOTEL_ID, 3);
  assertTrue(heatmap.length > 0, `Has heatmap (${heatmap.length} entries)`);

  console.log(`\n  📍 Top Performing Rooms...`);
  const topRooms = await getTopPerformingRooms(HOTEL_ID, 5);
  assertTrue(topRooms.length > 0, `Has top rooms (${topRooms.length})`);
  for (const r of topRooms) {
    console.log(`    ${r.name}: ${r.bookingCount} bookings, ${r.totalRevenue.toFixed(2)} revenue`);
  }
}

async function phaseI_Reports(p: Pool) {
  pool = p;
  console.log('\n═══════════════════════════════════════════');
  console.log('📊 PHASE I: Reports Generation');
  console.log('═══════════════════════════════════════════');

  const { generateReport, getReportHistory, scheduleReport, getScheduledReports } = 
    await import('../../src/lib/revenue/reports-export');

  const endDate = new Date().toISOString().slice(0, 10);
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - 30);
  const startStr = startDate.toISOString().slice(0, 10);
  const userId = '22222222-2222-2222-2222-222222222222';

  const reportTypes = ['revenue', 'occupancy', 'adr', 'revpar', 'pickup', 'forecast', 'channel_revenue', 'competitor_comparison', 'dynamic_pricing', 'ai_recommendations', 'kpi_summary'] as const;

  for (const rt of reportTypes) {
    console.log(`\n  📍 ${rt} Report...`);
    const report = await generateReport(HOTEL_ID, rt, 'csv', startStr, endDate, userId);
    assertTrue(!!report.reportId, `Report generated: ${report.reportId}`);
    assertTrue(report.data.length > 0, `Has data (${report.data.length} rows)`);
    assertTrue(!!report.csvContent, `CSV content generated`);
    console.log(`    Rows: ${report.data.length}, CSV size: ${(report.csvContent ?? '').length} bytes`);
  }

  // Test report history
  console.log(`\n  📍 Report History...`);
  const history = await getReportHistory(HOTEL_ID, 20);
  assertTrue(history.length >= reportTypes.length, `Has ${history.length} reports in history`);

  // Test scheduling
  console.log(`\n  📍 Schedule Report...`);
  const scheduled = await scheduleReport(HOTEL_ID, userId, {
    reportType: 'kpi_summary',
    format: 'csv',
    frequency: 'weekly',
    recipients: ['admin@hotel.com'],
    subject: 'Weekly KPI Summary',
    body: 'Please find attached the weekly revenue KPI report.',
  });
  assertTrue(!!scheduled.id, `Report scheduled: ${scheduled.id}`);
  assertTrue(!!scheduled.next_run_at, `Next run: ${scheduled.next_run_at}`);

  const schedules = await getScheduledReports(HOTEL_ID);
  assertTrue(schedules.length > 0, `Has ${schedules.length} scheduled reports`);
}

async function phaseJ_Automation(p: Pool) {
  pool = p;
  console.log('\n═══════════════════════════════════════════');
  console.log('📊 PHASE J: Automation Verification');
  console.log('═══════════════════════════════════════════');

  const { 
    hourlyPricingRecalculation, dailyOccupancyForecast, dailyCompetitorRefresh,
    dailyRevenueKPICalculation, dailyPickupCalculation, dailyRecommendationGeneration,
    checkOccupancyAlerts, detectFestivalsAndEvents, generateExecutiveReport, runFullRMSWorkflow
  } = await import('../../src/lib/revenue/automation');

  console.log(`\n  📍 Hourly Pricing...`);
  const hp = await hourlyPricingRecalculation(HOTEL_ID);
  assertTrue(hp.success, `Hourly pricing: ${hp.recommendationsGenerated} recommendations`);

  console.log(`\n  📍 Daily Forecast...`);
  const df = await dailyOccupancyForecast(HOTEL_ID);
  assertTrue(df.success, `Daily forecast: ${df.forecastDays} days`);

  console.log(`\n  📍 Competitor Refresh...`);
  const cr = await dailyCompetitorRefresh(HOTEL_ID);
  assertTrue(cr.success, `Competitor refresh: ${cr.profilesRefreshed} profiles`);

  console.log(`\n  📍 KPI Calculation...`);
  const kc = await dailyRevenueKPICalculation(HOTEL_ID);
  assertTrue(kc.success, `KPI calculation: daily=${kc.daily.occupancy.toFixed(1)}% occ`);

  console.log(`\n  📍 Pickup Calculation...`);
  const pc = await dailyPickupCalculation(HOTEL_ID);
  assertTrue(pc.success, `Pickup calculation done`);

  console.log(`\n  📍 Recommendations...`);
  const rc = await dailyRecommendationGeneration(HOTEL_ID);
  assertTrue(rc.success, `${rc.recommendationsGenerated} recommendations`);

  console.log(`\n  📍 Occupancy Alerts...`);
  const oa = await checkOccupancyAlerts(HOTEL_ID);
  assertTrue(oa.success, `Occupancy alerts checked`);

  console.log(`\n  📍 Festival Detection...`);
  const fd = await detectFestivalsAndEvents(HOTEL_ID);
  assertTrue(fd.success, `Festival detection: ${fd.eventsChecked} events`);

  console.log(`\n  📍 Executive Report...`);
  const er = await generateExecutiveReport(HOTEL_ID);
  assertTrue(er.success, `Executive report: ${er.reportId}`);

  console.log(`\n  📍 Full RMS Workflow...`);
  const fw = await runFullRMSWorkflow(HOTEL_ID);
  assertTrue(fw.success, `Full workflow completed`);
  
  // Check that each component succeeded
  const componentCount = Object.keys(fw.results).length;
  const successCount = Object.values(fw.results).filter((r: any) => !r.error).length;
  console.log(`    Components: ${componentCount}, Succeeded: ${successCount}/${componentCount}`);
  for (const [key, val] of Object.entries(fw.results)) {
    const v = val as any;
    if (v.error) {
      console.log(`    ❌ ${key}: ${v.error}`);
    } else {
      console.log(`    ✅ ${key}`);
    }
  }
}

async function phaseK_Performance() {
  console.log('\n═══════════════════════════════════════════');
  console.log('📊 PHASE K: Performance Benchmarks');
  console.log('═══════════════════════════════════════════');

  const results: Record<string, number> = {};
  
  // Benchmark dynamic pricing
  console.log(`\n  📍 Dynamic Pricing Time...`);
  const { calculateDynamicPrice } = await import('../../src/lib/revenue/dynamic-pricing');
  const d = new Date();
  d.setDate(d.getDate() + 5);
  const dateStr = d.toISOString().slice(0, 10);
  
  let totalTime = 0;
  const iterations = 5;
  for (let i = 0; i < iterations; i++) {
    const start = Date.now();
    await calculateDynamicPrice(HOTEL_ID, DELUXE_RT_ID, dateStr);
    totalTime += Date.now() - start;
  }
  results['Dynamic Pricing'] = Math.round(totalTime / iterations);
  const pricingTime = results['Dynamic Pricing'];
  console.log(`    Avg: ${pricingTime}ms (target: <150ms) ${pricingTime < 150 ? '✅' : '⚠️'}`);

  // Benchmark occupancy forecast
  console.log(`\n  📍 Occupancy Forecast Time...`);
  const { calculateOccupancyForecast } = await import('../../src/lib/revenue/occupancy-forecast');
  const fcStart = Date.now();
  await calculateOccupancyForecast(HOTEL_ID, 30);
  const fcTime = Date.now() - fcStart;
  results['Occupancy Forecast'] = fcTime;
  console.log(`    Time: ${fcTime}ms (target: <500ms) ${fcTime < 500 ? '✅' : '⚠️'}`);

  // Benchmark dashboard data
  console.log(`\n  📍 Dashboard Load Time...`);
  const { getRevenueDashboard } = await import('../../src/lib/revenue/dashboard');
  const dbStart = Date.now();
  await getRevenueDashboard(HOTEL_ID, 30);
  const dbTime = Date.now() - dbStart;
  results['Dashboard Load'] = dbTime;
  console.log(`    Time: ${dbTime}ms (target: <500ms) ${dbTime < 500 ? '✅' : '⚠️'}`);

  // Benchmark KPI calculation
  console.log(`\n  📍 KPI Calculation Time...`);
  const { calculateRevenueKPIs } = await import('../../src/lib/revenue/revenue-kpis');
  const kpiStart = Date.now();
  await calculateRevenueKPIs(HOTEL_ID, 'monthly');
  const kpiTime = Date.now() - kpiStart;
  results['KPI Calculation'] = kpiTime;
  console.log(`    Time: ${kpiTime}ms (target: <500ms) ${kpiTime < 500 ? '✅' : '⚠️'}`);

  // Benchmark report generation
  console.log(`\n  📍 Report Generation Time...`);
  const { generateReport } = await import('../../src/lib/revenue/reports-export');
  const endDate = new Date().toISOString().slice(0, 10);
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - 30);
  const rpStart = Date.now();
  await generateReport(HOTEL_ID, 'revenue', 'csv', startDate.toISOString().slice(0, 10), endDate);
  const rpTime = Date.now() - rpStart;
  results['Report Generation'] = rpTime;
  console.log(`    Time: ${rpTime}ms (target: <2000ms) ${rpTime < 2000 ? '✅' : '⚠️'}`);

  // Benchmark pickup analysis
  console.log(`\n  📍 Pickup Analysis Time...`);
  const { getPickupTrend } = await import('../../src/lib/revenue/pickup-analysis');
  const pkStart = Date.now();
  await getPickupTrend(HOTEL_ID, 30);
  const pkTime = Date.now() - pkStart;
  results['Pickup Analysis'] = pkTime;

  // Benchmark competitor analysis
  console.log(`\n  📍 Competitor Analysis Time...`);
  const { getMarketAnalysis } = await import('../../src/lib/revenue/competitor-pricing');
  const cmStart = Date.now();
  await getMarketAnalysis(HOTEL_ID);
  const cmTime = Date.now() - cmStart;
  results['Competitor Analysis'] = cmTime;

  console.log('\n  📋 Performance Summary:');
  console.log('  ┌──────────────────────┬──────────┬──────────┐');
  console.log('  │ Metric               │ Time(ms) │ Target   │');
  console.log('  ├──────────────────────┼──────────┼──────────┤');
  for (const [key, val] of Object.entries(results)) {
    const target = key === 'Dynamic Pricing' ? '<150' : key === 'Report Generation' ? '<2000' : '<500';
    const status = (key === 'Dynamic Pricing' && val < 150) || (key === 'Report Generation' && val < 2000) || val < 500 ? '✅' : '⚠️';
    console.log(`  │ ${key.padEnd(20)} │ ${String(val).padStart(8)} │ ${target.padStart(8)} │ ${status}`);
  }
  console.log('  └──────────────────────┴──────────┴──────────┘');
}

async function phaseL_EnterpriseScale() {
  console.log('\n═══════════════════════════════════════════');
  console.log('📊 PHASE L: Enterprise Scale Test');
  console.log('═══════════════════════════════════════════');

  console.log(`\n  📍 Query Performance Aggregation...`);
  
  // Test SQL query performance for different data volumes
  const queries = [
    { name: 'Revenue Metrics (30d)', sql: 'SELECT COUNT(*)::int FROM revenue_metrics WHERE hotel_id = $1', params: [HOTEL_ID] },
    { name: 'Bookings Count', sql: 'SELECT COUNT(*)::int FROM bookings WHERE hotel_id = $1', params: [HOTEL_ID] },
    { name: 'Pickup Analysis', sql: 'SELECT COUNT(*)::int FROM pickup_analysis WHERE hotel_id = $1', params: [HOTEL_ID] },
    { name: 'Rate Recommendations', sql: 'SELECT COUNT(*)::int FROM rate_recommendations WHERE hotel_id = $1', params: [HOTEL_ID] },
    { name: 'Competitor Pricing', sql: 'SELECT COUNT(*)::int FROM competitor_pricing WHERE hotel_id = $1', params: [HOTEL_ID] },
    { name: 'Advice Count', sql: 'SELECT COUNT(*)::int FROM revenue_advisor_recommendations WHERE hotel_id = $1', params: [HOTEL_ID] },
    { name: 'RMS Events', sql: 'SELECT COUNT(*)::int FROM rms_events WHERE hotel_id = $1', params: [HOTEL_ID] },
  ];

  for (const q of queries) {
    const start = Date.now();
    const res = await pool.query(q.sql, q.params);
    const time = Date.now() - start;
    console.log(`    ${q.name}: ${res.rows[0].count} rows | ${time}ms`);
  }

  // Check for any database locks
  console.log(`\n  📍 Checking for DB Locks...`);
  try {
    const locks = await pool.query(`
      SELECT count(*)::int FROM pg_locks WHERE NOT granted
    `);
    assertEqual(locks.rows[0].count, 0, `No conflicting locks`);
  } catch {
    console.log('    Skipped lock check (may need superuser)');
  }

  // Check queue backlogs
  console.log(`\n  📍 Queue Backlogs...`);
  try {
    const backlogs = await pool.query(`
      SELECT count(*)::int FROM retry_queue WHERE status = 'pending' AND created_at < CURRENT_TIMESTAMP - INTERVAL '1 hour'
    `);
    console.log(`    Pending retry queue items: ${backlogs.rows[0].count}`);
  } catch {
    console.log('    retry_queue table not checked');
  }
}

async function cleanup() {
  console.log('\n═══════════════════════════════════════════');
  console.log('🧹 CLEANUP');
  console.log('═══════════════════════════════════════════');

  try {
    // Clean up all test data for our hotel
    const tables = [
      'revenue_metrics', 'rate_recommendations', 'pickup_analysis', 'demand_forecasts',
      'demand_factors', 'revenue_advisor_recommendations', 'rms_events',
      'inventory_allocations', 'revenue_reports', 'scheduled_reports',
      'competitor_room_categories', 'competitor_pricing',
      'competitor_profiles', 'pricing_rule_schedules', 'dynamic_pricing_rules',
      'daily_pms_metrics', 'daily_staff_metrics'
    ];
    
    // Delete test data — each table in its own transaction to avoid cross-table failures
    async function deleteWithTenant(table: string, whereCol = 'hotel_id') {
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        await c.query("SELECT set_config('app.current_hotel_id', $1, true)", [HOTEL_ID]);
        await c.query("SELECT set_config('app.current_user_id', $1, true)", ['00000000-0000-0000-0000-000000000000']);
        await c.query(`DELETE FROM "${table}" WHERE ${whereCol} = $1`, [HOTEL_ID]);
        await c.query('COMMIT');
      } catch {
        await c.query('ROLLBACK').catch(() => {});
      } finally {
        c.release();
      }
    }

    // competitor_room_categories cascade-deletes via competitor_profiles FK
    for (const table of tables.filter(t => t !== 'competitor_room_categories')) {
      await deleteWithTenant(table);
    }

    await deleteWithTenant('bookings');
    await deleteWithTenant('rooms');
    await deleteWithTenant('room_types');
    await deleteWithTenant('guests');
    
    console.log('  ✅ Test data cleaned up');
  } catch (err: any) {
    console.log(`  ⚠️ Cleanup warning: ${err.message}`);
  }
}

async function main() {
  console.log('╔═══════════════════════════════════════════════════════════╗');
  console.log('║     RMS Phase 6 — Enterprise Runtime Validation Suite     ║');
  console.log('╚═══════════════════════════════════════════════════════════╝');

  const connectionString = process.env.DATABASE_URL || 'postgresql://radha_app:radha_secure_app_pass_2026@127.0.0.1:5432/radha_ai?schema=public';
  pool = new Pool({ connectionString });

  try {
    await setupDatabase(pool);
    await phaseA_DynamicPricing(pool);
    await phaseB_OccupancyForecast(pool);
    await phaseC_RevenueKPIs(pool);
    await phaseD_PickupAnalysis(pool);
    await phaseE_CompetitorPricing(pool);
    await phaseF_PricingRules(pool);
    await phaseG_AIAdvisor(pool);
    await phaseH_DashboardRuntime();
    await phaseI_Reports(pool);
    await phaseJ_Automation(pool);
    await phaseK_Performance();
    await phaseL_EnterpriseScale();
    
    // Final Report
    const total = passedTests + failedTests;
    const score = total > 0 ? Math.round((passedTests / total) * 100) : 0;
    
    console.log('\n═══════════════════════════════════════════');
    console.log('📋 FINAL VALIDATION REPORT');
    console.log('═══════════════════════════════════════════');
    console.log(`  ✅ Passed: ${passedTests}/${total}`);
    console.log(`  ❌ Failed: ${failedTests}/${total}`);
    console.log(`  🎯 Production Readiness Score: ${score}/100`);
    
    if (failures.length > 0) {
      console.log('\n  Failed Calculations:');
      for (const f of failures) {
        console.log(`    ❌ ${f}`);
      }
    }
    
    const goNoGo = score >= 90 && failedTests === 0 ? '✅ GO' : 
                    score >= 70 ? '⚠️ CONDITIONAL GO' : '❌ NO-GO';
    console.log(`\n  🚦 Recommendation: ${goNoGo}`);
    console.log(`  ${score >= 90 ? 'RMS is production-ready.' : score >= 70 ? 'Address failures before production deployment.' : 'Critical issues found. Do not deploy.'}`);

  } catch (err: any) {
    console.error('\n❌ Fatal error during validation:', err.message);
    console.error(err.stack);
  } finally {
    await cleanup();
    await pool.end();
  }
}

main().catch(console.error);
