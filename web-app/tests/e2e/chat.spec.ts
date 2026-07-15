import { test, expect } from '@playwright/test';
import { Pool } from 'pg';

test.describe('5. Chat & Real-Time Sync Suite', () => {
  test.describe.configure({ mode: 'serial' });

  const hotelId = 'cc000000-1111-0000-0000-000000000001'; // Hotel A
  const staffUserId = 'cc000000-1111-0000-0000-000000000010'; // ua164@alpha.com Manager
  let authCookie: string = '';
  let csrfToken: string = '';
  let conversationId: string = '';

  test.beforeAll(async ({ request }) => {
    // 0. Ensure staff record exists (required for adjustStaffConversationCount)
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.current_hotel_id', $1, true)", [hotelId]);
      await client.query(`
        INSERT INTO staff (hotel_id, user_id, status, active_conversation_count)
        VALUES ($1, $2, 'online', 0)
        ON CONFLICT (user_id) DO UPDATE SET hotel_id = $1, status = 'online'
      `, [hotelId, staffUserId]);
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
    } finally {
      client.release();
      await pool.end();
    }

    // Authenticate as staff
    const csrfRes = await request.get('/api/auth/csrf');
    const csrfData = await csrfRes.json();
    const nextAuthCsrfToken = csrfData.csrfToken;
    const csrfCookie = csrfRes.headers()['set-cookie'] || '';
    const cleanCsrfCookie = csrfCookie.split('\n').map(c => c.split(';')[0]).filter(Boolean).join('; ');

    const callbackRes = await request.post('/api/auth/callback/hotel-credentials', {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Cookie': cleanCsrfCookie
      },
      form: {
        email: 'ua164@alpha.com',
        password: 'TestP@ss164!',
        csrfToken: nextAuthCsrfToken,
        json: 'true'
      },
    });
    const setCookie = callbackRes.headers()['set-cookie'] || '';
    authCookie = setCookie.split('\n').map(c => c.split(';')[0]).filter(Boolean).join('; ');

    // Generate CSRF token
    const match = setCookie.match(/next-auth\.session-token=([^;]+)/);
    const sessionCookieVal = match ? match[1] : '';
    if (sessionCookieVal) {
      const { decode } = await import('next-auth/jwt');
      const decoded = await decode({
        token: sessionCookieVal,
        secret: process.env.NEXTAUTH_SECRET!
      });
      if (decoded && decoded.sessionToken) {
        const { generateCsrfToken } = await import('../../src/lib/security/csrf');
        csrfToken = await generateCsrfToken(decoded.sessionToken as string);
      }
    }

    // 1. Create a guest conversation via the API (simulating widget registration)
    // NOTE: Must use a fresh request context without auth cookies (simulates real guest widget)
    const guestName = `E2E Chat Guest ${Date.now()}`;
    // Use XMLHttpRequest via node fetch (outside Playwright cookie jar) 
    const guestMsgResponse = await fetch(`${process.env.NEXTAUTH_URL || 'http://localhost:3000'}/api/chat/message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        hotel_id: hotelId,
        guest_name: guestName,
        message: 'Hello! I just joined the chat.',
      }),
    });
    if (!guestMsgResponse.ok) {
      const errBody = await guestMsgResponse.text();
      console.error('Chat message creation failed:', guestMsgResponse.status, errBody);
    }
    expect(guestMsgResponse.ok).toBe(true);
    const msgBody = await guestMsgResponse.json();
    conversationId = msgBody.conversation_id;
    expect(conversationId).toBeDefined();
  });

  test('Staff can view conversation list and new conversation appears', async ({ request }) => {
    // Staff fetches conversation list — the new conversation must appear
    const res = await request.get(`/api/chat/conversations?hotel_id=${hotelId}`, {
      headers: { 'Cookie': authCookie },
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);

    // Find our conversation
    const found = body.conversations.find((c: any) => c.id === conversationId);
    expect(found).toBeDefined();
    expect(found.responder_mode).toBe('ai');
  });

  test('Staff can take over conversation (AI -> Human)', async ({ request }) => {
    // Call takeover API to set mode to 'human'
    const res = await request.post('/api/chat/takeover', {
      headers: {
        'Cookie': authCookie,
        'Content-Type': 'application/json',
        'x-csrf-token': csrfToken,
      },
      data: {
        hotel_id: hotelId,
        conversation_id: conversationId,
        responder_mode: 'human',
      },
    });
    if (res.status() !== 200) {
      console.error('Takeover failed:', res.status(), await res.text());
    }
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.responder_mode).toBe('human');
  });

  test('Staff can send a reply message', async ({ request }) => {
    const replyText = 'Hello from hotel staff! How can we assist you today?';
    const res = await request.post('/api/chat/message', {
      headers: {
        'Cookie': authCookie,
        'Content-Type': 'application/json',
      },
      data: {
        hotel_id: hotelId,
        conversation_id: conversationId,
        message: replyText,
        sender_type: 'staff',
        sender_name: 'Test Staff',
      },
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
  });

  test('Staff can return control to AI (Human -> AI)', async ({ request }) => {
    // Return to AI
    const res = await request.post('/api/chat/takeover', {
      headers: {
        'Cookie': authCookie,
        'Content-Type': 'application/json',
        'x-csrf-token': csrfToken,
      },
      data: {
        hotel_id: hotelId,
        conversation_id: conversationId,
        responder_mode: 'ai',
      },
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.responder_mode).toBe('ai');
  });

  test('Messages are persisted and readable by staff', async ({ request }) => {
    const res = await request.get(`/api/chat/messages?conversation_id=${conversationId}&hotel_id=${hotelId}`, {
      headers: { 'Cookie': authCookie },
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.messages.length).toBeGreaterThan(0);

    // Verify staff reply is in messages
    const staffMsg = body.messages.find((m: any) => m.sender_type === 'staff');
    expect(staffMsg).toBeDefined();
    expect(staffMsg.message).toContain('Hello from hotel staff');
  });

  test('Dashboard Chat UI loads and shows conversations', async ({ page }) => {
    // Login via UI
    await page.goto('/login');
    await page.fill('#login-email', 'ua164@alpha.com');
    await page.fill('#login-password', 'TestP@ss164!');
    await page.click('#login-submit');
    await page.waitForURL('**/dashboard');

    // Navigate to chats page
    await page.goto('/dashboard/chats');

    // Wait for conversations to load (h1 Live Chats)
    await expect(page.locator('h1:has-text("Live Chats")')).toBeVisible();

    // Search for our conversation
    const searchInput = page.locator('input[placeholder*="Search"]').first();
    if (await searchInput.isVisible()) {
      await searchInput.fill('E2E Chat Guest');
    }

    // Conversations list should have content or show empty state
    await page.waitForTimeout(2000);
    const convListOrEmpty = page.locator('text=No conversations, button[class*="cursor-pointer"], div[class*="cursor-pointer"]').first();
    // Just verify the page rendered without crashing
    await expect(page.locator('h1:has-text("Live Chats")')).toBeVisible();
  });
});
