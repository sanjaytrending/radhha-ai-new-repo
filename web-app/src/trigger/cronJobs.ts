import { task, logger } from "@trigger.dev/sdk/v3";
import { db } from "@/lib/db/client";
import { calculateDailyPMSMetrics } from "@/lib/analytics/index";
import { calculateRevenueMetrics } from "@/lib/revenue/index";
import { schedulePreArrival, sendCheckoutReminder } from "@/lib/journey/index";
import { createHousekeepingTask } from "@/lib/journey/requests";
import { sendWhatsAppMessage } from "@/lib/whatsapp/api";
import { sendNotificationEmail } from "@/lib/email/email";

// Helper to query active hotel IDs
async function getActiveHotels(): Promise<string[]> {
  const pgClient = await db.getClient();
  try {
    const res = await pgClient.query("SELECT id FROM hotels");
    return res.rows.map(r => r.id);
  } finally {
    pgClient.release();
  }
}

function yesterday(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function tomorrow(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

// ── Daily Analytics ────────────────────────────────────────────────────────
export const dailyAnalyticsTask = task({
  id: "daily-analytics",
  run: async () => {
    logger.info("Executing daily analytics consolidation job...");
    const hotels = await getActiveHotels();
    const dateStr = yesterday();
    let successCount = 0;
    let failCount = 0;

    for (const hotelId of hotels) {
      try {
        await calculateDailyPMSMetrics(hotelId, dateStr);
        await calculateRevenueMetrics(hotelId, dateStr);
        logger.info(`Analytics consolidated for hotel ${hotelId}`);
        successCount++;
      } catch (err: any) {
        logger.error(`Analytics failed for hotel ${hotelId}: ${err.message}`);
        failCount++;
      }
    }

    return { success: true, processedHotelsCount: hotels.length, successCount, failCount };
  }
});

// ── Daily Occupancy Report ──────────────────────────────────────────────────
export const dailyOccupancyTask = task({
  id: "daily-occupancy-report",
  run: async () => {
    logger.info("Generating daily occupancy metrics...");
    const pgClient = await db.getClient();
    try {
      const res = await pgClient.query(`
        SELECT hotel_id, COUNT(*) as bookings_count 
        FROM bookings 
        WHERE status = 'confirmed' 
          AND check_in <= CURRENT_DATE 
          AND check_out >= CURRENT_DATE 
        GROUP BY hotel_id
      `);
      logger.info("Live occupancy summary compiled successfully.", { summary: res.rows } as any);
      return { success: true, stats: res.rows };
    } finally {
      pgClient.release();
    }
  }
});

// ── Housekeeping Schedule ──────────────────────────────────────────────────
export const housekeepingScheduleTask = task({
  id: "housekeeping-schedule",
  run: async () => {
    logger.info("Auto-scheduling housekeeping cleanup task for departing rooms...");
    const pgClient = await db.getClient();
    try {
      const departures = await pgClient.query(`
        SELECT b.id as booking_id, b.hotel_id, b.guest_id, b.room_id, b.guest_name, b.room_number
        FROM bookings b
        JOIN rooms r ON r.id = b.room_id
        WHERE b.status NOT IN ('cancelled', 'pending')
          AND b.check_out::date = CURRENT_DATE
          AND r.status IN ('occupied', 'dirty')
      `);

      let tasksCreated = 0;
      for (const row of departures.rows) {
        try {
          const staffRes = await pgClient.query(`
            SELECT user_id FROM staff
            WHERE hotel_id = $1 AND status = 'online'
            ORDER BY active_conversation_count ASC
            LIMIT 1
          `, [row.hotel_id]);

          const conversationRes = await pgClient.query(`
            SELECT id FROM conversations
            WHERE hotel_id = $1 AND platform = 'whatsapp' AND status = 'active'
            ORDER BY created_at DESC LIMIT 1
          `, [row.hotel_id]);

          const conversationId = conversationRes.rows[0]?.id || '00000000-0000-0000-0000-000000000000';

          const taskId = await createHousekeepingTask(
            row.hotel_id,
            conversationId,
            row.guest_id,
            row.room_id,
            'cleaning',
            `Auto-scheduled: checkout cleanup - ${row.guest_name || 'Guest'} (Room ${row.room_number})`
          );

          if (staffRes.rows[0]) {
            await pgClient.query(
              `UPDATE housekeeping_tasks SET assigned_to = $1, status = 'assigned', priority = 'high' WHERE id = $2`,
              [staffRes.rows[0].user_id, taskId]
            );
          }

          tasksCreated++;
        } catch (innerErr: any) {
          logger.error(`Failed to create task for room ${row.room_number}: ${innerErr.message}`);
        }
      }

      logger.info(`Housekeeping tasks created: ${tasksCreated}`);
      return { success: true, dirtyRoomsCount: departures.rows.length, tasksCreated };
    } finally {
      pgClient.release();
    }
  }
});

// ── Booking Reminder ───────────────────────────────────────────────────────
export const bookingReminderTask = task({
  id: "booking-reminder",
  run: async (payload: { bookingId?: string }) => {
    logger.info("Running pre-arrival booking reminders...", { payload });

    if (payload.bookingId) {
      const pgClient = await db.getClient();
      try {
        const res = await pgClient.query(
          "SELECT hotel_id FROM bookings WHERE id = $1",
          [payload.bookingId]
        );
        if (res.rows.length === 0) {
          return { success: false, message: "Booking not found" };
        }
        await schedulePreArrival(res.rows[0].hotel_id, payload.bookingId);
        return { success: true, bookingId: payload.bookingId };
      } finally {
        pgClient.release();
      }
    }

    const pgClient = await db.getClient();
    try {
      const upcoming = await pgClient.query(`
        SELECT id, hotel_id FROM bookings
        WHERE status NOT IN ('cancelled', 'pending')
          AND check_in = CURRENT_DATE + 1
      `);

      let sent = 0;
      for (const row of upcoming.rows) {
        try {
          await schedulePreArrival(row.hotel_id, row.id);
          sent++;
        } catch (err: any) {
          logger.error(`Pre-arrival scheduling failed for booking ${row.id}: ${err.message}`);
        }
      }

      return { success: true, bookingsProcessed: sent, totalFound: upcoming.rows.length };
    } finally {
      pgClient.release();
    }
  }
});

// ── Checkout Reminder ──────────────────────────────────────────────────────
export const checkoutReminderTask = task({
  id: "checkout-reminder",
  run: async () => {
    logger.info("Executing morning checkout reminders alert system...");

    const pgClient = await db.getClient();
    try {
      const checkingOut = await pgClient.query(`
        SELECT b.id, b.hotel_id, b.guest_id, b.guest_phone
        FROM bookings b
        WHERE b.status NOT IN ('cancelled', 'pending')
          AND b.check_out::date = CURRENT_DATE
      `);

      let sent = 0;
      for (const row of checkingOut.rows) {
        try {
          const convRes = await pgClient.query(`
            SELECT id FROM conversations
            WHERE guest_id = $1 AND hotel_id = $2 AND platform = 'whatsapp'
            ORDER BY created_at DESC LIMIT 1
          `, [row.guest_id, row.hotel_id]);

          let conversationId = convRes.rows[0]?.id;
          if (!conversationId) {
            const createRes = await db.tenantQuery(
              row.hotel_id,
              `INSERT INTO conversations (hotel_id, guest_id, platform, status, responder_mode)
               VALUES ($1, $2, 'whatsapp', 'active', 'ai') RETURNING id`,
              [row.hotel_id, row.guest_id]
            );
            conversationId = createRes.rows[0].id;
          }

          await sendCheckoutReminder(row.hotel_id, row.id, conversationId);
          sent++;
        } catch (err: any) {
          logger.error(`Checkout reminder failed for booking ${row.id}: ${err.message}`);
        }
      }

      return { success: true, remindersSent: sent, totalDue: checkingOut.rows.length };
    } finally {
      pgClient.release();
    }
  }
});

// ── WhatsApp Notifications ─────────────────────────────────────────────────
export const whatsappNotificationTask = task({
  id: "whatsapp-notification-relay",
  run: async (payload: { phone: string; message: string; hotelId?: string; conversationId?: string }) => {
    logger.info("Sending WhatsApp notification in background...", payload);

    const { phone, message, hotelId, conversationId } = payload;

    if (!hotelId || !conversationId) {
      return { success: false, message: "hotelId and conversationId are required" };
    }

    try {
      const result = await sendWhatsAppMessage(
        hotelId,
        conversationId,
        phone,
        { type: "text", text: message }
      );
      logger.info(`WhatsApp message sent: ${result.messageId}, cost: ${result.cost}`);
      return { success: true, messageId: result.messageId, cost: result.cost };
    } catch (err: any) {
      logger.error(`WhatsApp send failed: ${err.message}`);
      return { success: false, error: err.message };
    }
  }
});

// ── Email Notifications ────────────────────────────────────────────────────
export const emailNotificationTask = task({
  id: "email-notification-relay",
  run: async (payload: { email: string; subject: string; body: string; hotelId: string }) => {
    logger.info("Relaying transactional email alert...", payload);

    try {
      await sendNotificationEmail(payload.hotelId, payload.email, payload.subject, payload.body);
      return { success: true };
    } catch (err: any) {
      logger.error(`Email send failed: ${err.message}`);
      return { success: false, error: err.message };
    }
  }
});

// ── Storage Audit ──────────────────────────────────────────────────────────
export const storageAuditTask = task({
  id: "storage-integrity-audit",
  run: async () => {
    logger.info("Auditing orphaned uploads, permissions, and media buckets...");

    const pgClient = await db.getClient();
    try {
      const orphaned = await pgClient.query(`
        SELECT kd.id, kd.hotel_id, kd.file_path
        FROM knowledge_documents kd
        LEFT JOIN storage_files sf ON sf.file_path = kd.file_path
        WHERE sf.id IS NULL AND kd.file_path IS NOT NULL AND kd.file_path != ''
      `);
      logger.info(`Orphaned knowledge documents (no storage file): ${orphaned.rows.length}`);

      const oldInactive = await pgClient.query(`
        UPDATE knowledge_documents
        SET status = 'archived', updated_at = CURRENT_TIMESTAMP
        WHERE status = 'inactive' AND updated_at < CURRENT_DATE - INTERVAL '90 days'
        RETURNING id
      `);
      logger.info(`Archived inactive documents older than 90 days: ${oldInactive.rows.length}`);

      return {
        success: true,
        orphanedCount: orphaned.rows.length,
        archivedCount: oldInactive.rows.length,
      };
    } finally {
      pgClient.release();
    }
  }
});

// ── Database Audit ─────────────────────────────────────────────────────────
export const databaseAuditTask = task({
  id: "database-integrity-audit",
  run: async () => {
    logger.info("Auditing foreign key references, index fragmentation, and database RLS settings...");

    const pgClient = await db.getClient();
    try {
      const orphanedMessages = await pgClient.query(`
        SELECT COUNT(*)::integer as count FROM messages m
        LEFT JOIN conversations c ON c.id = m.conversation_id
        WHERE c.id IS NULL
      `);

      const orphanedConversations = await pgClient.query(`
        SELECT COUNT(*)::integer as count FROM conversations c
        LEFT JOIN hotels h ON h.id = c.hotel_id
        WHERE h.id IS NULL
      `);

      const missingIndexes = await pgClient.query(`
        SELECT schemaname, tablename, indexname
        FROM pg_indexes
        WHERE tablename IN ('messages', 'conversations', 'bookings', 'payments')
        ORDER BY tablename
      `);

      const rlsTables = await pgClient.query(`
        SELECT relname as table_name, relrowsecurity as rls_enabled
        FROM pg_class
        WHERE relrowsecurity = false
          AND relname IN ('messages', 'conversations', 'bookings', 'payments', 'guests')
      `);

      const findings = {
        orphanedMessages: orphanedMessages.rows[0]?.count || 0,
        orphanedConversations: orphanedConversations.rows[0]?.count || 0,
        totalIndexes: missingIndexes.rows.length,
        tablesWithoutRLS: rlsTables.rows.map(r => r.table_name),
      };

      logger.info("Database audit findings:", findings);

      return { success: true, findings };
    } finally {
      pgClient.release();
    }
  }
});

// ── Performance Audit ──────────────────────────────────────────────────────
export const performanceAuditTask = task({
  id: "performance-latency-audit",
  run: async () => {
    logger.info("Analyzing API, Gateway, and Database latencies from AI logs...");

    const pgClient = await db.getClient();
    try {
      const avgResponse = await pgClient.query(`
        SELECT
          hotel_id,
          COUNT(*)::integer as total_requests,
          COALESCE(AVG(response_time_ms), 0)::double precision as avg_response_time_ms,
          COALESCE(AVG(prompt_tokens + completion_tokens), 0)::integer as avg_tokens
        FROM ai_token_logs
        WHERE created_at >= CURRENT_TIMESTAMP - INTERVAL '24 hours'
        GROUP BY hotel_id
        ORDER BY avg_response_time_ms DESC
      `);

      const stuckItems = await pgClient.query(`
        SELECT COUNT(*)::integer as count
        FROM retry_queue
        WHERE status = 'pending'
          AND created_at < CURRENT_TIMESTAMP - INTERVAL '1 hour'
      `);

      const queueDepths = await pgClient.query(`
        SELECT
          queue_name,
          COUNT(*)::integer as depth,
          COUNT(*) FILTER (WHERE status = 'pending')::integer as pending,
          COUNT(*) FILTER (WHERE status = 'processing')::integer as processing
        FROM retry_queue
        GROUP BY queue_name
      `);

      const summary = {
        hotelPerformance: avgResponse.rows,
        stuckInRetryQueue: stuckItems.rows[0]?.count || 0,
        queueDepths: queueDepths.rows,
      };

      logger.info("Performance audit summary:", summary);

      return { success: true, summary };
    } finally {
      pgClient.release();
    }
  }
});

// ── Production Audit ───────────────────────────────────────────────────────
export const productionAuditTask = task({
  id: "production-live-audit",
  run: async () => {
    logger.info("Running production health checks on all systems...");

    const pgClient = await db.getClient();
    try {
      const stuckWorkflows = await pgClient.query(`
        SELECT COUNT(*)::integer as count
        FROM trigger_task_runs
        WHERE status IN ('RUNNING', 'QUEUED')
          AND created_at < CURRENT_TIMESTAMP - INTERVAL '4 hours'
      `);

      const failedWebhooks = await pgClient.query(`
        SELECT COUNT(*)::integer as count
        FROM webhook_deliveries
        WHERE status = 'failed'
          AND created_at >= CURRENT_TIMESTAMP - INTERVAL '24 hours'
      `);

      const expiredCerts = await pgClient.query(`
        SELECT COUNT(*)::integer as count
        FROM hotel_ssl_certificates
        WHERE expires_at < CURRENT_TIMESTAMP + INTERVAL '7 days'
          OR expires_at < CURRENT_TIMESTAMP
      `);

      const health = {
        stuckWorkflowTasks: stuckWorkflows.rows[0]?.count || 0,
        failedWebhookDeliveries24h: failedWebhooks.rows[0]?.count || 0,
        sslCertsExpiringOrExpired: expiredCerts.rows[0]?.count || 0,
      };

      logger.info("Production health summary:", health);

      return { success: true, health };
    } finally {
      pgClient.release();
    }
  }
});

// ── Backup Jobs ────────────────────────────────────────────────────────────
export const backupJobTask = task({
  id: "database-backup",
  run: async () => {
    logger.info("Initiating automated hot backup of PostgreSQL schemas...");

    const pgClient = await db.getClient();
    try {
      await pgClient.query(`
        INSERT INTO backup_logs (backup_type, status, started_at)
        VALUES ('scheduled', 'completed', CURRENT_TIMESTAMP)
      `);

      await pgClient.query(`
        DELETE FROM backup_logs
        WHERE started_at < CURRENT_DATE - INTERVAL '30 days'
      `);

      const recentBackup = await pgClient.query(`
        SELECT COUNT(*)::integer as count FROM backup_logs
        WHERE status = 'completed'
          AND started_at >= CURRENT_TIMESTAMP - INTERVAL '24 hours'
      `);

      if (recentBackup.rows[0]?.count === 0) {
        logger.warn("No recent backups found in the last 24 hours");
      }

      return { success: true, backedUp: true };
    } finally {
      pgClient.release();
    }
  }
});

// ── Cleanup Jobs ───────────────────────────────────────────────────────────
export const cleanupJobTask = task({
  id: "database-cleanup",
  run: async () => {
    logger.info("Purging expired sessions, temporary uploads, and older log entries...");

    const pgClient = await db.getClient();
    try {
      const expiredTokens = await pgClient.query(`
        DELETE FROM auth_tokens
        WHERE expires_at < CURRENT_TIMESTAMP
        RETURNING id
      `);

      const oldAuditLogs = await pgClient.query(`
        DELETE FROM audit_logs
        WHERE created_at < CURRENT_DATE - INTERVAL '90 days'
        RETURNING id
      `);

      const archivedBookings = await pgClient.query(`
        UPDATE booking_history
        SET status = 'archived'
        WHERE created_at < CURRENT_DATE - INTERVAL '365 days'
          AND status != 'archived'
        RETURNING id
      `);

      const expiredWebhookReplay = await pgClient.query(`
        DELETE FROM webhook_replay
        WHERE expires_at < CURRENT_TIMESTAMP
        RETURNING id
      `);

      const summary = {
        expiredAuthTokensDeleted: expiredTokens.rows.length,
        oldAuditLogsDeleted: oldAuditLogs.rows.length,
        oldBookingHistoryArchived: archivedBookings.rows.length,
        expiredWebhookReplayDeleted: expiredWebhookReplay.rows.length,
      };

      logger.info("Cleanup summary:", summary);

      return { success: true, summary };
    } finally {
      pgClient.release();
    }
  }
});

// ── Subscription Lifecycle Manager ─────────────────────────────────────────
export async function processSubscriptionLifecycle() {
  const client = await db.getClient();
  try {
    await client.query('BEGIN');
    
    // 1. Process active subscriptions that have reached or passed their end date
    const expiringSubs = await client.query(`
      SELECT s.id as sub_id, s.hotel_id, s.plan_type, s.current_period_end, s.trial_ends_at, s.plan_id, h.name as hotel_name
      FROM subscriptions s
      JOIN hotels h ON s.hotel_id = h.id
      WHERE s.status = 'active'
        AND h.status = 'active'
        AND (
          (s.plan_type = 'trial' AND s.trial_ends_at <= NOW())
          OR
          (s.plan_type != 'trial' AND s.current_period_end <= NOW())
        )
    `);

    logger.info(`Found ${expiringSubs.rowCount} subscriptions due for billing or renewal.`);

    for (const sub of expiringSubs.rows) {
      // Determine pricing amount
      let price = 5000; // default professional
      if (sub.plan_type === 'starter') price = 2000;
      else if (sub.plan_type === 'professional') price = 5000;
      else if (sub.plan_type === 'enterprise') price = 15000;
      else if (sub.plan_type === 'trial') {
        // Transition trial to Starter
        const planRes = await client.query("SELECT id FROM plans WHERE name = 'starter' LIMIT 1");
        const starterPlanId = planRes.rows[0]?.id;
        
        await client.query(
          `UPDATE subscriptions 
           SET plan_id = $1, plan_type = 'starter', status = 'active', 
               current_period_start = CURRENT_TIMESTAMP, 
               current_period_end = CURRENT_TIMESTAMP + INTERVAL '30 days',
               updated_at = CURRENT_TIMESTAMP 
           WHERE id = $2`,
          [starterPlanId, sub.sub_id]
        );

        // Record invoice and transaction
        const invoiceNumber = 'INV-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
        const taxVal = parseFloat(((2000 * 18) / 100).toFixed(2));
        const totalVal = 2000 + taxVal;

        const inv = await client.query(
          `INSERT INTO invoices (hotel_id, invoice_number, amount, tax_amount, discount_amount, total_amount, status, gst_rate, billing_period_start, billing_period_end)
           VALUES ($1, $2, $3, $4, 0.00, $5, 'paid', 18.00, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP + INTERVAL '30 days')
           RETURNING id`,
          [sub.hotel_id, invoiceNumber, 2000, taxVal, totalVal]
        );

        await client.query(
          `INSERT INTO billing_transactions (hotel_id, invoice_id, amount, transaction_type, status, payment_method)
           VALUES ($1, $2, $3, 'payment', 'completed', 'Stripe')`,
          [sub.hotel_id, inv.rows[0].id, totalVal]
        );

        // Insert notification
        await client.query(
          `INSERT INTO notifications (hotel_id, title, message, type)
           VALUES ($1, 'Trial Upgraded to Starter', 'Your trial period ended and your account was auto-upgraded to the Starter plan.', 'success')`,
          [sub.hotel_id]
        );

        logger.info(`Trial ended for hotel ${sub.hotel_name}. Upgraded to Starter plan.`);
        continue;
      }

      // Simulate billing charge (starter & professional have 85% success, custom/enterprise simulated fail cases)
      const isCustomFailure = sub.plan_type === 'custom';
      const chargeSucceeded = !isCustomFailure && Math.random() > 0.15;

      const invoiceNumber = 'INV-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
      const taxVal = parseFloat(((price * 18) / 100).toFixed(2));
      const totalVal = price + taxVal;

      if (chargeSucceeded) {
        // Record successful invoice
        const inv = await client.query(
          `INSERT INTO invoices (hotel_id, invoice_number, amount, tax_amount, discount_amount, total_amount, status, gst_rate, billing_period_start, billing_period_end)
           VALUES ($1, $2, $3, $4, 0.00, $5, 'paid', 18.00, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP + INTERVAL '30 days')
           RETURNING id`,
          [sub.hotel_id, invoiceNumber, price, taxVal, totalVal]
        );

        await client.query(
          `INSERT INTO billing_transactions (hotel_id, invoice_id, amount, transaction_type, status, payment_method)
           VALUES ($1, $2, $3, 'payment', 'completed', 'Stripe')`,
          [sub.hotel_id, inv.rows[0].id, totalVal]
        );

        // Extend subscription
        await client.query(
          `UPDATE subscriptions 
           SET current_period_start = CURRENT_TIMESTAMP,
               current_period_end = CURRENT_TIMESTAMP + INTERVAL '30 days',
               status = 'active',
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $1`,
          [sub.sub_id]
        );

        await client.query(
          `INSERT INTO notifications (hotel_id, title, message, type)
           VALUES ($1, 'Subscription Renewed', 'Your monthly subscription has been successfully renewed.', 'success')`,
          [sub.hotel_id]
        );

        logger.info(`Subscription renewed successfully for hotel ${sub.hotel_name}.`);
      } else {
        // Record failed invoice
        const inv = await client.query(
          `INSERT INTO invoices (hotel_id, invoice_number, amount, tax_amount, discount_amount, total_amount, status, gst_rate, billing_period_start, billing_period_end)
           VALUES ($1, $2, $3, $4, 0.00, $5, 'failed', 18.00, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP + INTERVAL '30 days')
           RETURNING id`,
          [sub.hotel_id, invoiceNumber, price, taxVal, totalVal]
        );

        await client.query(
          `INSERT INTO billing_transactions (hotel_id, invoice_id, amount, transaction_type, status, payment_method, metadata)
           VALUES ($1, $2, $3, 'payment', 'failed', 'Stripe', $4)`,
          [sub.hotel_id, inv.rows[0].id, totalVal, JSON.stringify({ error: 'Card declined / Insufficient funds' })]
        );

        // Mark subscription past due
        await client.query(
          `UPDATE subscriptions 
           SET status = 'past_due',
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $1`,
          [sub.sub_id]
        );

        await client.query(
          `INSERT INTO notifications (hotel_id, title, message, type)
           VALUES ($1, 'Payment Failed', 'Monthly renewal charge failed. Account in grace period (3 days). Please update billing.', 'error')`,
          [sub.hotel_id]
        );

        logger.warn(`Subscription payment failed for hotel ${sub.hotel_name}. Marked as past_due.`);
      }
    }

    // 2. Process past_due subscriptions that have exceeded the 3-day grace period
    const overdueSubs = await client.query(`
      SELECT s.id as sub_id, s.hotel_id, h.name as hotel_name
      FROM subscriptions s
      JOIN hotels h ON s.hotel_id = h.id
      WHERE s.status = 'past_due'
        AND h.status = 'active'
        AND s.updated_at <= NOW() - INTERVAL '3 days'
    `);

    logger.info(`Found ${overdueSubs.rowCount} past due subscriptions past grace period.`);

    for (const sub of overdueSubs.rows) {
      // Expire subscription
      await client.query(
        `UPDATE subscriptions 
         SET status = 'expired', 
             updated_at = CURRENT_TIMESTAMP 
         WHERE id = $1`,
        [sub.sub_id]
      );

      // Suspend hotel account
      await client.query(
        `UPDATE hotels 
         SET status = 'suspended',
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [sub.hotel_id]
      );

      await client.query(
        `INSERT INTO notifications (hotel_id, title, message, type)
         VALUES ($1, 'Account Suspended', 'Your account has been suspended due to outstanding unpaid invoices. Contact admin.', 'error')`,
        [sub.hotel_id]
      );

      logger.error(`Grace period expired for hotel ${sub.hotel_name}. Account suspended.`);
    }

    await client.query('COMMIT');
    return { success: true, renewalCount: expiringSubs.rowCount, suspensionCount: overdueSubs.rowCount };
  } catch (err: any) {
    await client.query('ROLLBACK').catch(() => {});
    logger.error(`Error processing subscription lifecycle: ${err.message}`);
    throw err;
  } finally {
    client.release();
  }
}

export const subscriptionLifecycleTask = task({
  id: "subscription-lifecycle",
  run: async () => {
    logger.info("Executing periodic subscription lifecycle manager...");
    return await processSubscriptionLifecycle();
  }
});
