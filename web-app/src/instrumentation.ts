import { validateEnvironment } from '@/lib/config/validate-env';

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    try {
      validateEnvironment();
    } catch (err: any) {
      console.error('[Bootstrap Error] Failed environment validation on nodejs runtime:', err.message);
      if (process.env.NODE_ENV === 'production') {
        throw err;
      }
    }
  }
}
