import { task, logger } from "@trigger.dev/sdk/v3";
import { db } from "@/lib/db/client";
import { launchCampaign } from "@/lib/campaigns";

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

    const pgClient = await db.getClient();
    try {
      const res = await pgClient.query(`
        SELECT c.id, c.hotel_id, c.name
        FROM campaigns c
        WHERE c.status = 'scheduled'
          AND c.scheduled_at <= NOW()
      `);

      logger.info(`Found ${res.rowCount} campaigns ready to launch.`);

      for (const campaign of res.rows) {
        logger.info(`Triggering campaign: ${campaign.name} (${campaign.id})`);
        await campaignSendTask.trigger({ campaignId: campaign.id });
      }

      return { triggeredCount: res.rowCount };
    } catch (err: any) {
      logger.error("Scheduled campaign check failed", { error: err.message });
      throw err;
    } finally {
      pgClient.release();
    }
  }
});
