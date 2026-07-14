import { task } from "@trigger.dev/sdk";
import { MonitoringService } from "../lib/whitelabel/monitoring";

export const checkThresholds = task({
  id: "check-monitoring-thresholds",
  retry: { maxAttempts: 3, factor: 1.5, minTimeoutInMs: 1000, maxTimeoutInMs: 30000, randomize: false },
  run: async (payload: { hotelId?: string } = {}) => {
    const result = await MonitoringService.checkThresholds(payload.hotelId);
    return result;
  },
});

export const runComplianceCheck = task({
  id: "run-compliance-check",
  retry: { maxAttempts: 3, factor: 1.5, minTimeoutInMs: 1000, maxTimeoutInMs: 30000, randomize: false },
  run: async (payload: { hotelId?: string; agencyId?: string; framework?: string }) => {
    const result = await ComplianceService.runComplianceAudit(
      payload.hotelId,
      payload.agencyId,
      payload.framework || 'gdpr'
    );
    return result;
  },
});

export const runRetentionJob = task({
  id: "run-retention-job",
  retry: { maxAttempts: 3, factor: 1.5, minTimeoutInMs: 1000, maxTimeoutInMs: 30000, randomize: false },
  run: async () => {
    const result = await ComplianceService.runRetentionJob();
    return result;
  },
});

export const autoRenewCertificates = task({
  id: "auto-renew-certificates",
  retry: { maxAttempts: 3, factor: 1.5, minTimeoutInMs: 1000, maxTimeoutInMs: 30000, randomize: false },
  run: async () => {
    const result = await DomainService.autoRenewCertificates();
    return result;
  },
});

import { ComplianceService } from "../lib/whitelabel/compliance";
import { DomainService } from "../lib/whitelabel/domains";
