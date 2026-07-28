import { task, logger } from "@trigger.dev/sdk/v3";
import { db } from "@/lib/db/client";
import { sendWhatsAppMessage } from "@/lib/whatsapp/api";
import { saveMessage } from "@/lib/db";

export const sendPreArrivalMessage = task({
  id: "send-pre-arrival-message",
  retry: {
    maxAttempts: 3,
    factor: 2,
    minTimeoutInMs: 1000,
    maxTimeoutInMs: 10000,
  },
  run: async (payload: {
    hotelId: string;
    guestId: string;
    guestName: string;
    guestPhone: string;
    bookingRef: string;
    checkIn: string;
    conversationId: string;
  }) => {
    logger.log("Sending pre-arrival message", { payload });

    const msgText = `Hello ${payload.guestName}! Just a quick reminder that your check-in at our hotel is on ${payload.checkIn} (Ref: ${payload.bookingRef}). We look forward to welcoming you! If you have any questions, please feel free to ask.`;

    const res = await sendWhatsAppMessage(
      payload.hotelId,
      payload.conversationId,
      payload.guestPhone,
      { type: "text", text: msgText }
    );

    if (res.success) {
      await saveMessage(
        payload.conversationId,
        "ai",
        "JJ Nexus",
        msgText,
        null,
        {},
        "sent",
        null,
        `prearrival_${payload.bookingRef}`,
        payload.hotelId
      );
      logger.info("Pre-arrival message sent successfully", { bookingRef: payload.bookingRef });
    }
  },
});

export const createPreArrivalTasks = task({
  id: "create-pre-arrival-tasks",
  run: async (payload: {
    hotelId: string;
    guestId: string;
    guestName: string;
    guestPhone: string;
    bookingRef: string;
    checkIn: string;
    conversationId: string;
  }) => {
    const checkInDate = new Date(payload.checkIn);
    const now = new Date();

    const msUntilCheckIn = checkInDate.getTime() - now.getTime();
    const oneDayMs = 24 * 60 * 60 * 1000;

    if (msUntilCheckIn > oneDayMs) {
      const delayMs = msUntilCheckIn - oneDayMs;
      logger.log("Scheduling 1-day-before pre-arrival message", { delayMs });

      await sendPreArrivalMessage.trigger(
        {
          hotelId: payload.hotelId,
          guestId: payload.guestId,
          guestName: payload.guestName,
          guestPhone: payload.guestPhone,
          bookingRef: payload.bookingRef,
          checkIn: payload.checkIn,
          conversationId: payload.conversationId,
        },
        {
          delay: new Date(Date.now() + delayMs),
        }
      );
    }

    return { scheduled: true };
  },
});
