import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    root: __dirname,
  },
  serverExternalPackages: ['ioredis', 'pg', 'pino', 'pino-pretty', 'nodemailer', 'pdf-parse'],
};

export default nextConfig;

