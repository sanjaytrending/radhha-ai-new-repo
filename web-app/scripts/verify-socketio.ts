import { io as ioClient, Socket } from 'socket.io-client';
import jwt from 'jsonwebtoken';
import { spawn, ChildProcess } from 'child_process';
import path from 'path';

const JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_key_32_chars_long_1234567';

function generateToken(userId: string, hotelId: string, role: string = 'staff', conversationId?: string): string {
  return jwt.sign(
    {
      sub: userId,
      role,
      hotel_id: hotelId,
      conversation_id: conversationId,
      aud: 'websocket',
    },
    JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '15m' }
  );
}

async function runMultiInstanceSocketIOTest() {
  console.log('====================================================');
  console.log('    JJ NEXUS — MULTI-INSTANCE SOCKET.IO & REDIS    ');
  console.log('====================================================\n');

  const serverDir = path.join(process.cwd(), '../websocket-server');
  const serverJsPath = path.join(serverDir, 'dist/index.js');

  const baseEnv = {
    ...process.env,
    JWT_SECRET,
    REDIS_URL: 'redis://localhost:6379',
    DATABASE_URL: process.env.DATABASE_URL || 'postgresql://postgres:password@localhost:5432/jjnexus_utf8_test',
  };

  console.log('[1/5] Launching WebSocket Server Instance 1 on Port 4000...');
  const srv1: ChildProcess = spawn('node', [serverJsPath], {
    cwd: serverDir,
    env: { ...baseEnv, PORT: '4000' },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  console.log('[1/5] Launching WebSocket Server Instance 2 on Port 4001...');
  const srv2: ChildProcess = spawn('node', [serverJsPath], {
    cwd: serverDir,
    env: { ...baseEnv, PORT: '4001' },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  srv1.stdout?.on('data', (d) => console.log(`[Srv1 stdout]: ${d.toString().trim()}`));
  srv1.stderr?.on('data', (d) => console.error(`[Srv1 stderr]: ${d.toString().trim()}`));
  srv2.stdout?.on('data', (d) => console.log(`[Srv2 stdout]: ${d.toString().trim()}`));
  srv2.stderr?.on('data', (d) => console.error(`[Srv2 stderr]: ${d.toString().trim()}`));

  // Wait 3 seconds for Redis connection & server ready
  await new Promise((r) => setTimeout(r, 3000));

  let client1: Socket | null = null;
  let client2: Socket | null = null;

  try {
    const tokenHotelA_Staff1 = generateToken('staff_101', '11111111-1111-1111-1111-111111111111', 'staff');
    const tokenHotelA_Staff2 = generateToken('staff_102', '11111111-1111-1111-1111-111111111111', 'staff');

    // 2. Authenticated Connect to Instance 1 & Instance 2
    console.log('\n[2/5] Connecting Client 1 to Server 1 (Port 4000)...');
    client1 = ioClient('http://localhost:4000', {
      auth: { token: tokenHotelA_Staff1 },
      transports: ['websocket'],
      forceNew: true
    });

    console.log('[2/5] Connecting Client 2 to Server 2 (Port 4001)...');
    client2 = ioClient('http://localhost:4001', {
      auth: { token: tokenHotelA_Staff2 },
      transports: ['websocket'],
      forceNew: true
    });

    await Promise.all([
      new Promise<void>((resolve, reject) => {
        client1!.on('connect', () => {
          console.log(`[PASS] Client 1 authenticated & connected to Server 1 (ID: ${client1!.id})`);
          resolve();
        });
        client1!.on('connect_error', (err) => reject(new Error(`Client 1 connect failed: ${err.message}`)));
      }),
      new Promise<void>((resolve, reject) => {
        client2!.on('connect', () => {
          console.log(`[PASS] Client 2 authenticated & connected to Server 2 (ID: ${client2!.id})`);
          resolve();
        });
        client2!.on('connect_error', (err) => reject(new Error(`Client 2 connect failed: ${err.message}`)));
      })
    ]);

    // 3. Multi-Instance Cross-Server Pub/Sub Message Delivery Test
    console.log('\n[3/5] Testing Cross-Instance Pub/Sub (Client 1 on Server 1 -> Client 2 on Server 2)...');
    const pubSubPromise = new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Cross-instance message delivery timed out')), 5000);
      client2!.on('typing_indicator', (data) => {
        clearTimeout(timeout);
        console.log(`[PASS] Client 2 received cross-instance event:`, data);
        resolve();
      });
    });

    client1.emit('typing_indicator', {
      conversation_id: 'conv_123',
      sender_type: 'staff',
      is_typing: true
    });

    await pubSubPromise;

    // Seed DB records for test 4 & test 4b
    const hotelIdStr = '11111111-1111-1111-1111-111111111111';
    const hotelBIdStr = '22222222-2222-2222-2222-222222222222';
    const convBIdStr = '22222222-2222-2222-2222-222222222222';
    const guestConvA = '11111111-1111-1111-1111-000000000001';
    const guestConvB = '11111111-1111-1111-1111-000000000002';
    const guestIdStr = '33333333-3333-3333-3333-333333333333';

    const { Client: PgClient } = await import('pg');
    const pg = new PgClient({ connectionString: baseEnv.DATABASE_URL });
    await pg.connect();
    try {
      // Hotel A & Guest A conversation
      await pg.query(`INSERT INTO hotels (id, name) VALUES ($1, 'Test Hotel A') ON CONFLICT (id) DO NOTHING`, [hotelIdStr]);
      await pg.query(`INSERT INTO guests (id, hotel_id, name, phone) VALUES ($1, $2, 'Test Guest A', '+1234567890') ON CONFLICT (id) DO NOTHING`, [guestIdStr, hotelIdStr]);
      await pg.query(`INSERT INTO conversations (id, hotel_id, guest_id, platform, status) VALUES ($1, $2, $3, 'whatsapp', 'new') ON CONFLICT (id) DO NOTHING`, [guestConvA, hotelIdStr, guestIdStr]);

      // Hotel B & Conversation B (proves cross-tenant target exists in DB under Hotel B)
      const guestBIdStr = '44444444-4444-4444-4444-444444444444';
      await pg.query(`INSERT INTO hotels (id, name) VALUES ($1, 'Test Hotel B') ON CONFLICT (id) DO NOTHING`, [hotelBIdStr]);
      await pg.query(`INSERT INTO guests (id, hotel_id, name, phone) VALUES ($1, $2, 'Test Guest B', '+1987654321') ON CONFLICT (id) DO NOTHING`, [guestBIdStr, hotelBIdStr]);
      await pg.query(`INSERT INTO conversations (id, hotel_id, guest_id, platform, status) VALUES ($1, $2, $3, 'whatsapp', 'new') ON CONFLICT (id) DO NOTHING`, [convBIdStr, hotelBIdStr, guestBIdStr]);
    } finally {
      await pg.end();
    }

    // 4. Cross-Tenant & Same-Hotel Guest Room Join Rejection Test
    console.log('\n[4/5] Testing Cross-Tenant & Same-Hotel Guest Room Join Rejection...');
    const rejectionPromise = new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Cross-tenant rejection event timed out')), 5000);
      client1!.on('error', (errData) => {
        clearTimeout(timeout);
        console.log(`[PASS] Received expected rejection event:`, errData);
        if (errData && errData.message && errData.message.includes('Cross-tenant conversation access denied')) {
          resolve();
        } else {
          reject(new Error(`Unexpected error message: ${JSON.stringify(errData)}`));
        }
      });
    });

    // Client 1 (belonging to Hotel A) attempts to join conversation 2222... (belonging to Hotel B in DB)
    client1.emit('join_conversation', { conversation_id: convBIdStr });
    await rejectionPromise;

    // 4b. Same-Hotel Guest A trying to join Guest B's conversation
    console.log('[4b/5] Testing Guest A trying to join Guest B conversation in the SAME hotel...');
    const guestAToken = generateToken('guest_a', hotelIdStr, 'guest', guestConvA);
    const guestSocket = ioClient('http://localhost:4000', {
      auth: { token: guestAToken },
      transports: ['websocket'],
      forceNew: true
    });

    await new Promise<void>((resolve, reject) => {
      guestSocket.on('connect', () => resolve());
      guestSocket.on('connect_error', (err) => reject(err));
    });

    const guestRejectionPromise = new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Guest rejection event timed out')), 5000);
      const onErr = (errData: any) => {
        clearTimeout(timeout);
        console.log(`[PASS] Received expected guest rejection event:`, errData);
        if (errData && errData.message && errData.message.includes('Guest cannot join arbitrary conversation room')) {
          resolve();
        } else {
          reject(new Error(`Unexpected error message: ${JSON.stringify(errData)}`));
        }
      };
      guestSocket.on('error', onErr);
    });

    await new Promise((r) => setTimeout(r, 200));
    guestSocket.emit('join_conversation', { conversation_id: guestConvB });
    await guestRejectionPromise;
    guestSocket.disconnect();

    // 5. Reconnect Test
    console.log('\n[5/5] Testing Client Reconnection...');
    const reconnectPromise = new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Reconnection timed out')), 5000);
      client1!.on('connect', () => {
        clearTimeout(timeout);
        console.log(`[PASS] Client 1 successfully reconnected to Server 1 (ID: ${client1!.id})`);
        resolve();
      });
    });

    client1.disconnect();
    client1.connect();
    await reconnectPromise;

    console.log('\n====================================================');
    console.log('  MULTI-INSTANCE SOCKET.IO & REDIS TESTS PASSED     ');
    console.log('====================================================\n');

  } finally {
    if (client1) client1.disconnect();
    if (client2) client2.disconnect();
    srv1.kill('SIGTERM');
    srv2.kill('SIGTERM');
  }
}

runMultiInstanceSocketIOTest().catch((err) => {
  console.error('[Multi-Instance Socket.IO Test Failure]:', err);
  process.exit(1);
});
