import pino from 'pino';
import { AsyncLocalStorage } from 'node:async_hooks';

// AsyncLocalStorage to hold request-level correlation IDs
export const correlationIdStore = new AsyncLocalStorage<string>();

const isProduction = process.env.NODE_ENV === 'production';

export const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  base: {
    env: process.env.NODE_ENV,
    service: 'radha-ai-backend',
  },
  // In development, format with pino-pretty for readability
  transport: !isProduction
    ? {
        target: 'pino-pretty',
        options: {
          colorize: true,
          ignore: 'pid,hostname',
          translateTime: 'SYS:standard',
        },
      }
    : undefined,
  mixin() {
    // Automatically inject the correlation ID into every log if it exists in the active store
    const correlationId = correlationIdStore.getStore();
    return correlationId ? { correlationId } : {};
  },
});

// Helper to run code blocks with a correlation ID
export function runWithCorrelationId<T>(id: string, fn: () => T): T {
  return correlationIdStore.run(id, fn);
}

// Retrieve the current correlation ID
export function getCorrelationId(): string | undefined {
  return correlationIdStore.getStore();
}

// Helper to get a child logger for a specific component
export function getChildLogger(name: string) {
  return logger.child({ component: name });
}
