import { db } from '../db/client';
import { scanFileBuffer, validateAudioFormat } from '../whatsapp/security';
import { uploadMediaToSupabase } from '../supabase/client';
import { transcribeVoiceNote } from '../whatsapp/transcription';
import { dbSaveMessage, syncHotelWhatsAppTemplates } from '../whatsapp/api';
import { calculateDailyPMSMetrics } from '../analytics';
import { generatePMSReport } from '../analytics/reports';
import { notifyJobCompleted, notifyJobFailed } from '../notifications';
import { getChildLogger } from '../logger';

const logger = getChildLogger('jobs-worker');

export type JobType = 'media_processing' | 'virus_scanning' | 'voice_transcription' | 'template_sync' | 'generate_report';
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
  const result = await db.query(query, [hotelId, jobType, JSON.stringify(payload)]);
  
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
export async function processPendingJobs(): Promise<void> {
  const pgClient = await db.getClient();
  try {
    // 1. Fetch next queued job and lock it
    const fetchQuery = `
      SELECT * FROM background_jobs
      WHERE status = 'queued' 
        AND run_at <= CURRENT_TIMESTAMP 
        AND attempts < max_attempts
      ORDER BY created_at ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    `;
    const fetchRes = await pgClient.query(fetchQuery);

    if (fetchRes.rowCount === 0) {
      return; // No pending jobs
    }

    const job = fetchRes.rows[0] as BackgroundJob;

    // 2. Mark job as processing
    await pgClient.query(
      `UPDATE background_jobs 
       SET status = 'processing', attempts = attempts + 1, updated_at = CURRENT_TIMESTAMP 
       WHERE id = $1`,
      [job.id]
    );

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
      await db.query(
        "UPDATE background_jobs SET status = 'completed', updated_at = CURRENT_TIMESTAMP WHERE id = $1",
        [job.id]
      );
      logger.info({ jobId: job.id, jobType: job.job_type, hotelId: job.hotel_id }, 'Worker job completed successfully');
      
      // Trigger notification
      await notifyJobCompleted(job.hotel_id, job.job_type, job.id);
    } else {
      const isFinalAttempt = job.attempts + 1 >= job.max_attempts;
      const nextRunTime = new Date(Date.now() + 5000 * Math.pow(2, job.attempts)); // Exponential backoff

      await db.query(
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
    triggerJobsProcessor().catch(() => {});

  } catch (dbErr) {
    logger.error({ err: dbErr }, 'Worker DB Transaction Fail');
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
  await db.query(updateQuery, [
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
  const { conversationId, mediaUrl, fileName } = job.payload;
  if (!conversationId || !mediaUrl) {
    throw new Error('Invalid voice note transcription payload.');
  }

  // Call transcription wrapper
  const transcriptionText = await transcribeVoiceNote(mediaUrl, job.hotel_id);

  // Retrieve details of the guest conversation to construct final message bubble
  const convQuery = 'SELECT guest_id FROM conversations WHERE id = $1';
  const convRes = await db.query(convQuery, [conversationId]);
  if (convRes.rowCount === 0) throw new Error('Conversation not found for transcription insertion.');

  const guestId = convRes.rows[0].guest_id;
  const guestQuery = 'SELECT name FROM guests WHERE id = $1';
  const guestRes = await db.query(guestQuery, [guestId]);
  const guestName = guestRes.rows[0]?.name || 'Guest';

  // Save the voice note transcript as an inbound guest message
  await dbSaveMessage(
    conversationId,
    'guest',
    guestName,
    `[Voice Note Transcript]: ${transcriptionText}`,
    mediaUrl
  );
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
    const query = `
      UPDATE background_jobs
      SET status = 'queued',
          attempts = attempts + 1,
          error = 'Job timed out (stuck in processing for >15 minutes)',
          updated_at = CURRENT_TIMESTAMP
      WHERE status = 'processing'
        AND updated_at <= CURRENT_TIMESTAMP - INTERVAL '15 minutes'
    `;
    const result = await db.query(query);
    if (result.rowCount && result.rowCount > 0) {
      logger.info({ count: result.rowCount }, 'Background Worker: Recovered stuck jobs');
    }
  } catch (err: any) {
    logger.error({ err }, 'Background Worker failed to recover stuck jobs');
  }
}

export function startScheduler() {
  if (isSchedulerRunning) return;
  
  // Do not run scheduler on edge runtime
  if (process.env.NEXT_RUNTIME === 'edge') return;
  
  isSchedulerRunning = true;
  logger.info('Background Scheduler: Initializing database-backed transactional scheduler');

  // Initialize schedule table and tasks on startup
  initializeSchedulerTable().then(() => {
    // Run scheduler check immediately
    runScheduledTasks();

    // Run check loop every 30 seconds
    setInterval(async () => {
      try {
        await runScheduledTasks();
      } catch (err) {
        logger.error({ err }, 'Background Scheduler Loop Error');
      }
    }, 30 * 1000);
  }).catch((err) => {
    logger.error({ err }, 'Background Scheduler Init Failure');
  });
}

async function initializeSchedulerTable() {
  const client = await db.getClient();
  try {
    await client.query('BEGIN');
    
    // Create scheduled_tasks table
    await client.query(`
      CREATE TABLE IF NOT EXISTS scheduled_tasks (
        task_id VARCHAR(100) PRIMARY KEY,
        last_run_at TIMESTAMP WITH TIME ZONE,
        next_run_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
      )
    `);

    // Insert task entries
    await client.query(`
      INSERT INTO scheduled_tasks (task_id, next_run_at) VALUES 
      ('check_daily_reports', CURRENT_TIMESTAMP),
      ('recover_stuck_jobs', CURRENT_TIMESTAMP)
      ON CONFLICT (task_id) DO NOTHING
    `);

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function runScheduledTasks() {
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

