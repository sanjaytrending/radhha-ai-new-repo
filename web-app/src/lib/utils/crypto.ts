import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12; // 12 bytes for GCM
const SALT_LENGTH = 16;
const TAG_LENGTH = 16;

// Retrieves the encryption key from process.env, throwing an error if missing or invalid
function getEncryptionKey(): Buffer {
  const hexKey = process.env.ENCRYPTION_KEY;
  if (!hexKey) {
    throw new Error('Critical Security Failure: ENCRYPTION_KEY environment variable is missing.');
  }

  try {
    const key = Buffer.from(hexKey, 'hex');
    if (key.length !== 32) {
      throw new Error('Key length must be 32 bytes.');
    }
    return key;
  } catch (err) {
    throw new Error('Critical Security Failure: ENCRYPTION_KEY is not a valid 32-byte hex string.');
  }
}

/**
 * Encrypts cleartext using AES-256-GCM.
 * Output format: salt:iv:authTag:encryptedText (all encoded in hex)
 */
export function encryptCredential(text: string): string {
  if (!text) return '';
  
  const salt = crypto.randomBytes(SALT_LENGTH);
  const iv = crypto.randomBytes(IV_LENGTH);
  const masterKey = getEncryptionKey();

  // Derive key using PBKDF2 for added safety
  const derivedKey = crypto.pbkdf2Sync(masterKey, salt, 100000, 32, 'sha256');

  const cipher = crypto.createCipheriv(ALGORITHM, derivedKey, iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');

  const authTag = cipher.getAuthTag().toString('hex');

  // Concatenate parameters
  return `${salt.toString('hex')}:${iv.toString('hex')}:${authTag}:${encrypted}`;
}

/**
 * Decrypts cyphertext formatted as salt:iv:authTag:encryptedText.
 */
export function decryptCredential(encryptedText: string): string {
  if (!encryptedText) return '';

  // Return original text if not formatted as encrypted cyphertext (to handle legacy/unencrypted configurations gracefully)
  const parts = encryptedText.split(':');
  if (parts.length !== 4) {
    return encryptedText;
  }

  try {
    const salt = Buffer.from(parts[0], 'hex');
    const iv = Buffer.from(parts[1], 'hex');
    const authTag = Buffer.from(parts[2], 'hex');
    const encrypted = parts[3];

    const masterKey = getEncryptionKey();
    const derivedKey = crypto.pbkdf2Sync(masterKey, salt, 100000, 32, 'sha256');

    const decipher = crypto.createDecipheriv(ALGORITHM, derivedKey, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  } catch (err) {
    console.error('[Decryption Failed]: Invalid key or corrupted payload. Returning original payload.', err);
    return encryptedText;
  }
}
