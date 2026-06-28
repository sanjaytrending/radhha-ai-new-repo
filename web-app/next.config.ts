import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";

const nextConfig: NextConfig = {
  turbopack: {
    root: __dirname,
  },
  serverExternalPackages: ['ioredis', 'pg', 'pino', 'pino-pretty', 'nodemailer', 'pdf-parse'],
};

export default withSentryConfig(nextConfig, {
  silent: true,
  org: "radha-ai",
  project: "hotel-ai-bot",
  widenClientFileUpload: true,
  // hideSourceMaps: true,
  webpack: {
    treeshake: {
      removeDebugLogging: true,
    },
  },
});
