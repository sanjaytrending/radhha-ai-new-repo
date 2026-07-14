import { task } from "@trigger.dev/sdk";
import { BillingService } from "../lib/whitelabel/billing";

export const autoRenewSubscriptions = task({
  id: "auto-renew-subscriptions",
  retry: { maxAttempts: 3, factor: 1.5, minTimeoutInMs: 1000, maxTimeoutInMs: 30000, randomize: false },
  run: async () => {
    const result = await BillingService.autoRenewSubscriptions();
    return result;
  },
});

export const checkOverdueSubscriptions = task({
  id: "check-overdue-subscriptions",
  retry: { maxAttempts: 3, factor: 1.5, minTimeoutInMs: 1000, maxTimeoutInMs: 30000, randomize: false },
  run: async () => {
    const result = await BillingService.checkOverdueSubscriptions();
    return result;
  },
});
