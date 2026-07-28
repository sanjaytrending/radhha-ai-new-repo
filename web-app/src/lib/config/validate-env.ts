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

  const requiredProductionKeys = [
    { key: 'DATABASE_URL', name: 'Database Connection URL' },
    { key: 'NEXTAUTH_SECRET', name: 'NextAuth Secret' },
    { key: 'JWT_SECRET', name: 'JWT Verification Secret' },
    { key: 'REDIS_URL', name: 'Redis Cache Connection URL' },
    { key: 'RELAY_SECRET', name: 'WebSocket Relay Shared Secret' },
    { key: 'ENCRYPTION_KEY', name: 'Data Encryption Key' },
  ];

  if (process.env.STORAGE_PROVIDER === 'supabase') {
    requiredProductionKeys.push(
      { key: 'SUPABASE_URL', name: 'Supabase Project URL' },
      { key: 'SUPABASE_SERVICE_ROLE_KEY', name: 'Supabase Service Role Secret Key' }
    );
  }

  for (const item of requiredProductionKeys) {
    const val = process.env[item.key];
    if (isInvalidSecret(val)) {
      errors.push(`Missing or placeholder ${item.name} (${item.key})`);
    }
  }

  // Validate at least one valid AI provider API key is present
  const aiKeys = [
    process.env.OPENAI_API_KEY,
    process.env.GEMINI_API_KEY,
    process.env.GROQ_API_KEY,
    process.env.XAI_API_KEY,
    process.env.OPENROUTER_API_KEY,
  ];

  const hasValidAiKey = aiKeys.some((k) => !isInvalidSecret(k));
  if (!hasValidAiKey) {
    errors.push('No valid AI Provider API Key configured. At least one of OPENAI_API_KEY, GEMINI_API_KEY, GROQ_API_KEY, XAI_API_KEY, or OPENROUTER_API_KEY must be provided.');
  }

  if (errors.length > 0) {
    const errorMessage = `[CRITICAL PRODUCTION CONFIGURATION ERROR]: Server startup aborted due to missing/invalid environment variables:\n  - ${errors.join('\n  - ')}`;
    logger.error({ errors }, errorMessage);
    throw new Error(errorMessage);
  }

  logger.info('[Env Validation Success] All required production environment variables verified.');
}
