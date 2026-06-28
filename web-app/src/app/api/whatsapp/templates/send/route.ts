import { NextResponse } from 'next/server';
import { db } from '@/lib/db/client';
import { sendWhatsAppMessage } from '@/lib/whatsapp/api';

/**
 * POST: Sends a pre-approved WhatsApp template message to a guest.
 * Bypasses the Meta 24-hour conversation window restriction.
 */
export async function POST(req: Request) {
  try {
    const {
      hotel_id,
      conversation_id,
      template_name,
      template_language,
      template_components,
    } = await req.json();

    if (!hotel_id || !conversation_id || !template_name) {
      return NextResponse.json(
        { error: 'Bad Request: Missing hotel_id, conversation_id, or template_name' },
        { status: 400 }
      );
    }

    // Resolve guest's phone number
    const query = `
      SELECT c.platform, g.phone 
      FROM conversations c 
      JOIN guests g ON c.guest_id = g.id 
      WHERE c.id = $1 AND c.hotel_id = $2
    `;
    const res = await db.tenantQuery(hotel_id, query, [conversation_id, hotel_id]);

    if (res.rowCount === 0) {
      return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 });
    }

    const { platform, phone } = res.rows[0];

    if (platform !== 'whatsapp') {
      return NextResponse.json(
        { error: 'Bad Request: Conversation is not a WhatsApp platform chat.' },
        { status: 400 }
      );
    }

    if (!phone) {
      return NextResponse.json(
        { error: 'Bad Request: Guest E.164 phone details are missing.' },
        { status: 400 }
      );
    }

    console.log(`[Template Send] Dispatching template "${template_name}" to ${phone}...`);

    const result = await sendWhatsAppMessage(
      hotel_id,
      conversation_id,
      phone,
      {
        type: 'template',
        templateName: template_name,
        templateLanguage: template_language || 'en_US',
        templateComponents: template_components || [],
      }
    );

    return NextResponse.json({
      success: true,
      message_id: result.messageId,
      cost: result.cost,
    });

  } catch (error: any) {
    console.error('[Template Send API Error]:', error);
    return NextResponse.json(
      { error: error.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}
