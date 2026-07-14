import { task } from "@trigger.dev/sdk";
import * as cron from "@trigger.dev/cron";
import { autoRenewSubscriptions, checkOverdueSubscriptions } from "./billingTasks";
import { checkThresholds, runComplianceCheck, runRetentionJob, autoRenewCertificates } from "./monitoringTasks";

export const hourlyMonitoring = task({
  id: "hourly-monitoring",
  trigger: cron.CronTrigger,
  cron: "0 * * * *",
  run: async () => {
    await checkThresholds.trigger({});
  },
});

export const dailyBilling = task({
  id: "daily-billing",
  trigger: cron.CronTrigger,
  cron: "0 2 * * *",
  run: async () => {
    await autoRenewSubscriptions.trigger();
    await checkOverdueSubscriptions.trigger();
  },
});

export const dailyCompliance = task({
  id: "daily-compliance",
  trigger: cron.CronTrigger,
  cron: "0 3 * * *",
  run: async () => {
    await runRetentionJob.trigger();
    await autoRenewCertificates.trigger();
  },
});

export const weeklyAudit = task({
  id: "weekly-audit",
  trigger: cron.CronTrigger,
  cron: "0 4 * * 0",
  run: async () => {
    await runComplianceCheck.trigger({ framework: 'gdpr' });
    await runComplianceCheck.trigger({ framework: 'soc2' });
  },
});
