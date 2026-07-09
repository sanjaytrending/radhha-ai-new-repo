import { task, logger } from "@trigger.dev/sdk/v3";
import { db } from "../db/client";
import {
  sendBookingConfirmation,
  sendCheckoutReminder,
  sendPostCheckout,
  sendFeedbackRequest,
  sendRoomReadyNotification,
  requestDigitalCheckIn,
} from "./index";
import { getChildLogger } from "../logger";

const taskLogger = getChildLogger("journey-scheduler");

async function resolveBookingConversation(
  hotelId: string,
  bookingId: string
): Promise<{ conversationId: string; guestPhone: string }> {
  const query = `
    SELECT b.guest_id, b.guest_phone, c.id as conversation_id
    FROM bookings b
    LEFT JOIN conversations c ON c.guest_id = b.guest_id AND c.hotel_id = b.hotel_id AND c.platform = 'whatsapp'
    WHERE b.id = $1 AND b.hotel_id = $2
    ORDER BY c.created_at DESC
    LIMIT 1
  `;
  const result = await db.tenantQuery(hotelId, query, [bookingId, hotelId]);
  if (result.rowCount === 0) {
    throw new Error(`Booking ${bookingId} not found for hotel ${hotelId}`);
  }

  const row = result.rows[0];

  let conversationId = row.conversation_id;
  if (!conversationId) {
    const createRes = await db.tenantQuery(
      hotelId,
      `INSERT INTO conversations (hotel_id, guest_id, platform, status, responder_mode)
       VALUES ($1, $2, 'whatsapp', 'active', 'ai') RETURNING id`,
      [hotelId, row.guest_id]
    );
    conversationId = createRes.rows[0].id;
  }

  return { conversationId, guestPhone: row.guest_phone };
}

export const bookingConfirmationTask = task({
  id: "booking-confirmation",
  run: async (payload: { hotelId: string; bookingId: string; conversationId?: string }) => {
    taskLogger.info(payload, "Executing booking confirmation task");

    if (payload.conversationId) {
      return await sendBookingConfirmation(payload.hotelId, payload.bookingId, payload.conversationId);
    }

    const { conversationId } = await resolveBookingConversation(payload.hotelId, payload.bookingId);
    return await sendBookingConfirmation(payload.hotelId, payload.bookingId, conversationId);
  },
});

export const preArrival7DayTask = task({
  id: "pre-arrival-7d",
  run: async (payload: { hotelId: string; bookingId: string }) => {
    taskLogger.info(payload, "Executing 7-day pre-arrival task");

    const { booking, hotel, guestName, guestPhone, roomTypeName } = await getBookingPreview(payload.hotelId, payload.bookingId);
    const { conversationId } = await resolveBookingConversation(payload.hotelId, payload.bookingId);

    const message = [
      `🌴 *Your stay at ${hotel.name} is coming up!*`,
      ``,
      `Hi ${guestName}, only 7 days until your ${roomTypeName} is ready!`,
      ``,
      `Here's what you need to know:`,
      ``,
      `☀️ *Weather*: Check local forecast for your dates`,
      `🧳 *Packing Tip*: Don't forget sunscreen and comfortable shoes`,
      `🚗 *Directions*: ${hotel.address || 'Check our location on Google Maps'}`,
      ``,
      `📱 *Upcoming*: We'll send you check-in details and special offers.`,
      ``,
      `Reply anytime if you have questions!`,
    ].join("\n");

    const { sendWhatsAppMessage } = await import("../whatsapp/api");
    await sendWhatsAppMessage(payload.hotelId, conversationId, guestPhone, { type: "text", text: message });

    return { success: true, stage: "pre_arrival_7d" };
  },
});

export const preArrival3DayTask = task({
  id: "pre-arrival-3d",
  run: async (payload: { hotelId: string; bookingId: string }) => {
    taskLogger.info(payload, "Executing 3-day pre-arrival task");

    const { booking, hotel, guestName, guestPhone, roomTypeName } = await getBookingPreview(payload.hotelId, payload.bookingId);
    const { conversationId } = await resolveBookingConversation(payload.hotelId, payload.bookingId);

    const hotelSettings = hotel.settings || {};
    const hasParking = hotelSettings.parking !== false;

    const message = [
      `🔔 *3 Days to Go!*`,
      ``,
      `Hey ${guestName}, getting excited for your stay?`,
      ``,
      `🅿️ ${hasParking ? "Free parking available on-site" : "Paid parking nearby"}`,
      `🕐 *Check-in*: From 3:00 PM`,
      `🕐 *Check-out*: Until 11:00 AM`,
      ``,
      `✨ *Upgrade Available*`,
      `Want to upgrade your room? Reply "UPGRADE" to see options`,
      ``,
      `🚕 *Airport Pickup*`,
      `Need a ride? Reply "TAXI" to arrange airport transfer`,
      ``,
      `See you soon! 🏨`,
    ].join("\n");

    const { sendWhatsAppMessage } = await import("../whatsapp/api");
    await sendWhatsAppMessage(payload.hotelId, conversationId, guestPhone, { type: "text", text: message });

    return { success: true, stage: "pre_arrival_3d" };
  },
});

export const preArrival1DayTask = task({
  id: "pre-arrival-1d",
  run: async (payload: { hotelId: string; bookingId: string }) => {
    taskLogger.info(payload, "Executing 1-day pre-arrival task");

    const { booking, hotel, guestName, guestPhone, roomTypeName } = await getBookingPreview(payload.hotelId, payload.bookingId);
    const { conversationId } = await resolveBookingConversation(payload.hotelId, payload.bookingId);

    const message = [
      `🎉 *Tomorrow is the Day!*`,
      ``,
      `${guestName}, your ${roomTypeName} at ${hotel.name} awaits you!`,
      ``,
      `📍 *Address*: ${hotel.address || "Check your confirmation"}`,
      `🗺️ *Map*: ${hotel.address ? `https://maps.google.com/?q=${encodeURIComponent(hotel.address)}` : "N/A"}`,
      ``,
      `📱 *Digital Check-in*`,
      `Skip the queue! Reply "CHECKIN" to start digital check-in.`,
      ``,
      `Need directions or help? Just reply!`,
    ].join("\n");

    const { sendWhatsAppMessage } = await import("../whatsapp/api");
    await sendWhatsAppMessage(payload.hotelId, conversationId, guestPhone, { type: "text", text: message });

    return { success: true, stage: "pre_arrival_1d" };
  },
});

export const preArrivalMorningTask = task({
  id: "pre-arrival-morning",
  run: async (payload: { hotelId: string; bookingId: string }) => {
    taskLogger.info(payload, "Executing morning-of-arrival task");

    const { booking, hotel, guestName, guestPhone } = await getBookingPreview(payload.hotelId, payload.bookingId);
    const { conversationId } = await resolveBookingConversation(payload.hotelId, payload.bookingId);

    const message = [
      `☀️ *Good Morning ${guestName}!*`,
      ``,
      `Your room at *${hotel.name}* is being prepared for you today.`,
      ``,
      `✅ *Digital Check-in Available*`,
      `Reply "CHECKIN" to complete your check-in online and go straight to your room!`,
      ``,
      `🕐 *Early Arrival?*`,
      `You can store your luggage at reception if you arrive before 3:00 PM.`,
      ``,
      `We can't wait to welcome you! 🏨`,
    ].join("\n");

    const { sendWhatsAppMessage } = await import("../whatsapp/api");
    await sendWhatsAppMessage(payload.hotelId, conversationId, guestPhone, { type: "text", text: message });

    return { success: true, stage: "pre_arrival_morning" };
  },
});

export const roomReadyNotificationTask = task({
  id: "room-ready",
  run: async (payload: { hotelId: string; bookingId: string; conversationId: string }) => {
    taskLogger.info(payload, "Executing room ready notification task");

    return await sendRoomReadyNotification(payload.hotelId, payload.conversationId, payload.bookingId);
  },
});

export const checkoutReminderJourneyTask = task({
  id: "checkout-reminder",
  run: async (payload: { hotelId: string; bookingId: string; conversationId?: string }) => {
    taskLogger.info(payload, "Executing checkout reminder task");
    if (payload.conversationId) {
      return await sendCheckoutReminder(payload.hotelId, payload.bookingId, payload.conversationId);
    }

    const { conversationId } = await resolveBookingConversation(payload.hotelId, payload.bookingId);
    return await sendCheckoutReminder(payload.hotelId, payload.bookingId, conversationId);
  },
});

export const postCheckoutTask = task({
  id: "post-checkout",
  run: async (payload: { hotelId: string; bookingId: string; conversationId: string; guestId: string }) => {
    taskLogger.info(payload, "Executing post-checkout task");
    return await sendPostCheckout(payload.hotelId, payload.bookingId, payload.conversationId, payload.guestId);
  },
});

export const feedbackRequestTask = task({
  id: "feedback-request",
  run: async (payload: { hotelId: string; bookingId: string; conversationId: string }) => {
    taskLogger.info(payload, "Executing feedback request task");
    return await sendFeedbackRequest(payload.hotelId, payload.conversationId, payload.bookingId);
  },
});

async function getBookingPreview(hotelId: string, bookingId: string) {
  const query = `
    SELECT
      b.check_in, b.check_out, b.status, b.guest_name, b.guest_phone, b.room_number,
      h.id AS h_id, h.name AS h_name, h.address AS h_address, h.settings AS h_settings,
      h.model_config AS h_model_config, h.created_at AS h_created_at,
      rt.name AS room_type_name
    FROM bookings b
    JOIN hotels h ON b.hotel_id = h.id
    JOIN rooms r ON b.room_id = r.id
    JOIN room_types rt ON r.room_type_id = rt.id
    WHERE b.id = $1 AND b.hotel_id = $2
  `;
  const result = await db.tenantQuery(hotelId, query, [bookingId, hotelId]);
  if (result.rowCount === 0) throw new Error(`Booking ${bookingId} not found`);

  const row = result.rows[0];
  return {
    booking: row,
    hotel: {
      id: row.h_id,
      name: row.h_name,
      address: row.h_address,
      settings: row.h_settings || {},
      model_config: row.h_model_config || { provider: 'openai', model: 'gpt-4' },
      created_at: row.h_created_at,
    },
    guestName: row.guest_name,
    guestPhone: row.guest_phone,
    roomTypeName: row.room_type_name,
  };
}
