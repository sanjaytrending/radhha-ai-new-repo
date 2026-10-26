import { db } from '../db/client';
import { scanFileBuffer, validateAudioFormat } from '../whatsapp/security';
import { uploadMediaToSupabase } from '../supabase/client';
import { transcribeVoiceNote } from '../whatsapp/transcription';
import { syncHotelWhatsAppTemplates } from '../whatsapp/api';
import { saveMessage } from '../db';
import { calculateDailyPMSMetrics } from '../analytics';
import { generatePMSReport } from '../analytics/reports';
import { notifyJobCompleted, notifyJobFailed } from '../notifications';
import { runProactiveAutomationForAllHotels } from '../automation/proactive-triggers';
import { processDueScheduledJobs } from '../automation/scheduled-jobs-worker';
import { getChildLogger } from '../logger';
import {
  sendOnboardingWelcomeEmail,
  sendStaffInvitationEmail,
  sendBookingConfirmationEmail,
  sendPaymentReceiptEmail,
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendNotificationEmail
} from '../email/email';

const logger = getChildLogger('jobs-worker');

export type JobType = 'media_processing' | 'virus_scanning' | 'voice_transcription' | 'template_sync' | 'generate_report' | 'send_email';
export type JobStatus = 'queued' | 'processing' | 'completed' | 'failed';


export interface BackgroundJob {
  id: string;
  hotel_id: string;
  job_type: JobType;
  status: JobStatus;
  payload: any;
  error?: string;
  attempts: number;
  max_attempts: number;
}

/**
 * Enqueues a background job in the database.
 */
export async function enqueueBackgroundJob(
  hotelId: string,
  jobType: JobType,
  payload: any
): Promise<string> {
  const query = `
    INSERT INTO background_jobs (hotel_id, job_type, payload, status)
    VALUES ($1, $2, $3, 'queued')
    RETURNING id
  `;
  const result = await db.tenantQuery(hotelId, query, [hotelId, jobType, JSON.stringify(payload)]);

  // Trigger jobs processor asynchronously so it starts executing in the background
  triggerJobsProcessor().catch((err) => {
    logger.error({ err, jobType, hotelId }, 'Background Worker Trigger Fail');
  });

  return result.rows[0].id;
}

/**
 * Self-contained API call trigger for processing pending jobs.
 * Ensures compatibility with Next.js Serverless runtime or background polling.
 */
export async function triggerJobsProcessor(): Promise<void> {
  // Start the background scheduler interval check
  startScheduler();

  // Spawn processing loop asynchronously without blocking the parent request thread
  if (process.env.NEXT_RUNTIME === 'edge') {
    // Edge functions cannot run long TCP socket connections easily, so we route to a handler or run standard async
    return;
  }

  // Run process loop in background
  setTimeout(async () => {
    try {
      await processPendingJobs();
    } catch (err) {
      logger.error({ err }, 'Jobs Processing Exception');
    }
  }, 50);
}

/**
 * Fetches pending jobs and processes them sequentially with retry backoffs.
 */
export async function processPendingJobs(): Promise<boolean> {
  const pgClient = await db.getClient();
  try {
    // 1. Fetch next queued job and lock it using SECURITY DEFINER bypass RLS function
    await pgClient.query('BEGIN');
    const fetchQuery = 'SELECT * FROM fetch_next_background_job() LIMIT 1';
    const fetchRes = await pgClient.query(fetchQuery);

    if (fetchRes.rowCount === 0) {
      await pgClient.query('COMMIT');
      return false; // No pending jobs
    }

    const job = fetchRes.rows[0] as BackgroundJob;

    // 2. Set dynamic tenant context for this transaction to allow updating the job row safely under RLS
    await pgClient.query("SELECT set_config('app.current_hotel_id', $1, true)", [job.hotel_id]);

    // 3. Mark job as processing
    await pgClient.query(
      `UPDATE background_jobs 
       SET status = 'processing', attempts = attempts + 1, updated_at = CURRENT_TIMESTAMP 
       WHERE id = $1`,
      [job.id]
    );
    await pgClient.query('COMMIT');

    // Run actual worker logic outside transaction to avoid long locking times
    let success = false;
    let errorMessage = '';

    try {
      logger.info({ jobId: job.id, jobType: job.job_type, hotelId: job.hotel_id }, 'Worker executing job');
      await runJobWorker(job);
      success = true;
    } catch (workerErr: any) {
      errorMessage = workerErr instanceof Error ? workerErr.message : String(workerErr);
      logger.error({ err: workerErr, jobId: job.id, jobType: job.job_type, hotelId: job.hotel_id }, 'Worker job execution failed');
    }

    // 3. Save final state
    if (success) {
      await db.tenantQuery(
        job.hotel_id,
        "UPDATE background_jobs SET status = 'completed', updated_at = CURRENT_TIMESTAMP WHERE id = $1",
        [job.id]
      );
      logger.info({ jobId: job.id, jobType: job.job_type, hotelId: job.hotel_id }, 'Worker job completed successfully');

      // Trigger notification
      await notifyJobCompleted(job.hotel_id, job.job_type, job.id);
    } else {
      const isFinalAttempt = job.attempts + 1 >= job.max_attempts;
      const nextRunTime = new Date(Date.now() + 5000 * Math.pow(2, job.attempts)); // Exponential backoff

      await db.tenantQuery(
        job.hotel_id,
        `UPDATE background_jobs 
         SET status = $1, error = $2, run_at = $3, updated_at = CURRENT_TIMESTAMP 
         WHERE id = $4`,
        [isFinalAttempt ? 'failed' : 'queued', errorMessage, nextRunTime, job.id]
      );

      // Trigger notification if final attempt fails
      if (isFinalAttempt) {
        await notifyJobFailed(job.hotel_id, job.job_type, job.id, errorMessage);
      }
    }

    // Recursively process any remaining jobs
    triggerJobsProcessor().catch(() => { });
    return true;

  } catch (dbErr) {
    try {
      await pgClient.query('ROLLBACK');
    } catch {}
    logger.error({ err: dbErr }, 'Worker DB Transaction Fail');
    return false;
  } finally {
    pgClient.release();
  }
}

/**
 * Worker Router. Maps job types to execution handlers.
 */
async function runJobWorker(job: BackgroundJob): Promise<void> {
  switch (job.job_type) {
    case 'virus_scanning':
    case 'media_processing':
      await handleMediaProcessingJob(job);
      break;

    case 'voice_transcription':
      await handleVoiceTranscriptionJob(job);
      break;

    case 'template_sync':
      await handleTemplateSyncJob(job);
      break;

    case 'generate_report':
      await handleGenerateReportJob(job);
      break;

    case 'send_email':
      await handleSendEmailJob(job);
      break;

    default:
      throw new Error(`Unsupported job type: ${job.job_type}`);
  }
}

/**
 * Media processing job handler: downloads file, runs virus scan, uploads to Supabase, and saves metadata.
 */
async function handleMediaProcessingJob(job: BackgroundJob): Promise<void> {
  const { conversationId, mediaId, mimeType, fileName } = job.payload;
  if (!conversationId || !mediaId || !mimeType || !fileName) {
    throw new Error('Invalid media processing job payload.');
  }

  // 1. Fetch file stream/buffer from Meta
  let fileBuffer: Buffer = Buffer.from('mock WhatsApp binary media attachment');
  const IS_DEV = process.env.WHATSAPP_DEV_MODE === 'true';

  if (!IS_DEV) {
    const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
    const metaUrl = `https://graph.facebook.com/v20.0/${mediaId}`;
    const metaRes = await fetch(metaUrl, {
      headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}` },
    });
    const metaData = await metaRes.json();
    if (!metaRes.ok) throw new Error(metaData.error?.message || 'Meta Media download fetch failed');

    const downloadRes = await fetch(metaData.url, {
      headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}` },
    });
    const arrayBuffer = await downloadRes.arrayBuffer();
    fileBuffer = Buffer.from(arrayBuffer);
  }

  // 2. Format validation (if it's an audio voice note)
  const isAudio = mimeType.startsWith('audio/') || fileName.endsWith('.ogg') || fileName.endsWith('.opus');
  if (isAudio) {
    validateAudioFormat(fileName, mimeType);
  }

  // 3. Virus scanning (ClamAV network protocol or EICAR)
  await scanFileBuffer(fileBuffer, mimeType, fileName);

  // 4. Upload to Supabase Storage
  const uniqueSavePath = `hotels/${job.hotel_id}/chats/${conversationId}/${Date.now()}_${fileName}`;
  const { publicUrl } = await uploadMediaToSupabase('chats', uniqueSavePath, fileBuffer, mimeType);

  // 5. Update message record in the database
  const updateQuery = `
    UPDATE messages 
    SET media_url = $1, delivery_status = 'delivered', message = $2
    WHERE conversation_id = $3 AND message = $4
  `;
  await db.tenantQuery(job.hotel_id, updateQuery, [
    publicUrl,
    `[WhatsApp Ingestion Attachment: ${fileName}]`,
    conversationId,
    `[Sent WhatsApp ${isAudio ? 'AUDIO' : 'MEDIA'} Attachment]`
  ]);

  // If voice audio, schedule transcription job next
  if (isAudio) {
    await enqueueBackgroundJob(job.hotel_id, 'voice_transcription', {
      conversationId,
      mediaUrl: publicUrl,
      fileName,
    });
  }
}

/**
 * Voice note transcription handler: calls Whisper, extracts text, writes message, and runs RAG Agent.
 */
async function handleVoiceTranscriptionJob(job: BackgroundJob): Promise<void> {
  const { conversationId, mediaUrl } = job.payload;
  if (!conversationId || !mediaUrl) {
    throw new Error('Invalid voice note transcription payload.');
  }

  // Call transcription wrapper
  const transcriptionText = await transcribeVoiceNote(mediaUrl, job.hotel_id);

  // Retrieve details of the guest conversation to construct final message bubble
  const convQuery = 'SELECT guest_id, phone FROM conversations c JOIN guests g ON c.guest_id = g.id WHERE c.id = $1';
  const convRes = await db.tenantQuery(job.hotel_id, convQuery, [conversationId]);
  if (convRes.rowCount === 0) throw new Error('Conversation not found for transcription insertion.');

  const { guest_id: guestId, phone } = convRes.rows[0];
  const guestQuery = 'SELECT name FROM guests WHERE id = $1';
  const guestRes = await db.tenantQuery(job.hotel_id, guestQuery, [guestId]);
  const guestName = guestRes.rows[0]?.name || 'Guest';

  // Save the voice note transcript as an inbound guest message
  await saveMessage(
    conversationId,
    'guest',
    guestName,
    `[Voice Note Transcript]: ${transcriptionText}`,
    mediaUrl
  );

  if (transcriptionText === 'Voice transcription unavailable.') {
    logger.error({ conversationId }, '[Voice Transcription Flow] Transcription failed. Prompting guest for retry.');

    const { getConversationContext, setConversationContext } = await import('../redis/context');
    const { sendWhatsAppMessage } = await import('../whatsapp/api');
    const { relaySocketEvent } = await import('../socket/relay');

    const context = await getConversationContext(conversationId);
    const failedCount = (context.failed_transcription_count || 0) + 1;
    context.failed_transcription_count = failedCount;
    await setConversationContext(conversationId, context);

    const errorMessageText = failedCount >= 2
      ? "I'm still having trouble transcribing your voice messages. I've notified our staff to assist you."
      : "I couldn't transcribe your voice message. Please type your request.";

    // Save AI/system response in messages
    const savedErrorMsg = await saveMessage(
      conversationId,
      'ai',
      'JJ Nexus',
      errorMessageText
    );

    // Relay AI response message via socket
    await relaySocketEvent(job.hotel_id, 'new_message', {
      conversation_id: conversationId,
      message: savedErrorMsg
    });

    // Send WhatsApp message back to the guest
    if (process.env.WHATSAPP_DEV_MODE !== 'true') {
      try {
        await sendWhatsAppMessage(
          job.hotel_id,
          conversationId,
          phone,
          {
            type: 'text',
            text: errorMessageText
          },
          savedErrorMsg.id
        );
      } catch (waErr) {
        logger.error({ waErr }, '[WhatsApp Error Notification Failed]');
      }
    }

    if (failedCount >= 2) {
      // Escalate to human
      await db.tenantQuery(
        job.hotel_id,
        `UPDATE conversations 
         SET responder_mode = 'human', status = 'waiting_for_staff', escalation_status = 'pending', escalation_reason = $1 
         WHERE id = $2`,
        ['Repeated voice transcription failure', conversationId]
      );
      await relaySocketEvent(job.hotel_id, 'takeover', {
        conversation_id: conversationId,
        assigned_staff_id: null
      });
      logger.info({ conversationId }, '[Voice Transcription Flow] Escalated conversation due to repeated failures');
    }
  } else {
    // Clear failure counter in Redis context on successful transcription
    try {
      const { getConversationContext, setConversationContext } = await import('../redis/context');
      const context = await getConversationContext(conversationId);
      if (context.failed_transcription_count) {
        context.failed_transcription_count = 0;
        await setConversationContext(conversationId, context);
      }
    } catch (_) {}
  }
}

/**
 * Template synchronization job: contacts Meta Graph API to fetch approved templates and writes them to the DB.
 */
async function handleTemplateSyncJob(job: BackgroundJob): Promise<void> {
  // Executes sync logic
  await syncHotelWhatsAppTemplates(job.hotel_id);
}

/**
 * Report generation background worker: computes daily metrics and compiles daily, weekly, monthly reports.
 */
async function handleGenerateReportJob(job: BackgroundJob): Promise<void> {
  const { dateStr } = job.payload || {};

  // Use today - 1 day as yesterday's date if no date string provided
  let targetDateStr = dateStr;
  if (!targetDateStr) {
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const y = yesterday.getFullYear();
    const m = String(yesterday.getMonth() + 1).padStart(2, '0');
    const d = String(yesterday.getDate()).padStart(2, '0');
    targetDateStr = `${y}-${m}-${d}`;
  }

  logger.info({ hotelId: job.hotel_id, targetDateStr }, 'Worker generating PMS metrics and reports');

  // 1. Calculate daily metrics
  await calculateDailyPMSMetrics(job.hotel_id, targetDateStr);

  // 2. Generate daily report
  await generatePMSReport(job.hotel_id, 'daily', targetDateStr);

  // 3. Generate weekly report
  await generatePMSReport(job.hotel_id, 'weekly', targetDateStr);

  // 4. Generate monthly report
  await generatePMSReport(job.hotel_id, 'monthly', targetDateStr);

  logger.info({ hotelId: job.hotel_id }, 'Worker completed metrics and reports generation');
}

let isSchedulerRunning = false;

/**
 * Recovers background jobs that have been stuck in 'processing' state for > 15 minutes.
 * Resets status to 'queued' and increments the attempts counter.
 */
export async function recoverStuckJobs(): Promise<void> {
  try {
    const result = await db.query('SELECT recover_stuck_background_jobs() AS count');
    const count = result.rows[0]?.count || 0;
    if (count > 0) {
      logger.info({ count }, 'Background Worker: Recovered stuck jobs');
    }
  } catch (err: any) {
    logger.error({ err }, 'Background Worker failed to recover stuck jobs');
  }
}

let schedulerInterval: NodeJS.Timeout | null = null;

export function stopScheduler() {
  if (schedulerInterval) {
    clearInterval(schedulerInterval);
    schedulerInterval = null;
    isSchedulerRunning = false;
    logger.info('Background Scheduler stopped.');
  }
}

export function startScheduler() {
  if (isSchedulerRunning) return;
  if (process.env.NEXT_RUNTIME === 'edge') return;

  isSchedulerRunning = true;
  logger.info('Background Scheduler: Initializing database-backed transactional scheduler');

  // Run scheduler check immediately
  runScheduledTasks().catch((err) => {
    logger.error({ err }, 'Background Scheduler Initial Execution Failure');
  });

  // Run check loop every 30 seconds
  schedulerInterval = setInterval(async () => {
    try {
      await runScheduledTasks();
    } catch (err) {
      logger.error({ err }, 'Background Scheduler Loop Error');
    }
    try {
      await processDueScheduledJobs();
    } catch (err) {
      logger.error({ err }, 'Scheduled Jobs Worker Loop Error');
    }
  }, 30 * 1000);
}

export async function runScheduledTasks() {
  const client = await db.getClient();
  try {
    await client.query('BEGIN');

    // Lock next pending scheduled tasks
    const query = `
      SELECT task_id FROM scheduled_tasks
      WHERE next_run_at <= CURRENT_TIMESTAMP
      FOR UPDATE SKIP LOCKED
    `;
    const res = await client.query(query);

    if (res.rowCount === 0) {
      await client.query('COMMIT');
      return;
    }

    for (const row of res.rows) {
      const taskId = row.task_id;
      logger.info({ taskId }, 'Background Scheduler executing scheduled task');

      if (taskId === 'check_daily_reports') {
        try {
          await checkAndEnqueueDailyReports(client);
          await client.query(`
            UPDATE scheduled_tasks 
            SET last_run_at = CURRENT_TIMESTAMP, 
                next_run_at = CURRENT_TIMESTAMP + INTERVAL '1 hour' 
            WHERE task_id = 'check_daily_reports'
          `);
        } catch (taskErr) {
          logger.error({ err: taskErr, taskId }, 'Background Scheduler check_daily_reports task failed');
        }
      } else if (taskId === 'recover_stuck_jobs') {
        try {
          await recoverStuckJobs();
          await client.query(`
            UPDATE scheduled_tasks 
            SET last_run_at = CURRENT_TIMESTAMP, 
                next_run_at = CURRENT_TIMESTAMP + INTERVAL '5 minutes' 
            WHERE task_id = 'recover_stuck_jobs'
          `);
        } catch (taskErr) {
          logger.error({ err: taskErr, taskId }, 'Background Scheduler recover_stuck_jobs task failed');
        }
      } else if (taskId === 'recover_stuck_channel_sync_jobs') {
        try {
          const res = await client.query('SELECT recover_stuck_channel_sync_jobs() AS count');
          const count = res.rows[0]?.count || 0;
          if (count > 0) {
            logger.info({ count }, 'Background Worker: Recovered stuck channel sync jobs');
          }
          await client.query(`
            UPDATE scheduled_tasks
            SET last_run_at = CURRENT_TIMESTAMP,
                next_run_at = CURRENT_TIMESTAMP + INTERVAL '5 minutes'
            WHERE task_id = 'recover_stuck_channel_sync_jobs'
          `);
        } catch (taskErr) {
          logger.error({ err: taskErr, taskId }, 'Background Scheduler recover_stuck_channel_sync_jobs task failed');
        }
      } else if (taskId === 'proactive_sweep') {
        try {
          const result = await runProactiveAutomationForAllHotels();
          logger.info({ result }, 'Background Scheduler: proactive_sweep completed');
          await client.query(`
            UPDATE scheduled_tasks
            SET last_run_at = CURRENT_TIMESTAMP,
                next_run_at = CURRENT_TIMESTAMP + INTERVAL '1 hour'
            WHERE task_id = 'proactive_sweep'
          `);
        } catch (taskErr) {
          logger.error({ err: taskErr, taskId }, 'Background Scheduler proactive_sweep task failed');
        }
      } else if (taskId === 'loyalty_expire') {
        try {
          const summary = await runLoyaltyExpiryForAllHotels();
          logger.info({ summary }, 'Background Scheduler: loyalty_expire completed');
          await client.query(`
            UPDATE scheduled_tasks
            SET last_run_at = CURRENT_TIMESTAMP,
                next_run_at = CURRENT_TIMESTAMP + INTERVAL '24 hours'
            WHERE task_id = 'loyalty_expire'
          `);
        } catch (taskErr) {
          logger.error({ err: taskErr, taskId }, 'Background Scheduler loyalty_expire task failed');
        }
      } else if (taskId === 'housekeeping_turnover') {
        try {
          const summary = await runHousekeepingTurnoverForAllHotels();
          logger.info({ summary }, 'Background Scheduler: housekeeping_turnover completed');
          await client.query(`
            UPDATE scheduled_tasks
            SET last_run_at = CURRENT_TIMESTAMP,
                next_run_at = CURRENT_TIMESTAMP + INTERVAL '24 hours'
            WHERE task_id = 'housekeeping_turnover'
          `);
        } catch (taskErr) {
          logger.error({ err: taskErr, taskId }, 'Background Scheduler housekeeping_turnover task failed');
        }
      }
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    logger.error({ err }, 'Background Scheduler error running scheduled tasks');
  } finally {
    client.release();
  }
}

async function checkAndEnqueueDailyReports(client: any) {
  // 1. Resolve yesterday's date string
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const y = yesterday.getFullYear();
  const m = String(yesterday.getMonth() + 1).padStart(2, '0');
  const d = String(yesterday.getDate()).padStart(2, '0');
  const yesterdayStr = `${y}-${m}-${d}`;

  // 2. Fetch all hotel profiles from the database
  const hotelsRes = await client.query('SELECT id FROM hotels');

  for (const hotel of hotelsRes.rows) {
    const hotelId = hotel.id;

    // Set dynamic tenant context for RLS checks in this loop iteration
    await client.query("SELECT set_config('app.current_hotel_id', $1, true)", [hotelId]);

    // 3. Check if a report job for yesterday is already enqueued
    const checkQuery = `
      SELECT id FROM background_jobs 
      WHERE hotel_id = $1 
        AND job_type = 'generate_report' 
        AND payload->>'dateStr' = $2
      LIMIT 1
    `;
    const checkRes = await client.query(checkQuery, [hotelId, yesterdayStr]);

    if (checkRes.rowCount === 0) {
      logger.info({ hotelId, yesterdayStr }, 'Background Scheduler: Enqueuing generate_report job');

      const insertQuery = `
        INSERT INTO background_jobs (hotel_id, job_type, payload, status)
        VALUES ($1, 'generate_report', $2, 'queued')
      `;
      await client.query(insertQuery, [hotelId, JSON.stringify({ dateStr: yesterdayStr })]);
    }
  }
}

/**
 * Daily loyalty point expiry across all hotels. Reuses the existing
 * processExpiringPoints (loyalty module) per hotel; RLS context is set per
 * iteration exactly like checkAndEnqueueDailyReports.
 */
async function runLoyaltyExpiryForAllHotels(): Promise<{ hotels: number; expired: number }> {
  const { processExpiringPoints } = await import('../loyalty');
  const client = await db.getClient();
  let expired = 0;
  let hotels = 0;
  try {
    const hotelsRes = await client.query('SELECT id FROM hotels');
    for (const hotel of hotelsRes.rows) {
      hotels++;
      try {
        const count = await processExpiringPoints(hotel.id);
        expired += count;
      } catch (err: any) {
        logger.error({ err, hotelId: hotel.id }, 'Loyalty expiry failed for hotel');
      }
    }
  } finally {
    client.release();
  }
  return { hotels, expired };
}

/**
 * Daily housekeeping turnover across all hotels. Reuses sweepHousekeepingTurnover
 * (journey module) per hotel; idempotent per room/day.
 */
async function runHousekeepingTurnoverForAllHotels(): Promise<{ hotels: number; created: number }> {
  const { sweepHousekeepingTurnover } = await import('../journey');
  const client = await db.getClient();
  let created = 0;
  let hotels = 0;
  try {
    const hotelsRes = await client.query('SELECT id FROM hotels');
    for (const hotel of hotelsRes.rows) {
      hotels++;
      try {
        const res = await sweepHousekeepingTurnover(hotel.id);
        created += res.created;
      } catch (err: any) {
        logger.error({ err, hotelId: hotel.id }, 'Housekeeping turnover failed for hotel');
      }
    }
  } finally {
    client.release();
  }
  return { hotels, created };
}

/**
 * Background worker task to deliver emails and log diagnostics.
 */
async function handleSendEmailJob(job: BackgroundJob): Promise<void> {
  const { emailType, recipient, payload, logId } = job.payload;
  if (!emailType || !recipient || !payload) {
    throw new Error('Invalid email delivery job payload. Missing emailType, recipient, or payload.');
  }

  logger.info({ jobId: job.id, emailType, recipient, logId }, 'Background worker handling send_email job');

  switch (emailType) {
    case 'welcome':
      await sendOnboardingWelcomeEmail(job.hotel_id, recipient, payload.name, payload.hotelName, payload.dashboardUrl, logId);
      break;
    case 'invitation':
      await sendStaffInvitationEmail(job.hotel_id, recipient, payload.name, payload.hotelName, payload.setupUrl, logId);
      break;
    case 'booking_confirmation':
      await sendBookingConfirmationEmail(job.hotel_id, recipient, payload, logId);
      break;
    case 'payment_receipt':
      await sendPaymentReceiptEmail(job.hotel_id, recipient, payload, logId);
      break;
    case 'notification':
      await sendNotificationEmail(job.hotel_id, recipient, payload.subject, payload.body, logId);
      break;
    case 'verification':
      await sendVerificationEmail(job.hotel_id, recipient, payload.name, payload.verifyUrl, logId);
      break;
    case 'password_reset':
      await sendPasswordResetEmail(job.hotel_id, recipient, payload.name, payload.resetUrl, payload.expiresInMinutes, logId);
      break;
    default:
      throw new Error(`Unsupported email type in background job: ${emailType}`);
  }
}


