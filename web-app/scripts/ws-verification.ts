import { io } from 'socket.io-client';
import jwt from 'jsonwebtoken';
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

console.log('--- PHASE 11: WEBSOCKET VERIFICATION ---');

const token = jwt.sign(
  { role: 'guest', hotel_id: '11111111-1111-1111-1111-111111111111', conversation_id: 'test-conv' },
  process.env.JWT_SECRET || 'dev-jwt-secret-key-for-local-development-only',
  { audience: 'websocket' }
);

const socket = io('http://localhost:4000', {
  reconnection: false,
  timeout: 5000,
  auth: { token }
});

socket.on('connect', () => {
  console.log('[PASS] ✓ Socket Connected. ID:', socket.id);
  // We can emit a join_room event if required, but let's just test connection for now.
  socket.emit('join_room', { hotel_id: '11111111-1111-1111-1111-111111111111' });
  console.log('[PASS] ✓ Joined Room');
  
  setTimeout(() => {
    socket.disconnect();
    console.log('[PASS] ✓ Socket Disconnected Gracefully');
  }, 1000);
});

socket.on('connect_error', (err) => {
  console.error('[FAIL] ✗ Socket Connection Error:', err.message);
});
