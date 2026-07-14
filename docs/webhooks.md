# Radha AI — Webhook & Partner Integration Guide

## Authentication

All webhooks are authenticated via a shared secret. Include the secret in the `X-Webhook-Signature` header.

The signature is HMAC-SHA256 of the raw request body using the shared secret.

```typescript
const crypto = require('crypto');
const signature = crypto
  .createHmac('sha256', YOUR_WEBHOOK_SECRET)
  .update(JSON.stringify(body))
  .digest('hex');
```

## Webhook Events

### `new_message`

Triggered when a new message is sent in a conversation.

**Payload:**
```json
{
  "event": "new_message",
  "hotel_id": "uuid",
  "data": {
    "conversation_id": "uuid",
    "message_id": "uuid",
    "sender_type": "guest|staff|ai",
    "message": "string",
    "timestamp": "ISO8601"
  }
}
```

### `booking_created`

Triggered when a new booking is created (via channel manager, dashboard, or API).

**Payload:**
```json
{
  "event": "booking_created",
  "hotel_id": "uuid",
  "data": {
    "booking_id": "uuid",
    "booking_reference": "string",
    "guest_name": "string",
    "check_in": "YYYY-MM-DD",
    "check_out": "YYYY-MM-DD",
    "room_type": "string",
    "total_amount": "number",
    "source": "ota|direct|whatsapp"
  }
}
```

### `conversation_escalated`

Triggered when an AI conversation is escalated to a human staff member.

**Payload:**
```json
{
  "event": "conversation_escalated",
  "hotel_id": "uuid",
  "data": {
    "conversation_id": "uuid",
    "guest_name": "string",
    "escalation_reason": "string",
    "ai_transcript_summary": "string"
  }
}
```

### `channel_sync_completed`

Triggered when a channel manager sync completes.

**Payload:**
```json
{
  "event": "channel_sync_completed",
  "hotel_id": "uuid",
  "data": {
    "channel": "bookingcom|expedia|airbnb",
    "action": "availability|rates|bookings",
    "status": "success|partial|failed",
    "items_synced": "number",
    "errors": ["string"]
  }
}
```

### `security_alert`

Triggered when a security event is detected.

**Payload:**
```json
{
  "event": "security_alert",
  "hotel_id": "uuid",
  "data": {
    "alert_type": "rate_limit_violation|suspicious_login|webhook_attack",
    "severity": "low|medium|high|critical",
    "ip_address": "string",
    "details": {}
  }
}
```

## Webhook Delivery

- Webhooks are delivered via HTTP POST to your configured endpoint
- Timeout: 10 seconds
- Retry: Up to 3 times with exponential backoff (1s, 5s, 30s)
- Response must be 200 OK to acknowledge
- Rate limit: 100 webhooks per minute per endpoint

## Channel Manager API

For OTA/channel manager integrations, use the channel manager endpoint:

```
POST /api/channel-manager/webhook
```

**Headers:**
```
Content-Type: application/json
X-Channel-Provider: bookingcom|expedia|airbnb|direct
X-Channel-Api-Key: your-api-key
```

**Rate Limits:**
- 60 webhooks per minute per connection
- 1000 webhooks per minute per hotel

## Best Practices

1. Always verify the HMAC signature before processing
2. Respond with 200 OK immediately, process asynchronously
3. Idempotency keys prevent duplicate processing
4. Store webhook events for audit trail
5. Monitor webhook failure rates via the dashboard
