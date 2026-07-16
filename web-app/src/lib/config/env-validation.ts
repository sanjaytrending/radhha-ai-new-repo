/**
 * Radha AI — Startup Environment Validation
 *
 * Call validateEnvironment() at application boot to ensure all critical
 * environment variables are present. In production, missing critical vars
 * or placeholders will call process.exit(1) to prevent insecure startup.
 */

const CRITICAL_VARS = [
  'DATABASE_URL',
  'NEXTAUTH_SECRET',
  'NEXTAUTH_URL',
  'JWT_SECRET',
  'INTERNAL_API_SECRET',
] as const;

const SECURITY_VARS = ['ENCRYPTION_KEY', 'RELAY_SECRET'] as const;

const INTEGRATION_VARS = [
  'OPENAI_API_KEY',
  'GEMINI_API_KEY',
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'REDIS_URL',
  'RAZORPAY_KEY_ID',
  'RAZORPAY_KEY_SECRET',
] as const;

const INSECURE_FALLBACKS: Record<string, string> = {
  ENCRYPTION_KEY: 'f0f1f2f3f4f5f6f7f8f9fafbfcfdfeff',
  RELAY_SECRET: 'fallback_relay_secret_change_me',
  NEXTAUTH_SECRET: 'generate_a_long_random_jwt_secret_string',
  JWT_SECRET: 'generate_a_long_random_jwt_secret_string',
  INTERNAL_API_SECRET: 'fallback_relay_secret_change_me',
};

const PLACEHOLDERS: Record<string, string[]> = {
  OPENAI_API_KEY: ['sk-proj-prod-openai-api-key-configured-properly', 'sk-proj-...'],
  GEMINI_API_KEY: ['AIzaSyProdGeminiApiKeyConfiguredProperly', 'AIzaSy...'],
  SUPABASE_URL: ['https://your-supabase-project-id.supabase.co', 'https://your-supabase-...'],
  SUPABASE_SERVICE_ROLE_KEY: ['your-supabase-service-role-key'],
  WHATSAPP_TOKEN: ['EAAG_prod_whatsapp_token_configured_properly', 'EAAG...'],
  WHATSAPP_VERIFY_TOKEN: ['your_custom_secure_verify_token_here'],
  RAZORPAY_KEY_ID: ['rzp_test_12345', 'your-razorpay-key-id'],
  RAZORPAY_KEY_SECRET: ['rzp_secret_12345', 'your-razorpay-key-secret'],
  RESEND_API_KEY: ['re_123456789'],
};

export function validateEnvironment(): void {
  const isProduction = process.env.NODE_ENV === 'production';
  const isBuildTime = 
    process.env.SKIP_ENV_VALIDATION === 'true' ||
    process.env.NEXT_PHASE === 'phase-production-build' ||
    process.env.NEXT_PHASE === 'phase-export' ||
    process.env.CI === 'true';

  if (isBuildTime) {
    console.warn('[Validation Warn] Bypassing environment validation during build/export/skip mode.');
    return;
  }

  const criticalErrors: string[] = [];
  const warnings: string[] = [];

  // 1. Check CRITICAL variables
  for (const varName of CRITICAL_VARS) {
    const value = process.env[varName];
    if (!value || value.trim() === '') {
      criticalErrors.push(`${varName} is missing or empty`);
    } else if (INSECURE_FALLBACKS[varName] && value === INSECURE_FALLBACKS[varName]) {
      criticalErrors.push(`${varName} is using an insecure default`);
    }
  }

  // 2. Check SECURITY variables
  for (const varName of SECURITY_VARS) {
    const value = process.env[varName];
    if (!value || value.trim() === '') {
      criticalErrors.push(`${varName} is missing or empty`);
    } else if (INSECURE_FALLBACKS[varName] && value === INSECURE_FALLBACKS[varName]) {
      criticalErrors.push(`${varName} is using a hardcoded fallback`);
    } else if (varName === 'ENCRYPTION_KEY' && value) {
      if (value.length !== 64 || !/^[0-9a-fA-F]+$/.test(value)) {
        criticalErrors.push('ENCRYPTION_KEY must be a 64-character hex string (32 bytes)');
      }
    }
  }

  const shouldEnforcePlaceholder = isProduction && process.env.AI_ALLOW_MOCK_FALLBACK !== 'true';

  // 3. Check INTEGRATION variables and placeholder detection
  for (const varName of INTEGRATION_VARS) {
    const value = process.env[varName];
    if (!value || value.trim() === '') {
      if (shouldEnforcePlaceholder) {
        criticalErrors.push(`${varName} is required for integration but missing`);
      } else {
        warnings.push(`${varName} is missing (optional in dev/mock)`);
      }
    } else {
      const phs = PLACEHOLDERS[varName];
      if (phs && phs.some((p) => value.startsWith(p) || value === p)) {
        if (shouldEnforcePlaceholder) {
          criticalErrors.push(`${varName} has an unconfigured default placeholder`);
        } else {
          warnings.push(`${varName} has a placeholder value (OK in dev/mock)`);
        }
      }
    }
  }

  // 4. Check Email specific variables
  const emailProvider = (process.env.EMAIL_PROVIDER || 'resend').toLowerCase();
  if (emailProvider === 'resend') {
    const value = process.env.RESEND_API_KEY;
    if (!value || value.trim() === '') {
      if (shouldEnforcePlaceholder) criticalErrors.push('RESEND_API_KEY is required when EMAIL_PROVIDER=resend');
    } else if (PLACEHOLDERS.RESEND_API_KEY?.some((p) => value.startsWith(p) || value === p)) {
      if (shouldEnforcePlaceholder) {
        criticalErrors.push('RESEND_API_KEY has an unconfigured default placeholder');
      } else {
        warnings.push('RESEND_API_KEY has a placeholder value (OK in dev/mock)');
      }
    }
  } else if (emailProvider === 'smtp') {
    const host = process.env.SMTP_HOST;
    const port = process.env.SMTP_PORT;
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASSWORD;
    if (!host || !port || !user || !pass) {
      if (shouldEnforcePlaceholder) {
        criticalErrors.push('SMTP configuration variables (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD) are incomplete');
      }
    }
  }

  // 5. Verify DATABASE_URL does not connect as superuser (postgres)
  const dbUrl = process.env.DATABASE_URL;
  if (dbUrl) {
    const isSuperUser = /:\/\/(postgres)(:([^@]*))?@/i.test(dbUrl) || /:\/\/(postgres)@/i.test(dbUrl);
    if (isSuperUser) {
      if (isProduction) {
        criticalErrors.push('DATABASE_URL must connect using a restricted application role (e.g., radha_app). Superuser "postgres" is banned.');
      } else {
        warnings.push('DATABASE_URL is using superuser "postgres" (OK in dev, use a restricted role in production)');
      }
    }
  }

  // Report errors
  if (criticalErrors.length > 0) {
    const lines = [
      '',
      '╔═══════════════════════════════════════════════════════════════════╗',
      '║        RADHA AI — CRITICAL STARTUP VALIDATION FAILED            ║',
      '╠═══════════════════════════════════════════════════════════════════╣',
      '║  The following required environment variables are MISSING or    ║',
      '║  are using insecure fallback / placeholder values:              ║',
      ...criticalErrors.map((v) => `║  ❌  ${v.substring(0, 60).padEnd(62)}║`),
      '╠═══════════════════════════════════════════════════════════════════╣',
      '║  Configure these in .env (dev) or your deployment environment.  ║',
      '║  See .env.example for the full list of required variables.      ║',
      '╚═══════════════════════════════════════════════════════════════════╝',
      '',
    ];
    console.error(lines.join('\n'));

    if (isProduction) {
      throw new Error(`Startup validation failed: ${criticalErrors.join('; ')}`);
    }
  }

  // Report warnings in dev
  if (warnings.length > 0 && !isProduction) {
    console.warn('\n⚠️  [Radha AI] Optional integration env vars not set:', warnings.join(', '), '\n');
  }
}
