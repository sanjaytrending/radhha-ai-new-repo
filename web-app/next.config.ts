import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";

const nextConfig: NextConfig = {
  /* config options here */
};

export default withSentryConfig(nextConfig, {
  silent: true,
  org: "radha-ai",
  project: "hotel-ai-bot",
  widenClientFileUpload: true,
  // hideSourceMaps: true,
  disableLogger: true,
});
