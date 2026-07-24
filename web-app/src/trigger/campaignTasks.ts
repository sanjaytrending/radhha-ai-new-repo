import { task, logger } from "@trigger.dev/sdk/v3";
import { launchCampaign, processScheduledCampaigns } from "@/lib/campaigns";

export const campaignSendTask = task({
  id: "campaign-send",
  retry: {
    maxAttempts: 3,
    factor: 2,
    minTimeoutInMs: 1000,
    maxTimeoutInMs: 30000,
  },
  run: async (payload: { campaignId: string }) => {
    logger.info("Starting campaign send task", { campaignId: payload.campaignId });

    const result = await launchCampaign(payload.campaignId);

    logger.info("Campaign send completed", {
      campaignId: payload.campaignId,
      ...result,
    });

    return result;
  }
});

export const scheduledCampaignTask = task({
  id: "scheduled-campaign",
  run: async () => {
    logger.info("Checking for scheduled campaigns to launch...");

    const result = await processScheduledCampaigns();

    logger.info(`Launched ${result.triggeredCount} scheduled campaigns.`, { launched: result.launched });
    return { triggeredCount: result.triggeredCount, launched: result.launched };
  }
});
