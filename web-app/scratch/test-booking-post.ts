import { generateCsrfToken } from '../src/lib/security/csrf';

async function test() {
  const email = 'ua164@alpha.com';
  const password = 'TestP@ss164!';
  const baseUrl = 'http://localhost:3000';

  console.log('1. Fetching CSRF...');
  const csrfRes = await fetch(`${baseUrl}/api/auth/csrf`);
  const csrfData = await csrfRes.json();
  const nextAuthCsrfToken = csrfData.csrfToken;
  const csrfCookie = csrfRes.headers.get('set-cookie') || '';
  const cleanCsrfCookie = csrfCookie.split(',').map(c => c.split(';')[0]).filter(Boolean).join('; ');

  console.log('2. Callback callback/credentials...');
  const response = await fetch(`${baseUrl}/api/auth/callback/credentials`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Cookie': cleanCsrfCookie
    },
    body: new URLSearchParams({
      email,
      password,
      csrfToken: nextAuthCsrfToken,
      json: 'true'
    })
  });

  const setCookie = response.headers.get('set-cookie') || '';
  const authCookie = setCookie.split(',').map(c => c.split(';')[0]).filter(Boolean).join('; ');

  const match = setCookie.match(/next-auth\.session-token=([^;]+)/);
  const sessionCookieVal = match ? match[1] : '';
  let appCsrfToken = '';
  if (sessionCookieVal) {
    // We can import next-auth/jwt/decode but since it might be hard to run in a plain script, 
    // let's try to get it from decoding.
    // Or we can just import decode:
    const { decode } = require('next-auth/jwt');
    const decoded = await decode({
      token: sessionCookieVal,
      secret: 'e9d24cbfa60893a7d4a2d816a7f5a9e3d489b14c3e8fd9b6c5e219ba37d04f2c'
    });
    if (decoded && decoded.sessionToken) {
      appCsrfToken = await generateCsrfToken(decoded.sessionToken);
    }
  }

  console.log('App CSRF Token:', appCsrfToken);
  console.log('Auth Cookie:', authCookie);

  console.log('3. Sending POST /api/bookings...');
  const roomId = 'cc000000-1111-0000-0000-000000000080';
  const postRes = await fetch(`${baseUrl}/api/bookings`, {
    method: 'POST',
    headers: {
      'Cookie': authCookie,
      'x-csrf-token': appCsrfToken,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      room_id: roomId,
      check_in: '2026-08-01',
      check_out: '2026-08-05',
      discount_amount: 10,
      source: 'walk_in',
      guest_name: 'John Playwright',
      guest_phone: '+1555010099',
      guest_email: 'john.playwright@example.com',
      amount_paid: '590.00',
      payment_method: 'Cash'
    })
  });

  console.log('Status:', postRes.status);
  console.log('Response:', await postRes.text());
}

test().catch(console.error);
