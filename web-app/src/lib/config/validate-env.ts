import { logger } from '@/lib/logger';

const FORBIDDEN_EXACT_MATCHES = [
  'placeholder',
  'changeme',
  'test',
  'example',
  'your-key',
  'your_secret',
  'generate_me',
  'generate_a_long_random_jwt_secret_string_32_chars_at_least',
];

export function isInvalidSecret(val: string | undefined): boolean {
  if (!val) return true;
  const trimmed = val.trim();
  if (trimmed.length === 0) return true;
  const lower = trimmed.toLowerCase();

  if (FORBIDDEN_EXACT_MATCHES.includes(lower)) return true;
  if (lower.includes('placeholder') || lower.includes('changeme') || lower.includes('generate_me')) return true;
  if (lower.startsWith('your-') || lower.includes('your-supabase') || lower.includes('api-key-configured-properly-placeholder')) return true;

  return false;
}

export function validateEnvironment(): void {
  // Never fail unit tests due to mock environments
  if (process.env.NODE_ENV === 'test') {
    return;
  }

  const isProduction = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';

  // In non-production environments (local dev), emit warnings rather than halting process
  if (!isProduction) {
    if (isInvalidSecret(process.env.DATABASE_URL)) {
      logger.warn('[Env Validation Warning] DATABASE_URL is missing or using placeholder in local dev.');
    }
    return;
  }

  const errors: string[] = [];

  const isLocalProdTest = process.env.ALLOW_LOCAL_PRODUCTION_TEST === 'true';

  const requiredProductionKeys = [
    { key: 'DATABASE_URL', name: 'Database Connection URL' },
    { key: 'NEXTAUTH_SECRET', name: 'NextAuth Secret' },
    { key: 'NEXTAUTH_URL', name: 'NextAuth Base URL' },
    { key: 'JWT_SECRET', name: 'JWT Verification Secret' },
    { key: 'INTERNAL_API_SECRET', name: 'Internal API Verification Secret' },
    { key: 'REDIS_URL', name: 'Redis Cache Connection URL' },
    { key: 'RELAY_SECRET', name: 'WebSocket Relay Shared Secret' },
    { key: 'ENCRYPTION_KEY', name: 'Data Encryption Key (64-char hex)' },
    { key: 'CRON_SECRET', name: 'Cron Endpoint Authorization Secret' },
    ...(!isLocalProdTest ? [
      { key: 'SUPABASE_URL', name: 'Supabase Storage Project URL' },
      { key: 'SUPABASE_SERVICE_ROLE_KEY', name: 'Supabase Service Role Secret Key' },
    ] : []),
    { key: 'NEXT_PUBLIC_SOCKET_SERVER_URL', name: 'Public Socket Server URL' },
  ];

  for (const item of requiredProductionKeys) {
    const val = process.env[item.key];
    if (isInvalidSecret(val)) {
      errors.push(`Missing or placeholder ${item.name} (${item.key})`);
    }
  }

  // Validate Encryption Key length requirement (64 hex characters)
  const encryptionKey = process.env.ENCRYPTION_KEY;
  if (encryptionKey && encryptionKey.length !== 64) {
    errors.push(`ENCRYPTION_KEY must be exactly 64 hexadecimal characters (got length ${encryptionKey.length})`);
  }

  // Enforce rejection of http:// and localhost URLs in production unless ALLOW_LOCAL_PRODUCTION_TEST=true
  if (isProduction && !isLocalProdTest) {
    const urlChecks = [
      { key: 'NEXTAUTH_URL', name: 'NEXTAUTH_URL' },
      { key: 'NEXT_PUBLIC_SOCKET_SERVER_URL', name: 'NEXT_PUBLIC_SOCKET_SERVER_URL' },
    ];
    for (const item of urlChecks) {
      const val = process.env[item.key];
      if (val) {
        if (val.startsWith('http://') || val.includes('localhost') || val.includes('127.0.0.1')) {
          errors.push(`${item.name} cannot use http:// or localhost in production (${val}). Must use https:// / wss:// or set ALLOW_LOCAL_PRODUCTION_TEST=true.`);
        }
      }
    }

    const allowedOrigins = process.env.ALLOWED_ORIGINS;
    if (allowedOrigins) {
      const origins = allowedOrigins.split(',').map(o => o.trim());
      for (const origin of origins) {
        if (origin.startsWith('http://') || origin.includes('localhost') || origin.includes('127.0.0.1')) {
          errors.push(`ALLOWED_ORIGINS contains non-secure or localhost origin in production (${origin}). Must use https:// or set ALLOW_LOCAL_PRODUCTION_TEST=true.`);
        }
      }
    }
  }

  // Ensure production storage is not set to local fallback
  if (!isLocalProdTest && process.env.STORAGE_PROVIDER === 'local') {
    errors.push('STORAGE_PROVIDER cannot be set to "local" in production environments. Set STORAGE_PROVIDER=supabase alongside valid SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
  }

  // Validate AI Provider API keys in production
  if (process.env.AI_ALLOW_MOCK_FALLBACK === 'true') {
    logger.warn('[Env Validation Warning] AI_ALLOW_MOCK_FALLBACK is enabled in production. Real AI calls may fall back to mock responses if API keys fail.');
  }

  const aiKeys = [
    process.env.OPENAI_API_KEY,
    process.env.GEMINI_API_KEY,
    process.env.GROQ_API_KEY,
    process.env.XAI_API_KEY,
    process.env.OPENROUTER_API_KEY,
  ];

  const hasValidAiKey = aiKeys.some((k) => !isInvalidSecret(k));
  if (!hasValidAiKey && !isLocalProdTest) {
    errors.push('No valid AI Provider API Key configured. At least one of OPENAI_API_KEY, GEMINI_API_KEY, GROQ_API_KEY, XAI_API_KEY, or OPENROUTER_API_KEY must be provided.');
  }

  // Validate WhatsApp production credentials when dev mode is disabled
  if (process.env.WHATSAPP_DEV_MODE === 'false') {
    const whatsappKeys = [
      { key: 'WHATSAPP_ACCESS_TOKEN', name: 'WhatsApp Access Token' },
      { key: 'WHATSAPP_PHONE_NUMBER_ID', name: 'WhatsApp Phone Number ID' },
      { key: 'WHATSAPP_VERIFY_TOKEN', name: 'WhatsApp Webhook Verify Token' },
      { key: 'WHATSAPP_APP_SECRET', name: 'WhatsApp App Secret' },
    ];
    for (const item of whatsappKeys) {
      if (isInvalidSecret(process.env[item.key])) {
        errors.push(`WHATSAPP_DEV_MODE is disabled but ${item.name} (${item.key}) is missing or invalid`);
      }
    }
  }

  // Validate Email production credentials when dev mode is disabled
  if (process.env.EMAIL_DEV_MODE === 'false') {
    const provider = process.env.EMAIL_PROVIDER || 'resend';
    if (provider === 'resend') {
      if (isInvalidSecret(process.env.RESEND_API_KEY)) {
        errors.push('EMAIL_DEV_MODE is disabled with EMAIL_PROVIDER=resend, but RESEND_API_KEY is missing or invalid');
      }
    } else if (provider === 'smtp') {
      const smtpKeys = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD'];
      for (const k of smtpKeys) {
        if (isInvalidSecret(process.env[k])) {
          errors.push(`EMAIL_DEV_MODE is disabled with EMAIL_PROVIDER=smtp, but ${k} is missing or invalid`);
        }
      }
    }
  }

  if (errors.length > 0) {
    const errorMessage = `[CRITICAL PRODUCTION CONFIGURATION ERROR]: Server startup aborted due to missing/invalid environment variables:\n  - ${errors.join('\n  - ')}`;
    logger.error({ errors }, errorMessage);
    throw new Error(errorMessage);
  }

  logger.info('[Env Validation Success] All required production environment variables verified.');
}
