import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/client';
import bcrypt from 'bcryptjs';
import { randomUUID, createHash } from 'crypto';
import { validateUploadSecurity, scrubPIIAndSecrets } from '@/lib/rag/sanitizer';
import { parseDocument } from '@/lib/rag/parser';
import { chunkText } from '@/lib/rag/chunker';
import { generateEmbedding } from '@/lib/rag/embed';
import { uploadMediaToSupabase } from '@/lib/supabase/client';
import { rateLimiter } from '@/lib/security/rate-limiter';
import { logSecurityEvent } from '@/lib/security/audit';
import { enqueueBackgroundJob } from '@/lib/jobs/worker';
import { createEmailLogEntry } from '@/lib/email/email';

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for') || '127.0.0.1';

  // Rate Limiting: 3 requests per hour per IP
  const rateLimit = await rateLimiter.isRateLimited(`onboarding_ip:${ip}`, 3, 3600, null, ip);
  if (rateLimit.limited) {
    logSecurityEvent(
      null,
      null,
      'rate_limit_violation',
      'medium',
      ip,
      { attempt: 'onboarding', ip }
    );
    return NextResponse.json({ error: 'Too many onboarding attempts. Please try again later.' }, { status: 429 });
  }

  const client = await db.getClient();

  try {
    const formData = await req.formData();
    const rawData = formData.get('onboarding_data');
    if (!rawData || typeof rawData !== 'string') {
      return NextResponse.json({ error: 'Missing onboarding_data' }, { status: 400 });
    }

    const data = JSON.parse(rawData);

    // Validate required fields
    const { hotel_name, admin_name, admin_email, admin_password, room_types = [], staff = [] } = data;

    // Validate invite code if configured
    const inviteCodeEnv = process.env.ONBOARDING_INVITE_CODE;
    if (inviteCodeEnv && inviteCodeEnv.trim()) {
      const providedInviteCode = data.invite_code;
      if (!providedInviteCode || providedInviteCode.trim() !== inviteCodeEnv.trim()) {
        logSecurityEvent(
          null,
          null,
          'api_abuse_detected',
          'high',
          ip,
          { attempt: 'onboarding', reason: 'Invalid or missing invite code', provided_code: providedInviteCode }
        );
        return NextResponse.json({ error: 'Invalid or missing invite code.' }, { status: 403 });
      }
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!admin_email?.trim() || !emailRegex.test(admin_email.trim())) {
      logSecurityEvent(
        null,
        null,
        'api_abuse_detected',
        'low',
        ip,
        { attempt: 'onboarding', reason: 'Invalid email format', email: admin_email }
      );
      return NextResponse.json({ error: 'Invalid email address format.' }, { status: 400 });
    }

    // Validate hotel name length
    if (!hotel_name?.trim() || hotel_name.trim().length < 3 || hotel_name.trim().length > 100) {
      logSecurityEvent(
        null,
        null,
        'api_abuse_detected',
        'low',
        ip,
        { attempt: 'onboarding', reason: 'Invalid hotel name length', hotel_name }
      );
      return NextResponse.json({ error: 'Hotel name must be between 3 and 100 characters.' }, { status: 400 });
    }

    if (!admin_password || admin_password.length < 8) return NextResponse.json({ error: 'Password must be at least 8 characters' }, { status: 400 });

    // Check for duplicate email
    const existingUser = await client.query('SELECT id FROM users WHERE email = $1', [admin_email.toLowerCase().trim()]);
    if (existingUser.rowCount && existingUser.rowCount > 0) {
      return NextResponse.json({ error: 'An account with this email already exists.' }, { status: 409 });
    }

    await client.query('BEGIN');

    // Get uploaded files early (needed for dashboard_config feature flags before processing)
    const files = formData.getAll('knowledge_files');

    // 1. Create hotel
    const hotelSettings = {
      primary_color: data.primary_color || '#6366f1',
      ai_persona_name: data.ai_persona_name || 'Radha',
      welcome_message: data.welcome_message || 'Hello! How can I help you today?',
      hotel_phone: data.hotel_phone || null,
      hotel_email: data.hotel_email || null,
    };

    const hotelRes = await client.query(
      `INSERT INTO hotels (name, address, settings, model_config, created_at)
       VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
       RETURNING id`,
      [
        hotel_name.trim(),
        data.hotel_address?.trim() || null,
        JSON.stringify(hotelSettings),
        JSON.stringify({ provider: 'gemini', model: 'gemini-2.0-flash' }),
      ]
    );
    const hotelId = hotelRes.rows[0].id;

    // Set hotel_id context BEFORE any other inserts so RLS policies are satisfied
    await client.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId]);

    // 2. Create admin user
    const passwordHash = await bcrypt.hash(admin_password, 12);
    const adminRes = await client.query(
      `INSERT INTO users (email, password_hash, role, hotel_id, name, created_at)
       VALUES ($1, $2, 'Hotel Admin', $3, $4, CURRENT_TIMESTAMP)
       RETURNING id`,
      [admin_email.toLowerCase().trim(), passwordHash, hotelId, admin_name?.trim() || admin_email]
    );
    const adminId = adminRes.rows[0].id;

    // Set user_id context now that the admin user exists
    await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [adminId]);

    // Store admin name in hotel settings as well for dashboard display
    await client.query(
      `UPDATE hotels SET settings = settings || $1 WHERE id = $2`,
      [JSON.stringify({ admin_name: admin_name?.trim() || admin_email }), hotelId]
    );

    // 3. Create staff record for admin
    await client.query(
      `INSERT INTO staff (user_id, hotel_id, status, active_conversation_count, created_at)
       VALUES ($1, $2, 'offline', 0, CURRENT_TIMESTAMP)
       ON CONFLICT (user_id) DO NOTHING`,
      [adminId, hotelId]
    );

    // 4. Create room types
    for (const rt of room_types) {
      if (!rt.name?.trim()) continue;
      await client.query(
        `INSERT INTO room_types (hotel_id, name, capacity, base_price)
         VALUES ($1, $2, $3, $4)`,
        [hotelId, rt.name.trim(), rt.capacity || 2, rt.base_price || 2000]
      );
    }

    // 5. Set up WhatsApp account if provided
    if (data.whatsapp_phone_number_id?.trim()) {
      await client.query(
        `INSERT INTO whatsapp_accounts (hotel_id, phone_number_id, waba_id, phone_number, verify_token, is_active, created_at)
         VALUES ($1, $2, $3, $4, $5, true, CURRENT_TIMESTAMP)
         ON CONFLICT (phone_number_id) DO NOTHING`,
        [
          hotelId,
          data.whatsapp_phone_number_id.trim(),
          data.whatsapp_waba_id?.trim() || '',
          data.whatsapp_phone_number_id.trim(),
          data.whatsapp_verify_token?.trim() || randomUUID(),
        ]
      );
    }

    // 6. Create additional staff accounts (send invite emails via password setup tokens)
    const staffInvites: Array<{ email: string; name: string; setupUrl: string }> = [];
    const appUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000';

    for (const staffMember of staff) {
      if (!staffMember.email?.trim()) continue;
      const existingStaff = await client.query('SELECT id FROM users WHERE email = $1', [staffMember.email.toLowerCase().trim()]);
      if (existingStaff.rowCount && existingStaff.rowCount > 0) continue;

      // Create with an unguessable/locked temporary password hash (they must use reset-password setup link)
      const lockedPassword = await bcrypt.hash(`LOCKED_STAFF_INVITE_${randomUUID()}`, 12);
      const staffUserRes = await client.query(
        `INSERT INTO users (email, password_hash, role, hotel_id, created_at)
         VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
         RETURNING id`,
        [staffMember.email.toLowerCase().trim(), lockedPassword, staffMember.role || 'Receptionist', hotelId]
      );
      const staffUserId = staffUserRes.rows[0].id;

      await client.query(
        `INSERT INTO staff (user_id, hotel_id, status, active_conversation_count, created_at)
         VALUES ($1, $2, 'offline', 0, CURRENT_TIMESTAMP)
         ON CONFLICT (user_id) DO NOTHING`,
        [staffUserId, hotelId]
      );

      // Generate a secure single-use invitation token (stored in password_reset_tokens)
      const rawToken = randomUUID();
      const tokenHash = createHash('sha256').update(rawToken).digest('hex');
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

      await client.query(
        `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, $3)`,
        [staffUserId, tokenHash, expiresAt]
      );

      const setupUrl = `${appUrl}/reset-password?token=${rawToken}`;
      staffInvites.push({
        email: staffMember.email.toLowerCase().trim(),
        name: staffMember.name || staffMember.email.split('@')[0],
        setupUrl
      });
    }

    // 7. Create trial subscription record
    const trialEndsAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000); // 14-day trial
    await client.query(
      `INSERT INTO subscriptions (hotel_id, plan_type, status, trial_ends_at, current_period_start, current_period_end)
       VALUES ($1, 'trial', 'active', $2, CURRENT_TIMESTAMP, $3)`,
      [hotelId, trialEndsAt, trialEndsAt]
    );

    // 8. Create default dashboard configuration
    await client.query(
      `INSERT INTO dashboard_config (hotel_id, config)
       VALUES ($1, $2)`,
      [
        hotelId,
        JSON.stringify({
          primary_color: data.primary_color || '#6366f1',
          ai_persona_name: data.ai_persona_name || 'Radha',
          welcome_message: data.welcome_message || 'Hello! How can I help you today?',
          default_view: 'overview',
          features: {
            whatsapp: !!(data.whatsapp_phone_number_id),
            knowledge_base: files && files.length > 0,
            analytics: true,
            bookings: true,
            staff_management: true
          }
        })
      ]
    );

    // 9. Process uploaded knowledge files
    if (files && files.length > 0) {
      const provider = 'gemini'; // default onboarding model provider
      const embedModel = 'text-embedding-004';
      const apiKey = process.env.GEMINI_API_KEY;

      if (apiKey) {
        for (const fileItem of files) {
          if (!fileItem || typeof fileItem === 'string') continue;
          const file = fileItem as File;
          try {
            const arrayBuffer = await file.arrayBuffer();
            const buffer = Buffer.from(arrayBuffer);

            // Validate security
            validateUploadSecurity(buffer, file.type, file.name);

            // Parse document text content
            const rawText = await parseDocument(buffer, file.type, file.name);
            const sanitizedText = scrubPIIAndSecrets(rawText);
            const chunks = chunkText(sanitizedText, 1000, 200);

            if (chunks.length > 0) {
              let fileUrl = '';
              try {
                const fileSavePath = `hotels/${hotelId}/documents/1_${file.name}`;
                const { publicUrl } = await uploadMediaToSupabase('documents', fileSavePath, buffer, file.type);
                fileUrl = publicUrl;
              } catch (supaErr) {
                console.warn('[Supabase Upload Warning during onboarding]:', supaErr);
                fileUrl = `/uploads/${hotelId}/${file.name}`;
              }

              // Insert document
              const docInsertRes = await client.query(
                `INSERT INTO knowledge_documents (hotel_id, title, content, type, file_url, version, is_active, uploaded_by)
                 VALUES ($1, $2, $3, $4, $5, 1, TRUE, $6)
                 RETURNING id`,
                [hotelId, file.name, sanitizedText, 'pdf', fileUrl, adminId]
              );
              const documentId = docInsertRes.rows[0].id;

              // Generate and save embeddings
              for (let i = 0; i < chunks.length; i++) {
                const chunkText = chunks[i];
                try {
                  const embedRes = await generateEmbedding(provider, embedModel, apiKey, chunkText);
                  await client.query(
                    `INSERT INTO embeddings (
                      hotel_id, document_id, document_name, chunk_index, content, embedding, source_type, uploaded_by, version
                    ) VALUES ($1, $2, $3, $4, $5, $6::vector, $7, $8, 1)`,
                    [
                      hotelId,
                      documentId,
                      file.name,
                      i,
                      chunkText,
                      JSON.stringify(embedRes.embedding),
                      'pdf',
                      adminId
                    ]
                  );
                } catch (embErr) {
                  console.error(`[Embedding Generation Failed during onboarding chunk ${i}]:`, embErr);
                }
              }
            }
          } catch (fileErr) {
            console.error(`[Error processing file ${file.name} during onboarding]:`, fileErr);
          }
        }
      } else {
        console.warn('[Onboarding Knowledge Base] GEMINI_API_KEY is not configured. Skipping knowledge document processing.');
      }
    }

    await client.query('COMMIT');

    // Queue welcome email for the newly onboarded admin
    const dashboardUrl = `${appUrl}/dashboard`;
    const welcomeSubject = `Welcome to Radha AI! — ${hotel_name}`;
    const welcomeLogId = await createEmailLogEntry(hotelId, admin_email, welcomeSubject);

    await enqueueBackgroundJob(hotelId, 'send_email', {
      emailType: 'welcome',
      recipient: admin_email,
      payload: {
        name: admin_name || admin_email,
        hotelName: hotel_name,
        dashboardUrl
      },
      logId: welcomeLogId
    }).catch((jobErr) => {
      console.error('[Queue Onboarding Welcome Email Error]:', jobErr);
    });

    // Queue staff invitation emails for each invited staff member
    for (const invite of staffInvites) {
      const inviteSubject = `Invitation to Join ${hotel_name} Staff Team`;
      const inviteLogId = await createEmailLogEntry(hotelId, invite.email, inviteSubject);

      await enqueueBackgroundJob(hotelId, 'send_email', {
        emailType: 'invitation',
        recipient: invite.email,
        payload: {
          name: invite.name,
          hotelName: hotel_name,
          setupUrl: invite.setupUrl
        },
        logId: inviteLogId
      }).catch((jobErr) => {
        console.error(`[Queue Staff Invitation Email Error for ${invite.email}]:`, jobErr);
      });
    }

    return NextResponse.json({
      success: true,
      hotel_id: hotelId,
      message: 'Hotel onboarding completed successfully. Please sign in with your admin credentials.',
    });

  } catch (err: any) {
    await client.query('ROLLBACK').catch(() => { });
    console.error('[API /onboarding] Error:', err);

    if (err.code === '23505') {
      return NextResponse.json({ error: 'This email address is already registered.' }, { status: 409 });
    }

    return NextResponse.json({
      error: err.message || 'Onboarding failed. Please check your details and try again.',
    }, { status: 500 });
  } finally {
    client.release();
  }
}
