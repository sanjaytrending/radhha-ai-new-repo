import { test, expect } from '@playwright/test';
import { Pool } from 'pg';
import * as crypto from 'crypto';

test.describe('6. WhatsApp Integration Suite', () => {
  test.describe.configure({ mode: 'serial' });
  const hotelId = 'cc000000-1111-0000-0000-000000000001'; // Hotel A
  const wabaId = '987654321';
  const phoneNumberId = '1234567890';
  const appSecret = 'mock_app_secret_key_2026';
  
  let pool: Pool;

  async function runQuery(sql: string, params: any[] = []) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId]);
      const res = await client.query(sql, params);
      await client.query('COMMIT');
      return res;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  test.beforeAll(async () => {
    // Override app secret for timingSafeEqual HMAC checks in test env
    process.env.WHATSAPP_APP_SECRET = appSecret;
    process.env.WHATSAPP_DEV_MODE = 'false'; // Force RLS & signature checks

    pool = new Pool({ connectionString: process.env.DATABASE_URL });
    
    // Seed an active WhatsApp account for Hotel A in the DB
    await runQuery(
      `INSERT INTO whatsapp_accounts (hotel_id, phone_number_id, waba_id, phone_number, display_name, verify_token, access_token, is_active)
       VALUES ($1, $2, $3, $4, 'Hotel A WhatsApp', 'my_verify_token', 'EAAG_mock', true)
       ON CONFLICT (phone_number_id) DO UPDATE SET is_active = true`,
      [hotelId, phoneNumberId, wabaId, '+1555123456']
    );
  });

  test.afterAll(async () => {
    // Cleanup seed
    await runQuery('DELETE FROM whatsapp_accounts WHERE phone_number_id = $1', [phoneNumberId]);
    await pool.end();
  });

  function getHmacSignature(rawBody: string): string {
    const hmac = crypto.createHmac('sha256', appSecret);
    return 'sha256=' + hmac.update(rawBody).digest('hex');
  }

  test('Reject Request with Invalid HMAC Signature', async ({ request }) => {
    const payload = {
      object: 'whatsapp_business_account',
      entry: [{
        id: wabaId,
        changes: [{
          value: {
            messaging_product: 'whatsapp',
            metadata: { display_phone_number: '1555123456', phone_number_id: phoneNumberId },
            messages: [{ from: '+1555010077', id: 'wamid.invalid_sig', text: { body: 'Hello!' }, type: 'text' }]
          },
          field: 'messages'
        }]
      }]
    };

    const res = await request.post('/api/whatsapp/webhook', {
      data: payload,
      headers: {
        'x-hub-signature-256': 'sha256=invalid_hash_value_here',
      }
    });

    expect(res.status()).toBe(403);
  });

  test('Reject Webhook with Unknown phone_number_id', async ({ request }) => {
    const payload = {
      object: 'whatsapp_business_account',
      entry: [{
        id: wabaId,
        changes: [{
          value: {
            messaging_product: 'whatsapp',
            metadata: { display_phone_number: '1555123456', phone_number_id: 'UNKNOWN_PHONE_ID' },
            messages: [{ from: '+1555010077', id: 'wamid.unknown_phone', text: { body: 'Hello!' }, type: 'text' }]
          },
          field: 'messages'
        }]
      }]
    };

    const rawBody = JSON.stringify(payload);
    const signature = getHmacSignature(rawBody);

    const res = await request.post('/api/whatsapp/webhook', {
      headers: {
        'Content-Type': 'application/json',
        'x-hub-signature-256': signature,
      },
      data: rawBody
    });

    // Should return 403 Forbidden (unknown or inactive phone number ID)
    expect(res.status()).toBe(403);
  });

  test('Process Guest Message & Enforce Replay Protection', async ({ request }) => {
    const guestPhone = '+1555010077';
    const messageId = 'wamid.HBgL' + Math.random().toString(36).substring(7).toUpperCase();

    const payload = {
      object: 'whatsapp_business_account',
      entry: [{
        id: wabaId,
        changes: [{
          value: {
            messaging_product: 'whatsapp',
            metadata: { display_phone_number: '1555123456', phone_number_id: phoneNumberId },
            messages: [{ from: guestPhone, id: messageId, text: { body: 'Check availability for Deluxe room' }, type: 'text' }],
            contacts: [{ profile: { name: 'WhatsApp Guest' }, wa_id: guestPhone }]
          },
          field: 'messages'
        }]
      }]
    };

    const rawBody = JSON.stringify(payload);
    const signature = getHmacSignature(rawBody);

    // 1. First send: Should succeed and process
    const res1 = await request.post('/api/whatsapp/webhook', {
      headers: {
        'Content-Type': 'application/json',
        'x-hub-signature-256': signature,
      },
      data: rawBody
    });
    if (res1.status() !== 200) {
      console.log('=== PROCESS FAILURE ===');
      console.log('Status:', res1.status());
      console.log('Body:', await res1.text());
    }
    expect(res1.status()).toBe(200);

    // 2. Second send (replay): Should be bypassed by idempotency protection
    const res2 = await request.post('/api/whatsapp/webhook', {
      headers: {
        'Content-Type': 'application/json',
        'x-hub-signature-256': signature,
      },
      data: rawBody
    });
    if (res2.status() !== 200) {
      console.log('=== PROCESS REPLAY FAILURE ===');
      console.log('Status:', res2.status());
      console.log('Body:', await res2.text());
    }
    expect(res2.status()).toBe(200);
    const body2 = await res2.json();
    expect(body2.message).toContain('Duplicate message bypassed');
  });
});
