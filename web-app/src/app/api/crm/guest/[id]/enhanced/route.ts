import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';

const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    const { id } = await params;

    if (!id || !uuidRegex.test(id)) {
      return NextResponse.json({ error: 'Invalid guest ID format.' }, { status: 400 });
    }

    const { searchParams } = new URL(req.url);
    const hotelId = userRole === 'Super Admin'
      ? (searchParams.get('hotel_id') || sessionHotelId)
      : sessionHotelId;

    if (!hotelId) {
      return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    }

    const result = await db.tenantTransaction(hotelId, async (client) => {
      const guestRes = await client.query(
        `SELECT id, name, email, phone, created_at FROM guests WHERE id = $1 AND hotel_id = $2`,
        [id, hotelId]
      );
      if (guestRes.rowCount === 0) return null;
      const guest = guestRes.rows[0];

      const prefsRes = await client.query(
        `SELECT * FROM guest_preferences WHERE guest_id = $1 AND hotel_id = $2`,
        [id, hotelId]
      );
      const preferences = (prefsRes.rowCount ?? 0) > 0 ? prefsRes.rows[0] : null;

      let passport = null;
      if (preferences?.special_requests) {
        try {
          const parsed = typeof preferences.special_requests === 'string'
            ? JSON.parse(preferences.special_requests)
            : preferences.special_requests;
          passport = parsed?.passport || parsed?.id_document || null;
        } catch {}
      }

      const bookingsRes = await client.query(
        `SELECT id, booking_reference, room_id, check_in, check_out, status, subtotal, tax_amount, discount_amount, total_amount, payment_status, source, created_at
         FROM bookings WHERE guest_id = $1 AND hotel_id = $2 ORDER BY created_at DESC`,
        [id, hotelId]
      );
      const bookings = bookingsRes.rows;

      const spendRes = await client.query(
        `SELECT COALESCE(SUM(total_amount), 0) AS total_spend
         FROM bookings WHERE guest_id = $1 AND hotel_id = $2 AND status IN ('checked_out', 'confirmed')`,
        [id, hotelId]
      );
      const totalSpend = parseFloat(spendRes.rows[0]?.total_spend ?? '0');

      const adrRes = await client.query(
        `SELECT COALESCE(AVG(total_amount / NULLIF((check_out::date - check_in::date), 0)), 0) AS avg_daily_rate
         FROM bookings WHERE guest_id = $1 AND hotel_id = $2 AND status IN ('checked_out', 'confirmed') AND check_out > check_in`,
        [id, hotelId]
      );
      const averageDailyRate = parseFloat(adrRes.rows[0]?.avg_daily_rate ?? '0');

      const roomPreferences = preferences?.room_choice ? [preferences.room_choice] : [];
      const foodPreferences = preferences?.food_preferences ?? [];

      let allergies: string[] = [];
      if (preferences?.special_requests) {
        try {
          const parsed = typeof preferences.special_requests === 'string'
            ? JSON.parse(preferences.special_requests)
            : preferences.special_requests;
          allergies = parsed?.allergies || [];
        } catch {}
      }

      const favRoomRes = await client.query(
        `SELECT b.room_id, COUNT(*) AS cnt
         FROM bookings b WHERE b.guest_id = $1 AND b.hotel_id = $2 AND b.status NOT IN ('cancelled')
         GROUP BY b.room_id ORDER BY cnt DESC LIMIT 1`,
        [id, hotelId]
      );
      const favoriteRoom = (favRoomRes.rowCount ?? 0) > 0 ? favRoomRes.rows[0].room_id : null;

      const favStaffRes = await client.query(
        `SELECT c.assigned_staff_id, COUNT(*) AS cnt
         FROM conversations c WHERE c.guest_id = $1 AND c.hotel_id = $2 AND c.assigned_staff_id IS NOT NULL
         GROUP BY c.assigned_staff_id ORDER BY cnt DESC LIMIT 1`,
        [id, hotelId]
      );
      const favoriteStaff = (favStaffRes.rowCount ?? 0) > 0 ? favStaffRes.rows[0].assigned_staff_id : null;

      const convRes = await client.query(
        `SELECT c.id, c.title, c.platform, c.status, c.responder_mode, c.assigned_staff_id, c.created_at, c.updated_at,
                (SELECT message FROM messages WHERE conversation_id = c.id ORDER BY timestamp DESC LIMIT 1) AS last_message
         FROM conversations c WHERE c.guest_id = $1 AND c.hotel_id = $2 ORDER BY c.updated_at DESC`,
        [id, hotelId]
      );
      const conversations = convRes.rows;

      const msgRes = await client.query(
        `SELECT m.id, m.conversation_id, m.sender_type, m.sender_name, m.message, m.media_url, m.delivery_status, m.timestamp
         FROM messages m JOIN conversations c ON c.id = m.conversation_id
         WHERE c.guest_id = $1 AND c.hotel_id = $2 ORDER BY m.timestamp DESC LIMIT 200`,
        [id, hotelId]
      );
      const messages = msgRes.rows;

      const sentimentRes = await client.query(
        `SELECT sentiment, confidence FROM guest_sentiment_logs
         WHERE guest_id = $1 AND hotel_id = $2 ORDER BY created_at DESC LIMIT 100`,
        [id, hotelId]
      );
      const sentimentLogs = sentimentRes.rows;

      let sentimentScore: number | null = null;
      if (sentimentLogs.length > 0) {
        const weightedMap: Record<string, number> = {
          positive: 1.0, satisfied: 0.75, neutral: 0.5, negative: 0.25, angry: 0.0,
        };
        let totalWeight = 0;
        let totalConfidence = 0;
        for (const s of sentimentLogs) {
          totalWeight += (weightedMap[s.sentiment] ?? 0.5) * s.confidence;
          totalConfidence += s.confidence;
        }
        sentimentScore = totalConfidence > 0
          ? parseFloat((totalWeight / totalConfidence).toFixed(4))
          : null;
      }

      const completedBookings = bookings.filter(
        (b: any) => b.status === 'checked_out' || b.status === 'confirmed'
      );
      const visitCount = completedBookings.length;
      const mostRecent = completedBookings.length > 0
        ? new Date(completedBookings[0].check_out || completedBookings[0].created_at).getTime()
        : 0;
      const daysSinceLastVisit = mostRecent > 0
        ? Math.floor((Date.now() - mostRecent) / (1000 * 60 * 60 * 24))
        : 999;

      const aiSummary = generateAISummary(guest, totalSpend, averageDailyRate, bookings, sentimentScore, foodPreferences, preferences);
      const vipScore = computeVIPScore(totalSpend, visitCount, daysSinceLastVisit);
      const loyaltyLevel = computeLoyaltyLevel(visitCount, totalSpend);
      const repeatPrediction = computeRepeatPrediction(daysSinceLastVisit, visitCount, totalSpend);
      const timeline = buildTimeline(guest, bookings, conversations);

      const docsRes = await client.query(
        `SELECT id, title, type, status, created_at FROM knowledge_documents WHERE hotel_id = $1 ORDER BY created_at DESC LIMIT 50`,
        [hotelId]
      );
      const documents = docsRes.rows;

      const invoicesRes = await client.query(
        `SELECT id, invoice_number, amount, tax_amount, discount_amount, total_amount, status, billing_period_start, billing_period_end, created_at
         FROM invoices WHERE hotel_id = $1 ORDER BY created_at DESC LIMIT 50`,
        [hotelId]
      );
      const invoices = invoicesRes.rows;

      const campaignsRes = await client.query(
        `SELECT c.id, c.name, c.type, c.status, c.scheduled_at, c.created_at,
                ca.total_sent, ca.total_delivered, ca.total_read, ca.total_replied
         FROM campaigns c LEFT JOIN campaign_analytics ca ON ca.campaign_id = c.id
         WHERE c.hotel_id = $1 ORDER BY c.created_at DESC LIMIT 50`,
        [hotelId]
      );
      const campaignHistory = campaignsRes.rows;

      const whatsappRes = await client.query(
        `SELECT id, conversation_id, message_type, direction, category, cost, timestamp
         FROM whatsapp_message_costs WHERE hotel_id = $1 ORDER BY timestamp DESC LIMIT 200`,
        [hotelId]
      );
      const whatsappHistory = whatsappRes.rows;

      const hkRes = await client.query(
        `SELECT id, room_id, task_type, priority, status, assigned_to, notes, requested_at, completed_at, created_at
         FROM housekeeping_tasks WHERE guest_id = $1 AND hotel_id = $2 ORDER BY created_at DESC`,
        [id, hotelId]
      );
      const hkTasks = hkRes.rows;

      const maintRes = await client.query(
        `SELECT id, room_id, title, description, category, priority, status, assigned_to, resolution_notes, created_at, resolved_at
         FROM maintenance_tickets WHERE guest_id = $1 AND hotel_id = $2 ORDER BY created_at DESC`,
        [id, hotelId]
      );
      const maintTickets = maintRes.rows;

      const tasks = [...hkTasks, ...maintTickets.map((t: any) => ({ ...t, task_type: 'maintenance' }))];
      tasks.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

      const notes: string[] = [];
      if (preferences?.special_requests) {
        notes.push(`Special Requests: ${preferences.special_requests}`);
      }
      for (const c of conversations) {
        const conv = c as any;
        if (conv.last_message && conv.last_message.length > 0) {
          notes.push(`[${conv.title || 'Conversation'}] ${conv.last_message}`);
        }
      }

      const recommendations = generateAIRecommendations(guest, preferences, totalSpend, visitCount, daysSinceLastVisit, sentimentScore, loyaltyLevel);

      return {
        profile: {
          id: guest.id,
          name: guest.name,
          email: guest.email,
          phone: guest.phone,
          created_at: guest.created_at,
        },
        passport,
        contact: { email: guest.email, phone: guest.phone },
        stayHistory: bookings,
        totalSpend,
        lifetimeValue: totalSpend,
        averageDailyRate,
        roomPreferences,
        foodPreferences,
        allergies,
        favoriteRoom,
        favoriteStaff,
        communicationHistory: { conversations, messages },
        sentimentScore,
        aiSummary,
        vipScore,
        loyaltyLevel,
        repeatPrediction,
        timeline,
        documents,
        invoices,
        campaignHistory,
        whatsappHistory,
        tasks,
        notes,
        recommendations,
      };
    });

    if (!result) {
      return NextResponse.json({ error: 'Guest not found.' }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: result });
  } catch (error: any) {
    console.error('[CRM Guest Enhanced GET Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

function computeVIPScore(totalSpend: number, visitCount: number, daysSinceLastVisit: number): number {
  const spendScore = Math.min(totalSpend / 500000, 1) * 40;
  const frequencyScore = Math.min(visitCount / 20, 1) * 35;
  const recencyScore = daysSinceLastVisit <= 30 ? 25 : daysSinceLastVisit <= 90 ? 15 : daysSinceLastVisit <= 365 ? 5 : 0;
  return Math.round(spendScore + frequencyScore + recencyScore);
}

function computeLoyaltyLevel(visitCount: number, totalSpend: number): string {
  if (visitCount >= 20 || totalSpend >= 500000) return 'Platinum';
  if (visitCount >= 10 || totalSpend >= 200000) return 'Gold';
  if (visitCount >= 5 || totalSpend >= 50000) return 'Silver';
  if (visitCount >= 2 || totalSpend >= 10000) return 'Bronze';
  return 'New';
}

function computeRepeatPrediction(daysSinceLastVisit: number, visitCount: number, totalSpend: number) {
  const willReturn = visitCount > 0 && daysSinceLastVisit < 365;
  const probability = visitCount > 0
    ? Math.min(Math.max((visitCount / 10) * 0.7 + (daysSinceLastVisit < 90 ? 0.3 : 0), 0.1), 0.95)
    : 0.05;
  const estimatedNextVisit = daysSinceLastVisit < 30
    ? new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0]
    : daysSinceLastVisit < 180
    ? new Date(Date.now() + 90 * 86400000).toISOString().split('T')[0]
    : new Date(Date.now() + 180 * 86400000).toISOString().split('T')[0];
  return { willReturn, probability: parseFloat(probability.toFixed(2)), estimatedNextVisit };
}

function buildTimeline(guest: any, bookings: any[], conversations: any[]) {
  const events: any[] = [];
  events.push({
    event_type: 'guest_created',
    title: 'Guest Registered',
    description: `Profile created for ${guest.name}`,
    timestamp: guest.created_at,
  });
  for (const b of bookings) {
    events.push({
      event_type: 'booking_created',
      title: `Booking ${b.booking_reference || b.id.slice(0, 8)}`,
      description: `${b.check_in} to ${b.check_out} — $${b.total_amount} (${b.status})`,
      timestamp: b.created_at,
      metadata: { booking_id: b.id, status: b.status, amount: b.total_amount },
    });
  }
  for (const c of conversations) {
    events.push({
      event_type: 'conversation_started',
      title: `${c.platform || 'Chat'} Conversation`,
      description: `Status: ${c.status} · Mode: ${c.responder_mode}`,
      timestamp: c.created_at,
      metadata: { conversation_id: c.id, platform: c.platform },
    });
  }
  events.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  return events;
}

function generateAISummary(
  guest: any,
  totalSpend: number,
  adr: number,
  bookings: any[],
  sentimentScore: number | null,
  foodPreferences: string[],
  preferences: any
): string {
  const visitCount = bookings.filter((b: any) => b.status === 'checked_out' || b.status === 'confirmed').length;
  const parts: string[] = [];
  parts.push(`${guest.name} has been a guest for ${visitCount} visit(s) with total spending of ₹${totalSpend.toLocaleString()}.`);
  if (adr > 0) parts.push(`Average Daily Rate: ₹${adr.toFixed(2)}.`);
  if (foodPreferences.length > 0) parts.push(`Food preferences include: ${foodPreferences.join(', ')}.`);
  if (sentimentScore !== null) {
    const sentimentLabel = sentimentScore >= 0.7 ? 'positive' : sentimentScore >= 0.4 ? 'neutral' : 'needs attention';
    parts.push(`Overall sentiment is ${sentimentLabel} (score: ${sentimentScore}).`);
  }
  if (preferences?.bed_type) parts.push(`Prefers ${preferences.bed_type} bed.`);
  if (preferences?.language_preference) parts.push(`Language preference: ${preferences.language_preference}.`);
  return parts.join(' ');
}

function generateAIRecommendations(
  guest: any,
  preferences: any,
  totalSpend: number,
  visitCount: number,
  daysSinceLastVisit: number,
  sentimentScore: number | null,
  loyaltyLevel: string
) {
  const recommendations: any[] = [];

  if (visitCount >= 3 && totalSpend > 50000) {
    recommendations.push({
      type: 'upsell',
      title: 'Premium Room Upgrade Offer',
      description: 'This guest has a history of significant spend. Offer a complimentary upgrade to a suite on their next booking.',
      priority: visitCount >= 10 ? 'high' : 'medium',
    });
  }

  if (daysSinceLastVisit > 90 && daysSinceLastVisit <= 365) {
    recommendations.push({
      type: 'reengagement',
      title: 'Re-engagement Campaign',
      description: `Guest hasn't visited in ${daysSinceLastVisit} days. Send a personalized comeback offer.`,
      priority: daysSinceLastVisit > 180 ? 'high' : 'medium',
    });
  }

  if (sentimentScore !== null && sentimentScore < 0.4) {
    recommendations.push({
      type: 'service_recovery',
      title: 'Service Recovery Needed',
      description: 'Guest sentiment is low. Consider a personal follow-up from management.',
      priority: 'high',
    });
  }

  if (loyaltyLevel === 'Platinum' || loyaltyLevel === 'Gold') {
    recommendations.push({
      type: 'vip_treatment',
      title: 'VIP Welcome Arrangement',
      description: 'Prepare welcome amenities (flowers, fruits, welcome note) for this VIP guest on next check-in.',
      priority: 'high',
    });
  }

  if (preferences?.food_preferences?.length > 0) {
    recommendations.push({
      type: 'dining',
      title: 'Personalized Dining Experience',
      description: `Guest prefers ${preferences.food_preferences.join(', ')}. Suggest curated in-room dining options.`,
      priority: 'medium',
    });
  }

  if (visitCount >= 2 && daysSinceLastVisit < 90) {
    recommendations.push({
      type: 'repeat_booking',
      title: 'Early Bird Offer for Next Stay',
      description: 'Guest is a recent visitor. Send early bird discount for next booking within 60 days.',
      priority: 'medium',
    });
  }

  return recommendations;
}
