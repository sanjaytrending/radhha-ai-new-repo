import assert from 'assert';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';

const JWT_SECRET = 'cf8b7156de3a8e97a213e4b785d9472e35b7e9b049d5a92cfb94de2bb982d61e';
const WRONG_JWT_SECRET = 'completely_different_and_wrong_jwt_secret_key';

// Mock connection handshake verification logic matching websocket-server/src/socket-handlers.ts
function verifySocketToken(token: any): { userId?: string; userRole?: string; hotelId?: string; error?: string } {
  if (!token || typeof token !== 'string') {
    return { error: 'Authentication error: Token missing' };
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    if (!decoded.hotel_id) {
      return { error: 'Authentication error: hotel_id missing in token' };
    }
    return {
      userId: decoded.sub,
      userRole: decoded.role,
      hotelId: decoded.hotel_id
    };
  } catch (err: any) {
    return { error: 'Authentication error: Invalid token' };
  }
}

async function runTests() {
  console.log('----------------------------------------------------');
  console.log('    RUNNING JJ NEXUS WEBSOCKET SECURITY TESTS       ');
  console.log('----------------------------------------------------\n');

  let passed = 0;
  let failed = 0;

  const test = (name: string, fn: () => void) => {
    try {
      fn();
      console.log(`\x1b[32m[PASS]\x1b[0m ${name}`);
      passed++;
    } catch (err: any) {
      console.error(`\x1b[31m[FAIL]\x1b[0m ${name}`);
      console.error(`  -> Error: ${err.message}`);
      failed++;
    }
  };

  // Test Case 1: Valid signed JWT token
  test('Valid Socket JWT Handshake Allowed', () => {
    const token = jwt.sign(
      { sub: 'user-123', role: 'Manager', hotel_id: 'hotel-789' },
      JWT_SECRET,
      { expiresIn: '5m' }
    );
    const res = verifySocketToken(token);
    assert.strictEqual(res.userId, 'user-123');
    assert.strictEqual(res.userRole, 'Manager');
    assert.strictEqual(res.hotelId, 'hotel-789');
    assert.strictEqual(res.error, undefined);
  });

  // Test Case 2: Expired JWT token
  test('Expired Socket JWT Handshake Rejected', () => {
    // Generate token that expired 10 minutes ago
    const token = jwt.sign(
      { sub: 'user-123', role: 'Manager', hotel_id: 'hotel-789', iat: Math.floor(Date.now() / 1000) - 600 },
      JWT_SECRET,
      { expiresIn: '1s' }
    );
    const res = verifySocketToken(token);
    assert.strictEqual(res.error, 'Authentication error: Invalid token');
  });

  // Test Case 3: Invalid signature
  test('Invalid Signature Socket JWT Handshake Rejected', () => {
    const token = jwt.sign(
      { sub: 'user-123', role: 'Manager', hotel_id: 'hotel-789' },
      WRONG_JWT_SECRET,
      { expiresIn: '5m' }
    );
    const res = verifySocketToken(token);
    assert.strictEqual(res.error, 'Authentication error: Invalid token');
  });

  // Test Case 4: Missing hotel_id
  test('Missing hotel_id in Socket JWT Handshake Rejected', () => {
    const token = jwt.sign(
      { sub: 'user-123', role: 'Manager' },
      JWT_SECRET,
      { expiresIn: '5m' }
    );
    const res = verifySocketToken(token);
    assert.strictEqual(res.error, 'Authentication error: hotel_id missing in token');
  });

  // Test Case 5: Session Revocation Socket Disconnect
  test('Revoked Session Reconnect Fails', () => {
    // Mimics the behavior of dynamic fetch failure on client after session revocation.
    // If the session is revoked, the client-side NextAuth session expires, and calls to
    // getSocketClient will fetch /api/auth/socket-token and receive 401.
    // The client gets an empty string/null token and passes it to the socket.
    const res = verifySocketToken('');
    assert.strictEqual(res.error, 'Authentication error: Token missing');
  });

  console.log('\n====================================================');
  console.log(`WEBSOCKET TESTS RUN COMPLETED. Passed: ${passed}, Failed: ${failed}`);
  console.log('====================================================\n');

  if (failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTests();
