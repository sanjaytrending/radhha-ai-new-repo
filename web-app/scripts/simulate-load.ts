import { Client, Pool } from 'pg';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import http from 'http';
import { encode } from 'next-auth/jwt';
import { io as socketClient } from 'socket.io-client';
import crypto from 'crypto';

// Parse .env manually
function loadEnv() {
  const envPath = path.join(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf8');
    content.split('\n').forEach((line) => {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const key = match[1];
        let value = match[2] || '';
        if (value.startsWith('"') && value.endsWith('"')) {
          value = value.substring(1, value.length - 1);
        } else if (value.startsWith("'") && value.endsWith("'")) {
          value = value.substring(1, value.length - 1);
        }
        process.env[key] = value;
      }
    });
  }
}

loadEnv();

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('[Error] DATABASE_URL is not set.');
  process.exit(1);
}

const pool = new Pool({ connectionString });

// Test constants
const TEST_HOTEL_ID = '9f8e7d6c-5b4a-4f2e-8d0c-9b8a7f6e5d4c';
const TEST_USER_ID = '4f3e2d1c-0b9a-4f7e-8d5c-4b3a2f1e0d9c';
const TEST_ROOM_TYPE_ID = '8f7e6d5c-4b3a-4f1e-8d9c-8b7a6f5e4d3c';
const TEST_ROOM_ID = '7f6e5d4c-3b2a-4f0e-8d8c-7b6a5f4e3d2c';
const TEST_GUEST_ID = '6f5e4d3c-2b1a-4f9e-8d7c-6b5a4f3e2d1c';
const TEST_CONVERSATION_ID = '5f4e3d2c-1b0a-4f8e-8d6c-5b4a3f2e1d0c';

async function setupTestData() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    // Set RLS scope for test setup
    await client.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [TEST_HOTEL_ID]);

    // Insert test Hotel
    await client.query(`
      INSERT INTO hotels (id, name) 
      VALUES ($1, 'Load Test Hotel') 
      ON CONFLICT (id) DO NOTHING
    `, [TEST_HOTEL_ID]);

    // Insert test User
    await client.query(`
      INSERT INTO users (id, email, password_hash, role, hotel_id) 
      VALUES ($1, 'staff@hotel.com', '$2a$10$vI8A7y3s4p5o6n7m8l9k0eJ5G6H7I8J9K0L1M2N3O4P5Q6R7S8T9U', 'Manager', $2) 
      ON CONFLICT (id) DO NOTHING
    `, [TEST_USER_ID, TEST_HOTEL_ID]);

    // Insert test Session
    const sessionTokenHash = crypto.createHash('sha256').update('some-session-token').digest('hex');
    await client.query(`
      INSERT INTO user_sessions (user_id, hotel_id, session_token_hash, expires_at) 
      VALUES ($1, $2, $3, $4) 
      ON CONFLICT (session_token_hash) DO NOTHING
    `, [TEST_USER_ID, TEST_HOTEL_ID, sessionTokenHash, new Date(Date.now() + 24 * 60 * 60 * 1000)]);

    // Insert test Room Type
    await client.query(`
      INSERT INTO room_types (id, hotel_id, name, capacity, base_price) 
      VALUES ($1, $2, 'Standard Load Test Room', 2, 100.00) 
      ON CONFLICT (id) DO NOTHING
    `, [TEST_ROOM_TYPE_ID, TEST_HOTEL_ID]);

    // Insert multiple rooms to handle parallel bookings
    for (let i = 0; i < 550; i++) {
      const roomId = `7f6e5d4c-3b2a-4f0e-8d8c-7b6a5f4e${i.toString(16).padStart(4, '0')}`;
      await client.query(`
        INSERT INTO rooms (id, hotel_id, room_type_id, room_number, status) 
        VALUES ($1, $2, $3, $4, 'available') 
        ON CONFLICT (id) DO NOTHING
      `, [roomId, TEST_HOTEL_ID, TEST_ROOM_TYPE_ID, `L-${i}`]);
    }

    // Insert test Guest
    await client.query(`
      INSERT INTO guests (id, hotel_id, name, email, phone) 
      VALUES ($1, $2, 'Load Test Guest', 'loadguest@example.com', '+1234567890') 
      ON CONFLICT (id) DO NOTHING
    `, [TEST_GUEST_ID, TEST_HOTEL_ID]);

    // Insert test Conversation
    await client.query(`
      INSERT INTO conversations (id, hotel_id, guest_id, platform, status, responder_mode, last_guest_message_at) 
      VALUES ($1, $2, $3, 'whatsapp', 'active', 'human', CURRENT_TIMESTAMP) 
      ON CONFLICT (id) DO NOTHING
    `, [TEST_CONVERSATION_ID, TEST_HOTEL_ID, TEST_GUEST_ID]);

    await client.query('COMMIT');
    console.log('[Setup] Seeded test database with rooms and guest profiles.');
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('[Setup Error] Failed to populate seed data:', err.message);
    throw err;
  } finally {
    client.release();
  }
}

async function cleanupTestData() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Set RLS scope for test cleanup
    await client.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [TEST_HOTEL_ID]);
    await client.query('DELETE FROM user_sessions WHERE hotel_id = $1', [TEST_HOTEL_ID]);
    await client.query('DELETE FROM users WHERE hotel_id = $1', [TEST_HOTEL_ID]);
    await client.query('DELETE FROM room_blocks WHERE hotel_id = $1', [TEST_HOTEL_ID]);
    await client.query('DELETE FROM bookings WHERE hotel_id = $1', [TEST_HOTEL_ID]);
    await client.query('DELETE FROM conversations WHERE hotel_id = $1', [TEST_HOTEL_ID]);
    await client.query('DELETE FROM guests WHERE hotel_id = $1', [TEST_HOTEL_ID]);
    await client.query('DELETE FROM rooms WHERE hotel_id = $1', [TEST_HOTEL_ID]);
    await client.query('DELETE FROM room_types WHERE hotel_id = $1', [TEST_HOTEL_ID]);
    await client.query('DELETE FROM hotels WHERE id = $1', [TEST_HOTEL_ID]);
    await client.query('COMMIT');
    console.log('[Cleanup] Cleaned up seeded database load records.');
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('[Cleanup Error] Failed to delete test data:', err.message);
  } finally {
    client.release();
  }
}

function pollUrl(url: string, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const interval = setInterval(() => {
      if (Date.now() - start > timeoutMs) {
        clearInterval(interval);
        reject(new Error(`Timeout waiting for server: ${url}`));
        return;
      }
      http.get(url, (res) => {
        clearInterval(interval);
        resolve();
      }).on('error', () => {
        // Keep trying
      });
    }, 500);
  });
}

function calculatePercentiles(latencies: number[]) {
  latencies.sort((a, b) => a - b);
  const len = latencies.length;
  if (len === 0) return { p50: 0, p95: 0, p99: 0 };
  return {
    p50: latencies[Math.floor(len * 0.50)],
    p95: latencies[Math.floor(len * 0.95)],
    p99: latencies[Math.floor(len * 0.99)],
  };
}

// Custom request function with Cookie headers and 5-second timeout
function makeRequest(
  options: http.RequestOptions,
  bodyData?: string
): Promise<{ statusCode?: number; data: string; latency: number }> {
  return new Promise((resolve) => {
    const start = Date.now();
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode,
          data,
          latency: Date.now() - start,
        });
      });
    });

    req.setTimeout(5000, () => {
      req.destroy();
      resolve({
        statusCode: 504,
        data: 'Gateway Timeout (Simulated)',
        latency: Date.now() - start,
      });
    });

    req.on('error', (err) => {
      resolve({
        statusCode: 500,
        data: err.message,
        latency: Date.now() - start,
      });
    });

    if (bodyData) {
      req.write(bodyData);
    }
    req.end();
  });
}

// Concurrency-limited pooling helper
async function runInPool<T>(
  tasks: (() => Promise<T>)[],
  concurrencyLimit: number
): Promise<T[]> {
  const results: T[] = [];
  const executing: Promise<void>[] = [];
  
  for (const task of tasks) {
    const p = Promise.resolve().then(() => task());
    results.push(p as any);
    
    const e = p.then(() => {
      executing.splice(executing.indexOf(e), 1);
    });
    executing.push(e);
    
    if (executing.length >= concurrencyLimit) {
      await Promise.race(executing);
    }
  }
  
  return Promise.all(results);
}

async function collectDbMetrics(): Promise<{
  activeConnections: number;
  locksCount: number;
  rollbacks: number;
  deadlocks: number;
}> {
  const client = await pool.connect();
  try {
    const connRes = await client.query('SELECT count(*) FROM pg_stat_activity');
    const lockRes = await client.query('SELECT count(*) FROM pg_locks WHERE NOT granted');
    const statRes = await client.query("SELECT xact_rollback, deadlocks FROM pg_stat_database WHERE datname = 'radha_ai'");
    
    return {
      activeConnections: parseInt(connRes.rows[0]?.count || '0'),
      locksCount: parseInt(lockRes.rows[0]?.count || '0'),
      rollbacks: parseInt(statRes.rows[0]?.xact_rollback || '0'),
      deadlocks: parseInt(statRes.rows[0]?.deadlocks || '0'),
    };
  } catch (err) {
    console.error('Error fetching database metrics:', err);
    return { activeConnections: 0, locksCount: 0, rollbacks: 0, deadlocks: 0 };
  } finally {
    client.release();
  }
}

async function startLoadTest() {
  console.log('\n================================================================');
  console.log('             RADHA AI PRODUCTION LOAD SIMULATION                ');
  console.log('================================================================\n');

  // Seed DB first
  await setupTestData();

  // Spawning next.js server
  console.log('[Spawn] Booting Next.js server on port 3009...');
  const nextProcess = spawn('npx', ['next', 'dev', '-p', '3009'], {
    shell: true,
    cwd: process.cwd(),
    env: { ...process.env, RELAY_SOCKET_SERVER_URL: 'http://localhost:4009', SKIP_ENV_VALIDATION: 'true' }
  });

  // Spawning WebSockets server
  console.log('[Spawn] Booting WebSockets broker on port 4009...');
  const wsProcess = spawn('npx', ['tsx', 'src/index.ts'], {
    shell: true,
    cwd: path.join(process.cwd(), '../websocket-server'),
    env: { ...process.env, PORT: '4009' } // Pass port 4009 to websocket server
  });

  nextProcess.stdout.on('data', (data) => console.log(`[Next.js stdout] ${data.toString().trim()}`));
  nextProcess.stderr.on('data', (data) => console.error(`[Next.js stderr] ${data.toString().trim()}`));
  wsProcess.stdout.on('data', (data) => console.log(`[WS stdout] ${data.toString().trim()}`));
  wsProcess.stderr.on('data', (data) => console.error(`[WS stderr] ${data.toString().trim()}`));

  try {
    // Wait for boot
    await pollUrl('http://localhost:3009', 60000);
    await pollUrl('http://localhost:4009', 60000);
    console.log('[Spawn] Servers are online and ready for load simulation.');

    // 1. Forge NextAuth dynamic session cookie JWT
    const { generateCsrfToken } = await import('../src/lib/security/csrf');
    const csrfToken = await generateCsrfToken('some-session-token');

    const secret = process.env.NEXTAUTH_SECRET;
    const sessionToken = await encode({
      token: {
        id: TEST_USER_ID,
        email: 'staff@hotel.com',
        role: 'Manager',
        hotel_id: TEST_HOTEL_ID,
        sessionToken: 'some-session-token'
      },
      secret: secret!,
    });

    const cookieHeader = `next-auth.session-token=${sessionToken}`;

    // Metric maps
    const metricsMap: Record<string, { latencies: number[]; errorCount: number }> = {
      'socket-token': { latencies: [], errorCount: 0 },
      'stats': { latencies: [], errorCount: 0 },
      'bookings-get': { latencies: [], errorCount: 0 },
      'bookings-post': { latencies: [], errorCount: 0 },
      'chat-messages': { latencies: [], errorCount: 0 },
    };

    console.log('\n--- EXECUTING API CONCURRENT LOAD STRESS ---');

    // Fetch dynamic Socket Tokens to verify auth latency & get tokens for WebSocket load
    const socketTokens: string[] = [];
    const socketTokenOptions = {
      hostname: 'localhost',
      port: 3009,
      path: '/api/auth/socket-token',
      method: 'GET',
      headers: { Cookie: cookieHeader },
    };

    const tokenReqs = Array.from({ length: 100 }).map(() => async () => {
      const res = await makeRequest(socketTokenOptions);
      metricsMap['socket-token'].latencies.push(res.latency);
      if (res.statusCode !== 200) {
        metricsMap['socket-token'].errorCount++;
      } else {
        try {
          const body = JSON.parse(res.data);
          if (body.token) socketTokens.push(body.token);
        } catch {}
      }
    });
    await runInPool(tokenReqs, 10);
    console.log(`[HTTP API] Generated ${socketTokens.length} secure WebSocket tokens.`);

    // Simulate 50 concurrent dashboard users making parallel stats & bookings reads
    const statsOptions = {
      hostname: 'localhost',
      port: 3009,
      path: '/api/dashboard/stats',
      method: 'GET',
      headers: { Cookie: cookieHeader },
    };
    const bookingsGetOptions = {
      hostname: 'localhost',
      port: 3009,
      path: '/api/bookings',
      method: 'GET',
      headers: { Cookie: cookieHeader },
    };

    const userStatsReqs = Array.from({ length: 50 }).map(() => async () => {
      const res = await makeRequest(statsOptions);
      metricsMap['stats'].latencies.push(res.latency);
      if (res.statusCode !== 200) metricsMap['stats'].errorCount++;
    });

    const userBookingsGetReqs = Array.from({ length: 50 }).map(() => async () => {
      const res = await makeRequest(bookingsGetOptions);
      metricsMap['bookings-get'].latencies.push(res.latency);
      if (res.statusCode !== 200) metricsMap['bookings-get'].errorCount++;
    });

    // Simulate 500 booking requests (parallel room booking attempts)
    // To ensure some success, they target different room UUIDs we created
    const bookingReqs = Array.from({ length: 500 }).map((_, idx) => async () => {
      const roomId = `7f6e5d4c-3b2a-4f0e-8d8c-7b6a5f4e${idx.toString(16).padStart(4, '0')}`;
      const payload = JSON.stringify({
        room_id: roomId,
        check_in: '2026-07-01',
        check_out: '2026-07-05',
        guest_name: `Load Guest ${idx}`,
        guest_email: `guest${idx}@example.com`,
        source: 'website',
      });
      const postOptions = {
        hostname: 'localhost',
        port: 3009,
        path: '/api/bookings',
        method: 'POST',
        headers: {
          Cookie: cookieHeader,
          'x-csrf-token': csrfToken,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
        },
      };
      const res = await makeRequest(postOptions, payload);
      metricsMap['bookings-post'].latencies.push(res.latency);
      if (res.statusCode !== 200 && res.statusCode !== 201) {
        metricsMap['bookings-post'].errorCount++;
      }
    });

    // Simulate 100 concurrent guest chats (POST to chat/messages)
    const chatReqs = Array.from({ length: 100 }).map((_, idx) => async () => {
      const payload = JSON.stringify({
        hotel_id: TEST_HOTEL_ID,
        conversation_id: TEST_CONVERSATION_ID,
        message: `Simulated chat message ${idx} for load testing.`,
        sender_name: `Guest Chat ${idx}`,
      });
      const postOptions = {
        hostname: 'localhost',
        port: 3009,
        path: '/api/chat/messages',
        method: 'POST',
        headers: {
          Cookie: cookieHeader,
          'x-csrf-token': csrfToken,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
        },
      };
      const res = await makeRequest(postOptions, payload);
      metricsMap['chat-messages'].latencies.push(res.latency);
      if (res.statusCode !== 200) {
        metricsMap['chat-messages'].errorCount++;
      }
    });

    // Run HTTP API load tests and fetch db performance metrics simultaneously
    const startDbMetrics = await collectDbMetrics();
    await runInPool([...userStatsReqs, ...userBookingsGetReqs, ...bookingReqs, ...chatReqs], 25);
    const endDbMetrics = await collectDbMetrics();

    // 2. WebSocket Load Testing
    console.log('\n--- EXECUTING WEBSOCKET LOAD STRESS ---');
    const wsMetrics = {
      connectionTimes: [] as number[],
      roomJoinTimes: [] as number[],
      broadcastTimes: [] as number[],
      errors: 0,
      reconnectCount: 0,
    };

    const clients: any[] = [];
    const wsLoad = socketTokens.map(async (token, idx) => {
      const connStart = Date.now();
      const socket = socketClient('http://localhost:4009', {
        auth: { token },
        transports: ['websocket'],
      });
      clients.push(socket);

      return new Promise<void>((resolve) => {
        socket.on('connect', () => {
          wsMetrics.connectionTimes.push(Date.now() - connStart);
          const roomJoinStart = Date.now();
          
          // Mimics room join / staff presence changed response
          socket.on('staff_presence_changed', () => {
            if (Date.now() - roomJoinStart > 0) {
              wsMetrics.roomJoinTimes.push(Date.now() - roomJoinStart);
            }
          });

          // Test Message Broadcast latency
          socket.on('typing_indicator', (payload: any) => {
            if (payload && payload.timestamp) {
              wsMetrics.broadcastTimes.push(Date.now() - payload.timestamp);
            }
          });

          if (idx === 0) {
            // Trigger one test message broadcast
            setTimeout(() => {
              socket.emit('typing_indicator', {
                conversation_id: TEST_CONVERSATION_ID,
                sender_type: 'staff',
                is_typing: true,
                timestamp: Date.now(),
              });
            }, 1000);
          }

          // Test reconnect behavior on one connection
          if (idx === 1) {
            setTimeout(() => {
              socket.io.engine.close(); // Force transport close to trigger reconnect
              socket.once('reconnect', () => {
                wsMetrics.reconnectCount++;
              });
            }, 1500);
          }

          resolve();
        });

        socket.on('connect_error', () => {
          wsMetrics.errors++;
          resolve();
        });
      });
    });

    await Promise.all(wsLoad);
    console.log(`[WS Load] Connected ${clients.length} simultaneous sockets.`);

    // Sleep for 3 seconds to capture broadcasts and disconnect/reconnect tests
    await new Promise((resolve) => setTimeout(resolve, 3000));

    // Disconnect clients
    clients.forEach((c) => c.disconnect());

    // Print Performance latency summary
    console.log('\n================================================================');
    console.log('             LOAD SIMULATION PERFORMANCE REPORT                 ');
    console.log('================================================================');
    
    for (const key of Object.keys(metricsMap)) {
      const stats = metricsMap[key];
      const p = calculatePercentiles(stats.latencies);
      const total = stats.latencies.length;
      const rps = total > 0 ? (total / (stats.latencies.reduce((a, b) => a + b, 0) / 1000 / total)).toFixed(2) : '0';
      console.log(`\nEndpoint [${key.toUpperCase()}]:`);
      console.log(`  - Total Requests: ${total}`);
      console.log(`  - Error Count:    ${stats.errorCount} (${((stats.errorCount / total) * 100 || 0).toFixed(1)}%)`);
      console.log(`  - P50 Latency:    ${p.p50} ms`);
      console.log(`  - P95 Latency:    ${p.p95} ms`);
      console.log(`  - P99 Latency:    ${p.p99} ms`);
      console.log(`  - Est. RPS:       ${rps} req/sec`);
    }

    // Print WebSocket report
    const wsConnPercentiles = calculatePercentiles(wsMetrics.connectionTimes);
    const wsJoinPercentiles = calculatePercentiles(wsMetrics.roomJoinTimes);
    const wsBroadcastPercentiles = calculatePercentiles(wsMetrics.broadcastTimes);
    console.log(`\nWebSocket Metrics:`);
    console.log(`  - Total Connections:   ${clients.length}`);
    console.log(`  - Connection P50/P99:  ${wsConnPercentiles.p50} ms / ${wsConnPercentiles.p99} ms`);
    console.log(`  - Room Join P50/P99:   ${wsJoinPercentiles.p50 || 0} ms / ${wsJoinPercentiles.p99 || 0} ms`);
    console.log(`  - Broadcast P50/P99:   ${wsBroadcastPercentiles.p50 || 0} ms / ${wsBroadcastPercentiles.p99 || 0} ms`);
    console.log(`  - Connection Errors:   ${wsMetrics.errors}`);
    console.log(`  - Successful Reconnects: ${wsMetrics.reconnectCount}`);

    // Print DB Metrics
    console.log(`\nPostgreSQL Metrics (Start -> Peak Load):`);
    console.log(`  - Active Connections:  ${startDbMetrics.activeConnections} -> ${endDbMetrics.activeConnections}`);
    console.log(`  - Blocked Locks:       ${startDbMetrics.locksCount} -> ${endDbMetrics.locksCount}`);
    console.log(`  - DB Deadlocks:        ${endDbMetrics.deadlocks - startDbMetrics.deadlocks}`);
    console.log(`  - DB Tx Rollbacks:     ${endDbMetrics.rollbacks - startDbMetrics.rollbacks}`);

    console.log('\n================================================================');

  } catch (err: any) {
    console.error('[Load simulation failure]:', err);
  } finally {
    // Kill processes
    console.log('\n[Shutdown] Stopping Next.js and WebSockets broker servers...');
    nextProcess.kill('SIGTERM');
    wsProcess.kill('SIGTERM');

    // Wait a brief moment for ports to clear
    await new Promise((resolve) => setTimeout(resolve, 2000));

    // Cleanup data
    await cleanupTestData();
    await pool.end();
    console.log('[Shutdown] Cleanup completed. Load test finished.');
    process.exit(0);
  }
}

startLoadTest();
