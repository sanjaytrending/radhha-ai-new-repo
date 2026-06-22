import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/client';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { validateUploadSecurity, scrubPIIAndSecrets } from '@/lib/rag/sanitizer';
import { parseDocument } from '@/lib/rag/parser';
import { chunkText } from '@/lib/rag/chunker';
import { generateEmbedding } from '@/lib/rag/embed';
import { uploadMediaToSupabase } from '@/lib/supabase/client';

export async function POST(req: NextRequest) {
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
    if (!hotel_name?.trim()) return NextResponse.json({ error: 'Hotel name is required' }, { status: 400 });
    if (!admin_email?.trim()) return NextResponse.json({ error: 'Admin email is required' }, { status: 400 });
    if (!admin_password || admin_password.length < 8) return NextResponse.json({ error: 'Password must be at least 8 characters' }, { status: 400 });

    // Check for duplicate email
    const existingUser = await client.query('SELECT id FROM users WHERE email = $1', [admin_email.toLowerCase().trim()]);
    if (existingUser.rowCount && existingUser.rowCount > 0) {
      return NextResponse.json({ error: 'An account with this email already exists.' }, { status: 409 });
    }

    await client.query('BEGIN');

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

    // 2. Create admin user
    const passwordHash = await bcrypt.hash(admin_password, 12);
    const adminRes = await client.query(
      `INSERT INTO users (email, password_hash, role, hotel_id, created_at)
       VALUES ($1, $2, 'Hotel Admin', $3, CURRENT_TIMESTAMP)
       RETURNING id`,
      [admin_email.toLowerCase().trim(), passwordHash, hotelId]
    );
    const adminId = adminRes.rows[0].id;

    // Set transaction-level context variables for RLS / auditing
    await client.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId]);
    await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [adminId]);

    // Update admin name (if users table has a name field; otherwise store in settings)
    // Since users table doesn't have a name field, store in settings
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
          data.whatsapp_verify_token?.trim() || uuidv4(),
        ]
      );
    }

    // 6. Create additional staff accounts (send invite emails)
    for (const staffMember of staff) {
      if (!staffMember.email?.trim()) continue;
      const existingStaff = await client.query('SELECT id FROM users WHERE email = $1', [staffMember.email.toLowerCase().trim()]);
      if (existingStaff.rowCount && existingStaff.rowCount > 0) continue;

      // Create with a temporary password (they'll reset via email)
      const tempPassword = await bcrypt.hash(uuidv4(), 10);
      const staffUserRes = await client.query(
        `INSERT INTO users (email, password_hash, role, hotel_id, created_at)
         VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
         RETURNING id`,
        [staffMember.email.toLowerCase().trim(), tempPassword, staffMember.role || 'Receptionist', hotelId]
      );

      await client.query(
        `INSERT INTO staff (user_id, hotel_id, status, active_conversation_count, created_at)
         VALUES ($1, $2, 'offline', 0, CURRENT_TIMESTAMP)
         ON CONFLICT (user_id) DO NOTHING`,
        [staffUserRes.rows[0].id, hotelId]
      );
    }

    // 7. Process uploaded knowledge files
    const files = formData.getAll('knowledge_files');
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

    return NextResponse.json({
      success: true,
      hotel_id: hotelId,
      message: 'Hotel onboarding completed successfully. Please sign in with your admin credentials.',
    });

  } catch (err: any) {
    await client.query('ROLLBACK').catch(() => {});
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
