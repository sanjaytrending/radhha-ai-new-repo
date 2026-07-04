import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/client';
import { getHotelConfig, saveMessage } from '@/lib/db';
import { runRadhaAgent } from '@/lib/ai/agent';
import { generateEmbedding } from '@/lib/rag/embed';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { z } from 'zod';

const testSchema = z.object({
  hotel_id: z.string().uuid(),
  guest_message: z.string().min(1, 'guest_message is required'),
  guest_name: z.string().optional().default('Test Guest'),
  conversation_id: z.string().uuid().optional(),
  include_rag: z.boolean().optional().default(true),
});

/**
 * POST /api/ai/test
 * Internal AI testing endpoint for debugging Radha AI agent.
 * Requires a valid admin session.
 */
export async function POST(req: NextRequest) {
  try {
    // Verify authenticated session
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Early check: warn if API keys are not configured
    const geminiKey = process.env.GEMINI_API_KEY;
    const openaiKey = process.env.OPENAI_API_KEY;
    if (!geminiKey && !openaiKey) {
      return NextResponse.json({
        success: false,
        error: 'No AI provider API keys configured. Please set GEMINI_API_KEY or OPENAI_API_KEY in your environment variables.',
        hint: 'Set GEMINI_API_KEY in your .env.local file. Get a free key at https://aistudio.google.com/app/apikey'
      }, { status: 503 });
    }

    const body = await req.json().catch(() => ({}));
    const validation = testSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({
        error: 'Validation failed',
        details: validation.error.flatten().fieldErrors
      }, { status: 400 });
    }

    const { hotel_id, guest_message, guest_name, conversation_id, include_rag } = validation.data;

    // Verify hotel exists
    const hotel = await getHotelConfig(hotel_id);
    if (!hotel) {
      return NextResponse.json({ error: 'Hotel not found' }, { status: 404 });
    }

    // Get or create a test conversation
    let convId = conversation_id;

    if (!convId) {
      // Create or get a test guest
      const guestRes = await db.tenantQuery(
        hotel_id,
        'SELECT id FROM guests WHERE hotel_id = $1 AND phone = $2 LIMIT 1',
        [hotel_id, 'test-guest-ai-debug']
      );

      let guestId: string;
      if (guestRes.rowCount && guestRes.rowCount > 0) {
        guestId = guestRes.rows[0].id;
      } else {
        const newGuest = await db.tenantQuery(
          hotel_id,
          'INSERT INTO guests (hotel_id, name, phone) VALUES ($1, $2, $3) RETURNING id',
          [hotel_id, guest_name, 'test-guest-ai-debug']
        );
        guestId = newGuest.rows[0].id;
      }

      // Create conversation
      const convRes = await db.tenantQuery(
        hotel_id,
        `INSERT INTO conversations (hotel_id, guest_id, platform, status, responder_mode)
         VALUES ($1, $2, 'webchat', 'active', 'ai') RETURNING *`,
        [hotel_id, guestId]
      );
      convId = convRes.rows[0].id;
    }

    // Use non-null assertion: convId is always assigned by this point
    const safeConvId: string = convId!;

    // Save the test message
    const savedMessage = await saveMessage(
      safeConvId,
      'guest',
      guest_name,
      guest_message,
      null,
      { source: 'ai_test_interface' }
    );

    // Fetch conversation
    const convRes = await db.tenantQuery(
      hotel_id,
      'SELECT * FROM conversations WHERE id = $1',
      [convId]
    );
    if (!convRes.rowCount || convRes.rowCount === 0) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }
    const conversation = convRes.rows[0];

    // Retrieve RAG context if requested
    let ragContext = '';
    let ragResults: any[] = [];
    let ragTiming = 0;

    if (include_rag) {
      try {
        const ragStart = Date.now();
        const provider = hotel.model_config.provider || 'gemini';
        let embedProvider = provider;
        let embedModel = 'gemini-embedding-001';
        let apiKey = geminiKey;

        if (provider === 'xai' || provider === 'groq' || provider === 'grok') {
          if (geminiKey) {
            embedProvider = 'gemini';
            embedModel = 'gemini-embedding-001';
            apiKey = geminiKey;
          } else {
            embedProvider = 'openai';
            embedModel = 'text-embedding-3-small';
            apiKey = openaiKey;
          }
        } else if (provider === 'openai') {
          embedProvider = 'openai';
          embedModel = 'text-embedding-3-small';
          apiKey = openaiKey;
        }

        if (apiKey) {
          const embedRes = await generateEmbedding(embedProvider, embedModel, apiKey, guest_message);
          const searchQuery = `
            SELECT e.content, (1 - (e.embedding <=> $1::vector)) AS score, e.document_name, e.chunk_index
            FROM embeddings e
            JOIN knowledge_documents d ON e.document_id = d.id
            WHERE e.hotel_id = $2
              AND d.is_active = TRUE
              AND (1 - (e.embedding <=> $1::vector)) >= 0.65
            ORDER BY score DESC
            LIMIT 5
          `;
          const searchRes = await db.tenantQuery(hotel_id, searchQuery, [JSON.stringify(embedRes.embedding), hotel_id]);
          ragContext = searchRes.rows.map(r => r.content).join('\n\n');
          ragResults = searchRes.rows.map(r => ({
            content_preview: r.content.substring(0, 200),
            score: r.score,
            document_name: r.document_name,
            chunk_index: r.chunk_index,
          }));
          ragTiming = Date.now() - ragStart;
        }
      } catch (err: any) {
        ragContext = '';
        ragResults = [];
        console.error('[AI Test RAG Error]:', err.message);
      }
    }

    // Run the AI agent
    const aiStart = Date.now();
    const agentResult = await runRadhaAgent(
      { hotel, conversation, guestName: guest_name },
      guest_message,
      ragContext
    );
    const aiLatency = Date.now() - aiStart;

    // Execute tool calls if any
    const toolResults: any[] = [];
    if (agentResult.toolCalls && agentResult.toolCalls.length > 0) {
      const { executeAITool } = await import('@/lib/ai/tool-executor');
      const safeConvId: string = convId!;
      for (const tc of agentResult.toolCalls) {
        const toolStart = Date.now();
        try {
          const toolResult = await executeAITool(hotel_id, safeConvId, tc.name, tc.arguments);
          toolResults.push({
            tool_name: tc.name,
            arguments: tc.arguments,
            success: toolResult.success,
            result: toolResult.result,
            error: toolResult.error,
            latency_ms: Date.now() - toolStart,
          });
        } catch (err: any) {
          toolResults.push({
            tool_name: tc.name,
            arguments: tc.arguments,
            success: false,
            error: err.message,
            latency_ms: Date.now() - toolStart,
          });
        }
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        conversation_id: convId,
        guest_message: {
          text: guest_message,
          saved_message_id: savedMessage.id,
        },
        rag: {
          enabled: include_rag,
          context_length: ragContext.length,
          chunks_found: ragResults.length,
          chunks: ragResults,
          retrieval_time_ms: ragTiming,
        },
        ai_response: {
          text: agentResult.text,
          latency_ms: aiLatency,
          token_usage: {
            // Token usage is logged in the agent but not returned directly
            approximate: Math.ceil(agentResult.text.length / 4),
          },
        },
        tool_calls: toolResults.length > 0 ? toolResults : undefined,
        hotel_config: {
          provider: hotel.model_config.provider,
          model: hotel.model_config.model,
        },
      },
    });
  } catch (error: any) {
    console.error('[AI Test Route Error]:', error);
    return NextResponse.json({
      success: false,
      error: error.message || 'Internal Server Error',
      stack: process.env.NODE_ENV === 'development' ? error.stack : undefined,
    }, { status: 500 });
  }
}
