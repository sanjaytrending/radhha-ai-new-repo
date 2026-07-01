import { task, logger } from "@trigger.dev/sdk/v3";
import { db } from "@/lib/db/client";
import { executeAIAgent } from "@/lib/ai/gateway";
import { getHotelConfig } from "@/lib/db";

export const autoRenameConversationTask = task({
  id: "auto-rename-conversation",
  retry: {
    maxAttempts: 3,
    factor: 2,
    minTimeoutInMs: 1000,
    maxTimeoutInMs: 10000,
  },
  run: async (payload: {
    conversationId: string;
    hotelId: string;
  }) => {
    logger.log("Starting auto-rename conversation background task", { payload });

    const pgClient = await db.getClient();
    try {
      // 1. Fetch conversation messages
      const msgRes = await pgClient.query(
        "SELECT message, sender_type FROM messages WHERE conversation_id = $1 ORDER BY timestamp ASC LIMIT 5",
        [payload.conversationId]
      );
      if (msgRes.rowCount === 0) {
        logger.warn("No messages found in conversation to rename", { conversationId: payload.conversationId });
        return;
      }

      // Format message thread
      const thread = msgRes.rows.map(r => `${r.sender_type === 'guest' ? 'Guest' : 'Staff'}: ${r.message}`).join('\n');

      // 2. Fetch hotel model settings
      const hotel = await getHotelConfig(payload.hotelId);
      if (!hotel) throw new Error("Hotel configuration not found");

      const provider = hotel.model_config.provider;
      const model = hotel.model_config.model;
      const apiKey = provider === 'openai' ? process.env.OPENAI_API_KEY : process.env.GEMINI_API_KEY;
      if (!apiKey) throw new Error("AI provider API key not configured");

      const systemPrompt = "You are a helpful assistant. Summarize the user's intent from the given message log into a short 3 to 5 word topic title. Do not wrap in quotes or add comments. Respond ONLY with the title.";
      const messages = [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `Message Thread:\n${thread}` }
      ];

      // Call LLM gateway
      const response = await executeAIAgent(provider, model, apiKey, messages as any);
      let title = response.text.trim();
      
      // Cleanup quotes
      title = title.replace(/^["']|["']$/g, '');
      if (title.length > 50) {
        title = title.substring(0, 47) + "...";
      }

      logger.info(`Generated conversation title: "${title}"`);

      // 3. Update conversation title
      await pgClient.query(
        "UPDATE conversations SET title = $1 WHERE id = $2 AND hotel_id = $3",
        [title, payload.conversationId, payload.hotelId]
      );

    } catch (err: any) {
      logger.error("Auto-rename conversation task failed", { error: err.message });
      throw err;
    } finally {
      pgClient.release();
    }
  }
});
