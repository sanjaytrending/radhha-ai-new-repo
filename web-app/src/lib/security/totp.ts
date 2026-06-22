import crypto from 'crypto';

/**
 * Decodes a Base32 string into a Buffer.
 */
function decodeBase32(base32: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = base32.replace(/=+$/, '').toUpperCase().replace(/\s/g, '');
  let bits = 0;
  let value = 0;
  const buffer: number[] = [];

  for (let i = 0; i < clean.length; i++) {
    const val = alphabet.indexOf(clean[i]);
    if (val === -1) {
      throw new Error(`Invalid base32 character "${clean[i]}" at index ${i}`);
    }
    value = (value << 5) | val;
    bits += 5;
    if (bits >= 8) {
      buffer.push((value >> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(buffer);
}

/**
 * Verifies a 6-digit TOTP token against a base32 encoded secret.
 * Enforces a drift window of +/- 30 seconds.
 */
export function verifyTOTP(secretBase32: string, token: string): boolean {
  try {
    if (!token || !secretBase32 || token.length !== 6 || !/^\d+$/.test(token)) {
      return false;
    }

    const key = decodeBase32(secretBase32);
    const counter = Math.floor(Date.now() / 30000);

    // Scan counter intervals: current, past, and next window to accommodate clock drift
    for (let drift = -1; drift <= 1; drift++) {
      const timeBuffer = Buffer.alloc(8);
      // Write 64-bit integer big endian representation of counter + drift
      timeBuffer.writeUInt32BE(0, 0);
      timeBuffer.writeUInt32BE(counter + drift, 4);

      const hmac = crypto.createHmac('sha1', key).update(timeBuffer).digest();
      const offset = hmac[hmac.length - 1] & 0xf;
      
      const code = (
        ((hmac[offset] & 0x7f) << 24) |
        ((hmac[offset + 1] & 0xff) << 16) |
        ((hmac[offset + 2] & 0xff) << 8) |
        (hmac[offset + 3] & 0xff)
      ) % 1000000;

      const formattedCode = String(code).padStart(6, '0');
      if (formattedCode === token) {
        return true;
      }
    }
    return false;
  } catch (err) {
    console.error('[TOTP Verification Failure]:', err);
    return false;
  }
}
