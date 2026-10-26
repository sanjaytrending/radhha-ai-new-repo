import http from 'http';

/**
 * Verification Script for Socket.IO / WebSocket Server Integration
 * Usage: npx tsx scripts/verify-socketio.ts
 */
async function verifySocketIO() {
  console.log('\n=============================================================');
  console.log('         VERIFYING SOCKET.IO WEBSOCKET SERVER PROBE          ');
  console.log('=============================================================\n');

  const socketUrl = process.env.NEXT_PUBLIC_SOCKET_SERVER_URL || 'http://localhost:4000';
  const internalSecret = process.env.INTERNAL_API_SECRET;

  console.log(`[Config Check] Socket Server URL: ${socketUrl}`);
  console.log(`[Config Check] Internal API Secret present: ${Boolean(internalSecret)}`);

  if (!internalSecret || internalSecret.includes('placeholder') || internalSecret.length < 16) {
    console.warn('\x1b[33m[WARNING] INTERNAL_API_SECRET is missing or using weak placeholder.\x1b[0m');
  }

  console.log('\nProbing WebSocket Server Health Endpoint...');
  const healthUrl = `${socketUrl.replace(/\/$/, '')}/health`;

  try {
    const res = await fetch(healthUrl);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`);
    }
    const data = await res.json();
    console.log(`[PASS] WebSocket Server is reachable and healthy.`);
    console.log(`       Payload: ${JSON.stringify(data)}`);
    console.log('\n\x1b[32m[PASS] SOCKET.IO INTEGRATION VERIFIED SUCCESSFULLY.\x1b[0m\n');
  } catch (err: any) {
    console.error(`\x1b[31m[FAIL] Unable to connect to Socket.IO server at ${healthUrl}: ${err.message}\x1b[0m`);
    console.error('Note: Ensure websocket-server is running (e.g. npm start inside websocket-server) before running live verification.\n');
    process.exit(1);
  }
}

verifySocketIO().catch((err) => {
  console.error('[Verification Script Error]:', err);
  process.exit(1);
});
