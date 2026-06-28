const http = require('http');
const path = require('path');
const fs = require('fs');

function loadEnv() {
  const envPath = path.join(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf8');
    content.split('\n').forEach((line) => {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const key = match[1];
        let value = match[2] || '';
        if (value.startsWith('"') && value.endsWith('"')) value = value.substring(1, value.length - 1);
        if (value.startsWith("'") && value.endsWith("'")) value = value.substring(1, value.length - 1);
        process.env[key] = value;
      }
    });
  }
}
loadEnv();

async function main() {
  // Step 1: Get CSRF token
  const getOptions = {
    hostname: 'localhost',
    port: 3000,
    path: '/api/auth/csrf',
    method: 'GET'
  };

  const csrfData = await new Promise((resolve) => {
    http.get(getOptions, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        resolve({
          body: JSON.parse(data),
          cookie: res.headers['set-cookie']
        });
      });
    });
  });

  const cleanCsrfCookie = (csrfData.cookie || []).map(c => c.split(';')[0]).filter(Boolean).join('; ');

  // Step 2: POST login credentials
  const payload = new URLSearchParams({
    email: 'ua164@alpha.com',
    password: 'TestP@ss164!',
    csrfToken: csrfData.body.csrfToken,
    json: 'true'
  }).toString();

  const postOptions = {
    hostname: 'localhost',
    port: 3000,
    path: '/api/auth/callback/credentials',
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Cookie': cleanCsrfCookie,
      'Content-Length': Buffer.byteLength(payload)
    }
  };

  const loginResult = await new Promise((resolve) => {
    const req = http.request(postOptions, (res) => {
      resolve({
        cookie: res.headers['set-cookie']
      });
    });
    req.write(payload);
    req.end();
  });

  const setCookie = (loginResult.cookie || []).join('; ');
  const match = setCookie.match(/next-auth\.session-token=([^;]+)/);
  const sessionCookieVal = match ? match[1] : '';

  console.log("Session Cookie Value Found:", !!sessionCookieVal);

  if (sessionCookieVal) {
    try {
      const { decode } = require('next-auth/jwt');
      const decoded = await decode({
        token: sessionCookieVal,
        secret: process.env.NEXTAUTH_SECRET
      });
      console.log("Decoded JWT payload:", decoded);
    } catch (err) {
      console.error("Decoding failed:", err);
    }
  }
}

main().catch(console.error);
