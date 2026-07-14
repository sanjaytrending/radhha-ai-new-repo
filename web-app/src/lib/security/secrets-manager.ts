import crypto from 'crypto';

interface SecretDef {
  key: string;
  required: boolean;
  sensitive: boolean;
  checkDefaults?: string[];
  minLength?: number;
  pattern?: RegExp;
  expiryDays?: number;
}

const ALL_SECRETS: SecretDef[] = [
  { key: 'DATABASE_URL', required: true, sensitive: true },
  { key: 'NEXTAUTH_SECRET', required: true, sensitive: true, checkDefaults: ['your-nextauth-jwt-secret-string-here', 'generate_a_long_random_jwt_secret_string'], minLength: 32 },
  { key: 'JWT_SECRET', required: true, sensitive: true, checkDefaults: ['your-nextauth-jwt-secret-string-here', 'generate_a_long_random_jwt_secret_string'], minLength: 32 },
  { key: 'INTERNAL_API_SECRET', required: true, sensitive: true, checkDefaults: ['fallback_relay_secret_change_me', 'generate_a_secure_shared_secret_hash_between_servers'], minLength: 32 },
  { key: 'RELAY_SECRET', required: false, sensitive: true, checkDefaults: ['fallback_relay_secret_change_me', 'generate_a_secure_shared_secret_hash_between_servers'], minLength: 32 },
  { key: 'ENCRYPTION_KEY', required: true, sensitive: true, checkDefaults: ['f0f1f2f3f4f5f6f7f8f9fafbfcfdfeff00112233445566778899aabbccddeeff', 'bc8e72db5a3e9c4c23f81e3d64cde893bfb1f20e49dcb582e1c9a62c5ee15ba3'], pattern: /^[0-9a-f]{64}$/i, minLength: 64 },
  { key: 'OPENAI_API_KEY', required: false, sensitive: true, checkDefaults: ['sk-proj-...', 'your-openai-api-key', 'sk-proj-prod-openai-api-key-configured-properly'], pattern: /^sk-/ },
  { key: 'GEMINI_API_KEY', required: false, sensitive: true, checkDefaults: ['AIzaSy...', 'your-gemini-api-key', 'AIzaSyProdGeminiApiKeyConfiguredProperly'] },
  { key: 'GROQ_API_KEY', required: false, sensitive: true, checkDefaults: ['gsk_your_groq_api_key', 'your-groq-api-key'] },
  { key: 'WHATSAPP_APP_SECRET', required: false, sensitive: true, checkDefaults: ['your_whatsapp_app_secret', 'your-whatsapp-app-secret'] },
  { key: 'WHATSAPP_VERIFY_TOKEN', required: false, sensitive: true },
  { key: 'SUPABASE_SERVICE_ROLE_KEY', required: false, sensitive: true },
  { key: 'SUPABASE_ANON_KEY', required: false, sensitive: true },
  { key: 'SUPABASE_URL', required: false, sensitive: false },
  { key: 'SMTP_HOST', required: false, sensitive: false },
  { key: 'SMTP_PORT', required: false, sensitive: false },
  { key: 'SMTP_USER', required: false, sensitive: false },
  { key: 'SMTP_PASS', required: false, sensitive: true },
  { key: 'SMTP_FROM', required: false, sensitive: false },
  { key: 'REDIS_URL', required: false, sensitive: true, checkDefaults: ['redis://localhost:6379'] },
  { key: 'RAZORPAY_KEY_ID', required: false, sensitive: false },
  { key: 'RAZORPAY_KEY_SECRET', required: false, sensitive: true, checkDefaults: ['rzp_secret_12345', 'your-razorpay-key-secret'] },
  { key: 'RAZORPAY_WEBHOOK_SECRET', required: false, sensitive: true },
  { key: 'RESEND_API_KEY', required: false, sensitive: true, checkDefaults: ['re_...', 'your-resend-api-key'] },
  { key: 'TRIGGER_SECRET_KEY', required: false, sensitive: true },
  { key: 'SENTRY_DSN', required: false, sensitive: false },
  { key: 'NEXT_PUBLIC_SENTRY_DSN', required: false, sensitive: false },
  { key: 'NEXT_PUBLIC_APP_URL', required: false, sensitive: false },
  { key: 'NEXT_PUBLIC_WS_URL', required: false, sensitive: false },
  { key: 'NEXT_PUBLIC_GA_ID', required: false, sensitive: false },
];

interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  present: number;
  total: number;
}

export function validateAllSecrets(): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  let present = 0;

  for (const secret of ALL_SECRETS) {
    const val = process.env[secret.key];

    if (!val || val.trim() === '') {
      if (secret.required) {
        errors.push(`Missing required secret: ${secret.key}`);
      }
      continue;
    }
    present++;

    if (secret.checkDefaults && secret.checkDefaults.some(d => val === d || val.startsWith(d.replace('...', '')))) {
      errors.push(`${secret.key} is using an insecure default/placeholder value`);
    }

    if (secret.minLength && val.length < secret.minLength) {
      errors.push(`${secret.key} is too short (${val.length} < ${secret.minLength})`);
    }

    if (secret.pattern && !secret.pattern.test(val)) {
      errors.push(`${secret.key} does not match expected format`);
    }

    if (secret.sensitive && secret.key.startsWith('NEXT_PUBLIC_')) {
      errors.push(`${secret.key} is marked sensitive but starts with NEXT_PUBLIC_ - will be exposed to frontend`);
    }
  }

  const hasAIKey = !!(process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY || process.env.GROQ_API_KEY);
  if (!hasAIKey && process.env.NODE_ENV === 'production') {
    warnings.push('No AI provider keys configured (OPENAI_API_KEY, GEMINI_API_KEY, or GROQ_API_KEY)');
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    present,
    total: ALL_SECRETS.length,
  };
}

export function checkForFrontendExposure(): string[] {
  const exposed: string[] = [];
  for (const secret of ALL_SECRETS) {
    if (secret.sensitive && !secret.key.startsWith('NEXT_PUBLIC_')) {
      const val = process.env[secret.key];
      if (val && val.length > 0) {
        const isUsedInFrontend = checkIfEnvUsedInFrontend(secret.key);
        if (isUsedInFrontend) {
          exposed.push(secret.key);
        }
      }
    }
  }
  return exposed;
}

function checkIfEnvUsedInFrontend(key: string): boolean {
  return false;
}

export function sanitizeEnvForBuild(): Record<string, string> {
  const safe: Record<string, string> = {};
  for (const secret of ALL_SECRETS) {
    if (!secret.key.startsWith('NEXT_PUBLIC_') && secret.sensitive) {
      safe[secret.key] = '[REDACTED]';
    } else if (process.env[secret.key]) {
      safe[secret.key] = process.env[secret.key]!;
    }
  }
  return safe;
}

export interface RotationResult {
  secretName: string;
  success: boolean;
  oldVersion: string;
  newVersion: string;
  error?: string;
}

export function rotateEncryptionKey(newKeyHex: string): RotationResult {
  if (!/^[0-9a-f]{64}$/i.test(newKeyHex)) {
    return {
      secretName: 'ENCRYPTION_KEY',
      success: false,
      oldVersion: getCurrentKeyVersion(),
      newVersion: 'v-next',
      error: 'New key must be 64-character hex string (32 bytes)',
    };
  }

  const keyMap = getVersionMap();
  const versionCount = Object.keys(keyMap).length;
  const newVersion = `v${versionCount + 1}`;

  process.env[`ENCRYPTION_KEY_${newVersion.toUpperCase()}`] = newKeyHex;

  return {
    secretName: 'ENCRYPTION_KEY',
    success: true,
    oldVersion: getCurrentKeyVersion(),
    newVersion,
  };
}

function getCurrentKeyVersion(): string {
  if (process.env.ENCRYPTION_KEY_V3) return 'v3';
  if (process.env.ENCRYPTION_KEY_V2) return 'v2';
  return 'v1';
}

function getVersionMap(): Record<string, string> {
  const map: Record<string, string> = {};
  if (process.env.ENCRYPTION_KEY) map['v1'] = process.env.ENCRYPTION_KEY;
  if (process.env.ENCRYPTION_KEY_V2) map['v2'] = process.env.ENCRYPTION_KEY_V2;
  if (process.env.ENCRYPTION_KEY_V3) map['v3'] = process.env.ENCRYPTION_KEY_V3;
  return map;
}

export function checkSecretExpiry(): { expired: string[]; expiringSoon: string[] } {
  const expired: string[] = [];
  const expiringSoon: string[] = [];

  const certExpiry = process.env.SSL_CERT_EXPIRY;
  if (certExpiry) {
    const expiryDate = new Date(certExpiry);
    const daysUntilExpiry = Math.ceil((expiryDate.getTime() - Date.now()) / 86400000);
    if (daysUntilExpiry <= 0) {
      expired.push('SSL_CERT');
    } else if (daysUntilExpiry <= 30) {
      expiringSoon.push(`SSL_CERT (${daysUntilExpiry} days)`);
    }
  }

  const keyAge = process.env.ENCRYPTION_KEY_ROTATED_AT;
  if (keyAge) {
    const rotatedAt = new Date(keyAge);
    const daysSinceRotation = Math.ceil((Date.now() - rotatedAt.getTime()) / 86400000);
    if (daysSinceRotation > 90) {
      expiringSoon.push(`ENCRYPTION_KEY (${daysSinceRotation} days since rotation)`);
    }
  }

  return { expired, expiringSoon };
}

export function generateSecureSecret(length: number = 64): string {
  return crypto.randomBytes(length).toString('hex');
}

export function hashSecretForLogging(secret: string): string {
  return crypto.createHash('sha256').update(secret).digest('hex').substring(0, 12);
}
