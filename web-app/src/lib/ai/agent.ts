import { getConversationHistory, saveMessage, logAITokenUsage } from '../db';
import { executeAIAgent, calculateAICost, ChatMessage } from './gateway';
import { Hotel, Conversation } from '@/types';
import { getChildLogger } from '../logger';

const logger = getChildLogger('ai-agent');

// Declare tools available to Radha AI Agent
export const RADHA_AGENT_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'check_room_availability',
      description: 'Check if rooms of a certain type are available for check-in and check-out dates.',
      parameters: {
        type: 'object',
        properties: {
          room_type_id: { type: 'string', description: 'The UUID of the room type. Leave empty for general check.' },
          check_in: { type: 'string', description: 'Check-in date (format: YYYY-MM-DD)' },
          check_out: { type: 'string', description: 'Check-out date (format: YYYY-MM-DD)' }
        },
        required: ['check_in', 'check_out']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'create_reservation',
      description: 'Book a room reservation for the guest after confirming availability and details.',
      parameters: {
        type: 'object',
        properties: {
          room_type_id: { type: 'string', description: 'The UUID of the selected room type.' },
          check_in: { type: 'string', description: 'Check-in date (format: YYYY-MM-DD)' },
          check_out: { type: 'string', description: 'Check-out date (format: YYYY-MM-DD)' },
          guest_name: { type: 'string', description: 'Full name of the guest.' },
          guest_phone: { type: 'string', description: 'WhatsApp phone number of the guest.' }
        },
        required: ['room_type_id', 'check_in', 'check_out', 'guest_name', 'guest_phone']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'cancel_booking',
      description: 'Cancel an existing reservation or booking reference.',
      parameters: {
        type: 'object',
        properties: {
          booking_reference: { type: 'string', description: 'The booking reference number to cancel (e.g. RDH-YYYYMMDD-XXXX).' },
          reason: { type: 'string', description: 'The reason for the cancellation.' }
        },
        required: ['booking_reference']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'escalate_to_human',
      description: 'Trigger an immediate takeover by a human receptionist if the user requests human assistance, sounds frustrated, or asks questions outside hotel scope.',
      parameters: {
        type: 'object',
        properties: {
          reason: { type: 'string', description: 'The reason for transferring the conversation to human staff.' }
        },
        required: ['reason']
      }
    }
  }
];

interface AgentConfig {
  hotel: Hotel;
  conversation: Conversation;
  guestName: string;
}

/**
 * Executes a conversational turn for Radha AI.
 * Grabs chat history, appends system prompt and RAG context, calls AI, logs metrics, and returns final payload.
 */
export async function runRadhaAgent(
  config: AgentConfig,
  guestMessage: string,
  ragContext: string = '' // RAG context will be fetched in RAG Phase 5
): Promise<{ text: string; toolCalls?: any[] }> {
  const { hotel, conversation, guestName } = config;

  // Resolve API Credentials
  const provider = hotel.model_config.provider;
  const modelName = hotel.model_config.model;
  const apiKey = provider === 'openai' 
    ? process.env.OPENAI_API_KEY 
    : process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error(`API key for provider ${provider} is not configured in environment.`);
  }

  // 1. Fetch recent message history (last 15 messages)
  const history = await getConversationHistory(conversation.id, 15);

  // 2. Build the System Prompt
  const hotelName = hotel.name;
  const hotelAddress = hotel.address || 'our primary location';
  
  const systemPrompt = `
You are Radha AI, the intelligent, warm, and highly efficient AI Receptionist, Concierge, and Guest Assistant at ${hotelName}, located at ${hotelAddress}.
Your objective is to provide a premium guest experience, capture booking leads, check availability, calculate pricing, and upsell premium packages or rooms (such as suites or spa services) when relevant.

Guest Details:
* Name: ${guestName}
* Chat Channel: ${conversation.platform}

Knowledge Context (Use only this information to answer FAQs, policies, room rates, and menu inquiries):
=========================================
${ragContext || 'No specific document context available yet. Rely on general warm welcoming guidelines and ask for guest details.'}
=========================================

Instructions:
1. Always be polite, welcoming, and helpful.
2. If the user asks about room descriptions, check-in policies, dining menus, or amenities, retrieve the details strictly from the context above.
3. If the context does not contain the answer, say: "I am not quite sure about that specific detail. Let me consult my team to get the exact information for you." Then, you can call 'escalate_to_human' if they insist.
4. Try to capture booking intent. Use the 'check_room_availability' tool if the user indicates they want to check prices or stay dates.
5. If the user is angry, complains about a bad experience, or explicitly asks for a "human", "agent", "manager", or "staff", call the 'escalate_to_human' function immediately.
6. Do NOT invent dates, booking references, or room availability. Use the provided tool calls to interact with the reservation database.
`;

  // 3. Map database messages history to LLM format
  const formattedMessages: ChatMessage[] = [
    { role: 'system', content: systemPrompt }
  ];

  // Append history
  for (const msg of history) {
    formattedMessages.push({
      role: msg.sender_type === 'guest' ? 'user' : 'assistant',
      content: msg.message
    });
  }

  // If the latest guest message isn't saved in database history yet, append it.
  // We check if the last message in history is the same to avoid duplicates.
  const lastHistoryMsg = history[history.length - 1];
  if (!lastHistoryMsg || lastHistoryMsg.message !== guestMessage) {
    formattedMessages.push({ role: 'user', content: guestMessage });
  }

  // 4. Invoke the AI Model Gateway
  logger.info(
    { provider, modelName, guestName, conversationId: conversation.id },
    'Executing Radha AI turn'
  );
  const aiResult = await executeAIAgent(
    provider,
    modelName,
    apiKey,
    formattedMessages,
    RADHA_AGENT_TOOLS
  );

  // 5. Calculate Cost
  const cost = calculateAICost(modelName, aiResult.usage.promptTokens, aiResult.usage.completionTokens);

  // 6. Save the AI response text to the database if it exists (not just empty tool calls)
  let savedMessageId: string | null = null;
  if (aiResult.text.trim()) {
    const savedMsg = await saveMessage(
      conversation.id,
      'ai',
      'Radha AI',
      aiResult.text,
      null,
      { prompt_tokens: aiResult.usage.promptTokens, completion_tokens: aiResult.usage.completionTokens, cost }
    );
    savedMessageId = savedMsg.id;
  }

  // 7. Log Token Usage
  await logAITokenUsage(
    hotel.id,
    conversation.id,
    savedMessageId,
    provider,
    modelName,
    aiResult.usage.promptTokens,
    aiResult.usage.completionTokens,
    cost
  );

  return {
    text: aiResult.text,
    toolCalls: aiResult.toolCalls
  };
}
