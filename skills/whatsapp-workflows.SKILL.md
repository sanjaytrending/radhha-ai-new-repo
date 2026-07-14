# WhatsApp Workflows Skill

## Trigger
Use when: Creating or modifying WhatsApp integration, message handling, templates, or webhooks.

## Architecture
- WhatsApp Cloud API integration in `src/lib/whatsapp/`
- Webhook receiver in API routes
- Pre-arrival messaging via Trigger.dev tasks
- Template management for approved message formats
- Cost tracking per message in `whatsapp_message_costs`

## Webhook Handler Pattern

```ts
export async function POST(request: NextRequest) {
  // Verify webhook signature (HMAC-SHA256)
  // Parse incoming message
  // Classify intent via AI gateway
  // Generate response via AI provider
  // Send response via WhatsApp API
  // Persist conversation to database
  // Log cost to whatsapp_message_costs
}
```

## Pre-Arrival Workflow (Trigger.dev)

```ts
import { task } from "@trigger.dev/sdk";

export const sendPreArrivalMessage = task({
  id: "send-pre-arrival-message",
  run: async (payload: { bookingId: string; templateName: string }) => {
    // Check guest language preference
    // Select WhatsApp template with variables
    // Send message via WhatsApp Cloud API
    // Log to conversations table
    // Schedule follow-up if needed
  },
});
```

## Validation Checklist
- [ ] Webhook HMAC signature verified
- [ ] Rate limits respected (WhatsApp Business API limits)
- [ ] Template approved before sending
- [ ] Message persisted to `conversations` table
- [ ] Cost logged to `whatsapp_message_costs`
- [ ] Error handling for delivery failures
- [ ] Media uploads sanitized before sending
- [ ] Pre-arrival tasks respect `opt_out` preferences
- [ ] RLS enforced on conversation queries

## References
- `src/lib/whatsapp/` — API, security, operations
- `src/trigger/preArrival.ts` — pre-arrival Trigger tasks
- `docs/webhooks.md` — webhook documentation
- `database_schema.md` — whatsapp_templates, whatsapp_accounts, whatsapp_message_costs
