import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";

const nextConfig: NextConfig = {
  turbopack: {
    root: __dirname,
  },
  serverExternalPackages: ['ioredis', 'pg', 'pino', 'pino-pretty', 'nodemailer', 'pdf-parse'],
};

// Sentry wiring is inert unless SENTRY_DSN (or NEXT_PUBLIC_SENTRY_DSN) is set in the environment.
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  silent: true,
  widenClientFileUpload: true,
});

