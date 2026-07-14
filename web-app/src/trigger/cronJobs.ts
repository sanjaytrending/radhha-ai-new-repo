import { schedules } from "@trigger.dev/sdk";
import { autoRenewSubscriptions, checkOverdueSubscriptions } from "./billingTasks";
import { checkThresholds, runComplianceCheck, runRetentionJob, autoRenewCertificates } from "./monitoringTasks";
import { BillingService } from "../lib/whitelabel/billing";

/**
 * REST API entry helper to process subscription lifecycle logic.
 */
export async function processSubscriptionLifecycle() {
  const renew = await BillingService.autoRenewSubscriptions();
  const overdue = await BillingService.checkOverdueSubscriptions();
  return { ...renew, ...overdue };
}

export const hourlyMonitoring = schedules.task({
  id: "hourly-monitoring",
  cron: "0 * * * *",
  run: async () => {
    await checkThresholds.trigger({});
  },
});

export const dailyBilling = schedules.task({
  id: "daily-billing",
  cron: "0 2 * * *",
  run: async () => {
    await autoRenewSubscriptions.trigger();
    await checkOverdueSubscriptions.trigger();
  },
});

export const dailyCompliance = schedules.task({
  id: "daily-compliance",
  cron: "0 3 * * *",
  run: async () => {
    await runRetentionJob.trigger();
    await autoRenewCertificates.trigger();
  },
});

export const weeklyAudit = schedules.task({
  id: "weekly-audit",
  cron: "0 4 * * 0",
  run: async () => {
    await runComplianceCheck.trigger({ framework: 'gdpr' });
    await runComplianceCheck.trigger({ framework: 'soc2' });
  },
});
