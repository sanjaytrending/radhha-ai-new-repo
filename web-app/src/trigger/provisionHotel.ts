import { task, logger } from "@trigger.dev/sdk/v3";
import { db } from "@/lib/db/client";
import { ensureDefaultSLAPolicy } from "@/lib/automation/sla-manager";
import { createNotification } from "@/lib/notifications";

/**
 * provision-hotel
 *
 * Runs after a hotel is created through /api/onboarding. The onboarding route
 * performs the critical, synchronous provisioning inline (hotel row, admin
 * user, staff records, room types, trial subscription, dashboard config,
 * knowledge ingestion). This background task handles the non-blocking,
 * idempotent enrichment that is safe to defer:
 *
 *   1. Ensure a default SLA policy exists so new-conversation SLA tracking
 *      (Item 15) has a policy to bind to immediately.
 *   2. Emit a provisioning-completed notification for the hotel.
 *
 * Every step is wrapped so a failure of one never blocks the others, and the
 * entire task failure is non-fatal to onboarding (the route triggers it in a
 * try/catch). Mirrors the structure of the other orphaned tasks
 * (process-correction, auto-rename-conversation).
 */
export const provisionHotelTask = task({
  id: "provision-hotel",
  retry: {
    maxAttempts: 3,
    factor: 2,
    minTimeoutInMs: 1000,
    maxTimeoutInMs: 10000,
  },
  run: async (payload: {
    hotelId: string;
    adminId?: string | null;
    hotelName?: string;
  }) => {
    logger.log("Starting hotel provisioning background task", { payload });

    const pgClient = await db.getClient();
    try {
      await pgClient.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [payload.hotelId]);

      // 1. Ensure a default SLA policy exists (idempotent — no-op if present).
      try {
        await ensureDefaultSLAPolicy(payload.hotelId);
      } catch (slaErr: any) {
        logger.warn("provision-hotel: ensureDefaultSLAPolicy failed (non-fatal)", {
          error: slaErr?.message,
        });
      }

      // 2. Notify the hotel that provisioning completed.
      try {
        await createNotification({
          hotelId: payload.hotelId,
          type: "system_alert",
          message: `Hotel "${payload.hotelName || "new hotel"}" has been provisioned and is ready.`,
          entityType: "hotel",
          entityId: payload.hotelId,
        });
      } catch (notifErr: any) {
        logger.warn("provision-hotel: completion notification failed (non-fatal)", {
          error: notifErr?.message,
        });
      }

      logger.info("Hotel provisioning completed", { hotelId: payload.hotelId });
    } catch (err: any) {
      logger.error("Hotel provisioning task failed", { error: err.message });
      throw err;
    } finally {
      pgClient.release();
    }
  },
});
