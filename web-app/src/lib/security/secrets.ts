import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const SALT_LENGTH = 16;
const KEY_LENGTH = 32;

// Retrieve keys for different versions from the environment
function getKeysMap(): Record<string, Buffer> {
  const keys: Record<string, Buffer> = {};
  
  const v1Hex = process.env.ENCRYPTION_KEY;
  if (!v1Hex) {
    throw new Error('Critical Security Failure: ENCRYPTION_KEY environment variable is missing.');
  }
  keys['v1'] = Buffer.from(v1Hex, 'hex');

  // Support future keys for key rotation
  if (process.env.ENCRYPTION_KEY_V2) {
    keys['v2'] = Buffer.from(process.env.ENCRYPTION_KEY_V2, 'hex');
  }
  if (process.env.ENCRYPTION_KEY_V3) {
    keys['v3'] = Buffer.from(process.env.ENCRYPTION_KEY_V3, 'hex');
  }

  return keys;
}

// Get the active key version for writing new encrypted data
function getActiveKeyVersion(): string {
  const keys = getKeysMap();
  if (keys['v3']) return 'v3';
  if (keys['v2']) return 'v2';
  return 'v1';
}

/**
 * Encrypts data using AES-256-GCM with the active version key.
 * Format: version:salt:iv:authTag:encryptedText
 */
export function encryptSecret(text: string, version?: string): string {
  if (!text) return '';

  const activeVersion = version || getActiveKeyVersion();
  const keys = getKeysMap();
  const key = keys[activeVersion];
  if (!key || key.length !== KEY_LENGTH) {
    throw new Error(`Invalid or missing encryption key for version: ${activeVersion}`);
  }

  const salt = crypto.randomBytes(SALT_LENGTH);
  const iv = crypto.randomBytes(IV_LENGTH);

  // Derive key using PBKDF2 with cost params
  const derivedKey = crypto.pbkdf2Sync(key, salt, 100000, KEY_LENGTH, 'sha256');

  const cipher = crypto.createCipheriv(ALGORITHM, derivedKey, iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');

  const authTag = cipher.getAuthTag().toString('hex');

  return `${activeVersion}:${salt.toString('hex')}:${iv.toString('hex')}:${authTag}:${encrypted}`;
}

/**
 * Decrypts cyphertext formatted as version:salt:iv:authTag:encryptedText.
 * Supports legacy formats without a version prefix.
 */
export function decryptSecret(encryptedText: string): { decrypted: string; rotated: boolean } {
  if (!encryptedText) return { decrypted: '', rotated: false };

  const parts = encryptedText.split(':');
  
  // Handle legacy unversioned credentials (format: salt:iv:authTag:encryptedText)
  if (parts.length === 4) {
    try {
      const salt = Buffer.from(parts[0], 'hex');
      const iv = Buffer.from(parts[1], 'hex');
      const authTag = Buffer.from(parts[2], 'hex');
      const encrypted = parts[3];

      // Legacy fallback defaults to v1 key
      const keys = getKeysMap();
      const legacyKey = keys['v1'];
      const derivedKey = crypto.pbkdf2Sync(legacyKey, salt, 100000, KEY_LENGTH, 'sha256');

      const decipher = crypto.createDecipheriv(ALGORITHM, derivedKey, iv);
      decipher.setAuthTag(authTag);

      let decrypted = decipher.update(encrypted, 'hex', 'utf8');
      decrypted += decipher.final('utf8');

      // Mark as rotated so caller knows to update/rotate this legacy record in the database
      return { decrypted, rotated: true };
    } catch (err) {
      console.error('[Decryption Failed] Legacy format check failure:', err);
      return { decrypted: encryptedText, rotated: false };
    }
  }

  // Handle versioned credentials (format: version:salt:iv:authTag:encryptedText)
  if (parts.length === 5) {
    const version = parts[0];
    const salt = Buffer.from(parts[1], 'hex');
    const iv = Buffer.from(parts[2], 'hex');
    const authTag = Buffer.from(parts[3], 'hex');
    const encrypted = parts[4];

    try {
      const keys = getKeysMap();
      const key = keys[version];
      if (!key) {
        throw new Error(`Encryption key version "${version}" not configured.`);
      }

      const derivedKey = crypto.pbkdf2Sync(key, salt, 100000, KEY_LENGTH, 'sha256');

      const decipher = crypto.createDecipheriv(ALGORITHM, derivedKey, iv);
      decipher.setAuthTag(authTag);

      let decrypted = decipher.update(encrypted, 'hex', 'utf8');
      decrypted += decipher.final('utf8');

      const activeVersion = getActiveKeyVersion();
      const needsRotation = version !== activeVersion;

      return { decrypted, rotated: needsRotation };
    } catch (err) {
      console.error(`[Decryption Failed] Failed decrypting version ${version}:`, err);
      return { decrypted: encryptedText, rotated: false };
    }
  }

  // Fallback raw string if unencrypted
  return { decrypted: encryptedText, rotated: false };
}

// Startup Environment Validation
function validateSecrets() {
  const isDev = process.env.NODE_ENV !== 'production';

  const requiredSecrets = [
    { key: 'DATABASE_URL', required: true },
    { key: 'NEXTAUTH_SECRET', required: true, checkDefaults: ['your-nextauth-jwt-secret-string-here', 'generate_a_long_random_jwt_secret_string'] },
    { key: 'JWT_SECRET', required: true, checkDefaults: ['your-nextauth-jwt-secret-string-here', 'generate_a_long_random_jwt_secret_string', 'generate_a_secure_shared_secret_hash_between_servers'] },
    { key: 'INTERNAL_API_SECRET', required: true, checkDefaults: ['fallback_relay_secret_change_me', 'generate_a_secure_shared_secret_hash_between_servers'] },
    { key: 'RELAY_SECRET', required: !isDev, checkDefaults: ['fallback_relay_secret_change_me', 'generate_a_secure_shared_secret_hash_between_servers'] },
    { key: 'ENCRYPTION_KEY', required: !isDev, checkDefaults: ['f0f1f2f3f4f5f6f7f8f9fafbfcfdfeff00112233445566778899aabbccddeeff', 'bc8e72db5a3e9c4c23f81e3d64cde893bfb1f20e49dcb582e1c9a62c5ee15ba3', 'f0f1f2f3f4f5f6f7f8f9fafbfcfdfeff'] }
  ];

  const optionalAppSecrets = [
    { key: 'OPENAI_API_KEY', checkDefaults: ['sk-proj-...', 'your-openai-api-key', 'sk-proj-prod-openai-api-key-configured-properly'] },
    { key: 'GEMINI_API_KEY', checkDefaults: ['AIzaSy...', 'your-gemini-api-key', 'AIzaSyProdGeminiApiKeyConfiguredProperly'] },
    { key: 'WHATSAPP_APP_SECRET', checkDefaults: ['your_whatsapp_app_secret', 'your-whatsapp-app-secret'] },
    { key: 'SUPABASE_SERVICE_ROLE_KEY', checkDefaults: ['your-supabase-service-role-key'] },
    { key: 'RAZORPAY_KEY_SECRET', checkDefaults: ['rzp_secret_12345', 'your-razorpay-key-secret'] }
  ];

  const errors: string[] = [];

  requiredSecrets.forEach(({ key, required, checkDefaults }) => {
    const val = process.env[key];
    if (!val || val.trim() === '') {
      if (required) {
        errors.push(`Missing critical environment variable: ${key}`);
      }
    } else {
      if (checkDefaults && checkDefaults.includes(val)) {
        errors.push(`Security Risk: Environment variable ${key} is using an insecure default/placeholder value.`);
      }
      if (key === 'ENCRYPTION_KEY') {
        if (val.length !== 64 || !/^[0-9a-fA-F]+$/.test(val)) {
          errors.push('Security Risk: ENCRYPTION_KEY must be a 64-character hex string (32 bytes).');
        }
      }
    }
  });

  const isMockAllowed = process.env.AI_ALLOW_MOCK_FALLBACK === 'true';

  // Validate optional app secrets if they are configured
  optionalAppSecrets.forEach(({ key, checkDefaults }) => {
    const val = process.env[key];
    if (val) {
      if (val.trim() === '') {
        errors.push(`Configuration Error: Environment variable ${key} is configured but empty.`);
      } else if (checkDefaults && checkDefaults.some(def => val.startsWith(def) || val === def)) {
        if (!isMockAllowed) {
          errors.push(`Security Risk: Environment variable ${key} is configured using an insecure default/placeholder value.`);
        }
      }
    } else if (!isDev) {
      // In production, Supabase service role and Razorpay key secret are critical
      if (key === 'SUPABASE_SERVICE_ROLE_KEY' || key === 'RAZORPAY_KEY_SECRET') {
        if (!isMockAllowed) {
          errors.push(`Missing production required environment variable: ${key}`);
        }
      }
    }
  });

  // Verify that at least one of OpenAI or Gemini API keys is present if we are in production
  if (!isDev && !isMockAllowed) {
    const hasAIKey = !!(process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY);
    if (!hasAIKey) {
      errors.push('Security Risk: Production deployment requires at least one of OPENAI_API_KEY or GEMINI_API_KEY to be configured.');
    }
  }

  if (errors.length > 0) {
    console.error('\n================================================================');
    console.error('     RADHA AI CRITICAL SECURITY STARTUP VALIDATION FAILURE      ');
    console.error('================================================================');
    errors.forEach((err) => console.error(`[CRITICAL ERROR] ${err}`));
    console.error('================================================================\n');
    if (!isDev) {
      throw new Error(`Radial AI Startup Halted: Critical environment validation failed. [${errors.join(' | ')}]`);
    } else {
      console.warn('[Validation Warn] Continuing in development mode despite validation errors above.');
    }
  }
}

// Execute startup validation immediately upon import
try {
  validateSecrets();
} catch (err) {
  const isBuildTime = 
    process.env.NODE_ENV === 'test' || 
    process.env.SKIP_ENV_VALIDATION === 'true' ||
    process.env.NEXT_PHASE === 'phase-production-build' ||
    process.env.NEXT_PHASE === 'phase-export';

  if (isBuildTime) {
    console.warn('[Validation Warn] Bypassing environment block in test/skipped/build mode.');
  } else {
    throw err;
  }
}

