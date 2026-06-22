/**
 * WhatsApp Webhook Mock Runner.
 * Executed via CLI to send simulated Meta webhook payloads to a local server or Ngrok tunnel.
 * 
 * Usage: 
 *   npx ts-node scripts/mock-whatsapp-webhook.ts text [webhookUrl] [messageText]
 *   npx ts-node scripts/mock-whatsapp-webhook.ts voice [webhookUrl] [mediaId]
 *   npx ts-node scripts/mock-whatsapp-webhook.ts status [webhookUrl] [messageMetaId] [status]
 */

const DEFAULT_URL = 'http://localhost:3000/api/whatsapp/webhook';
const DEFAULT_PHONE = '15550199999';
const DEFAULT_NAME = 'John Doe';
const DEFAULT_MESSAGE = 'Hello, this is a simulated guest request.';

async function runMock() {
  const args = process.argv.slice(2);
  const type = args[0] || 'text';

  let webhookUrl = DEFAULT_URL;
  let customValue = '';
  let customStatus = 'read';

  if (type === 'text') {
    webhookUrl = args[1] || DEFAULT_URL;
    customValue = args[2] || DEFAULT_MESSAGE;
  } else if (type === 'voice' || type === 'image') {
    webhookUrl = args[1] || DEFAULT_URL;
    customValue = args[2] || 'mock_media_id_9999';
  } else if (type === 'status') {
    webhookUrl = args[1] || DEFAULT_URL;
    customValue = args[2] || 'wamid.HBgL';
    customStatus = args[3] || 'read';
  }

  console.log('----------------------------------------------------');
  console.log(`[WhatsApp Webhook Mock Tool] Type: ${type.toUpperCase()}`);
  console.log(`[WhatsApp Webhook Mock Tool] Targeting: ${webhookUrl}`);
  console.log('----------------------------------------------------');

  const randomMessageId = `wamid.HBgL${Math.random().toString(36).substring(7).toUpperCase()}`;

  let payload: any = null;

  if (type === 'text') {
    payload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'waba_id_123',
          changes: [
            {
              value: {
                messaging_product: 'whatsapp',
                metadata: {
                  display_phone_number: '15550100000',
                  phone_number_id: '1234567890'
                },
                contacts: [{ profile: { name: DEFAULT_NAME }, wa_id: DEFAULT_PHONE }],
                messages: [
                  {
                    from: DEFAULT_PHONE,
                    id: randomMessageId,
                    timestamp: Math.round(Date.now() / 1000).toString(),
                    text: { body: customValue },
                    type: 'text'
                  }
                ]
              },
              field: 'messages'
            }
          ]
        }
      ]
    };
  } else if (type === 'voice') {
    payload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'waba_id_123',
          changes: [
            {
              value: {
                messaging_product: 'whatsapp',
                metadata: {
                  display_phone_number: '15550100000',
                  phone_number_id: '1234567890'
                },
                contacts: [{ profile: { name: DEFAULT_NAME }, wa_id: DEFAULT_PHONE }],
                messages: [
                  {
                    from: DEFAULT_PHONE,
                    id: randomMessageId,
                    timestamp: Math.round(Date.now() / 1000).toString(),
                    audio: {
                      id: customValue,
                      mime_type: 'audio/ogg',
                      filename: 'voice_note.ogg'
                    },
                    type: 'audio'
                  }
                ]
              },
              field: 'messages'
            }
          ]
        }
      ]
    };
  } else if (type === 'image') {
    payload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'waba_id_123',
          changes: [
            {
              value: {
                messaging_product: 'whatsapp',
                metadata: {
                  display_phone_number: '15550100000',
                  phone_number_id: '1234567890'
                },
                contacts: [{ profile: { name: DEFAULT_NAME }, wa_id: DEFAULT_PHONE }],
                messages: [
                  {
                    from: DEFAULT_PHONE,
                    id: randomMessageId,
                    timestamp: Math.round(Date.now() / 1000).toString(),
                    image: {
                      id: customValue,
                      mime_type: 'image/jpeg',
                      filename: 'attachment.jpg'
                    },
                    type: 'image'
                  }
                ]
              },
              field: 'messages'
            }
          ]
        }
      ]
    };
  } else if (type === 'status') {
    payload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'waba_id_123',
          changes: [
            {
              value: {
                messaging_product: 'whatsapp',
                metadata: {
                  display_phone_number: '15550100000',
                  phone_number_id: '1234567890'
                },
                statuses: [
                  {
                    id: customValue,
                    status: customStatus,
                    timestamp: Math.round(Date.now() / 1000).toString(),
                    recipient_id: DEFAULT_PHONE
                  }
                ]
              },
              field: 'messages'
            }
          ]
        }
      ]
    };
  }

  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    const data = await res.json();
    console.log(`[Mock CLI] Response Status: ${res.status}`);
    console.log(`[Mock CLI] Response Body:`, JSON.stringify(data, null, 2));
    console.log('----------------------------------------------------');
  } catch (err) {
    console.error('[Mock CLI Exception] Webhook dispatch failed:', err);
  }
}

runMock();
