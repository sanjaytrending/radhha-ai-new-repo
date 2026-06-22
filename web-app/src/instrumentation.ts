import { validateEnvironment } from '@/lib/config/env-validation';

export function register() {
  // Only validate on the server-side Node.js runtime boot
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    validateEnvironment();
  }
}
