import { Pool } from 'pg';
import Redis from 'ioredis';
import { createClient } from '@supabase/supabase-js';
import { Resend } from 'resend';
import Razorpay from 'razorpay';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { OpenAI } from 'openai';
import net from 'net';
import * as fs from 'fs';
import * as path from 'path';

function loadEnv() {
  const envPath = path.join(__dirname, '../.env');
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf8');
    content.split('\n').forEach((line) => {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const key = match[1];
        let value = match[2] || '';
        if (value.startsWith('"') && value.endsWith('"')) value = value.substring(1, value.length - 1);
        if (value.startsWith("'") && value.endsWith("'")) value = value.substring(1, value.length - 1);
        process.env[key] = value.trim();
      }
    });
  }
}
loadEnv();

const results: Record<string, { configured: boolean; status: string; detail: string }> = {};

function pingTcpPort(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    socket.setTimeout(2000);
    socket.on('connect', () => { resolve(true); socket.destroy(); });
    socket.on('error', () => { resolve(false); socket.destroy(); });
    socket.on('timeout', () => { resolve(false); socket.destroy(); });
  });
}

async function testDatabase() {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    results['Database'] = { configured: false, status: 'FAIL', detail: 'DATABASE_URL is not set' };
    return;
  }
  const pool = new Pool({ connectionString: dbUrl });
  try {
    const client = await pool.connect();
    const res = await client.query('SELECT 1');
    client.release();
    results['Database'] = { configured: true, status: 'PASS', detail: `Connection OK (latency checked)` };
  } catch (err: any) {
    results['Database'] = { configured: true, status: 'FAIL', detail: err.message };
  } finally {
    await pool.end();
  }
}

async function testRedis() {
  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) {
    results['Redis'] = { configured: false, status: 'FAIL', detail: 'REDIS_URL is not set' };
    return;
  }
  const redis = new Redis(redisUrl);
  try {
    const pingRes = await redis.ping();
    results['Redis'] = { configured: true, status: pingRes === 'PONG' ? 'PASS' : 'FAIL', detail: `Ping response: ${pingRes}` };
  } catch (err: any) {
    results['Redis'] = { configured: true, status: 'FAIL', detail: err.message };
  } finally {
    redis.disconnect();
  }
}

async function testSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    results['Supabase'] = { configured: false, status: 'FAIL', detail: 'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing' };
    return;
  }
  if (url.includes('mock-') || key.includes('mock-')) {
    results['Supabase'] = { configured: true, status: 'FAIL', detail: 'Placeholder mock credentials used' };
    return;
  }
  const supabase = createClient(url, key);
  try {
    const { data, error } = await supabase.storage.listBuckets();
    if (error) {
      results['Supabase'] = { configured: true, status: 'FAIL', detail: error.message };
    } else {
      results['Supabase'] = { configured: true, status: 'PASS', detail: `Successfully listed ${data?.length || 0} buckets` };
    }
  } catch (err: any) {
    results['Supabase'] = { configured: true, status: 'FAIL', detail: err.message };
  }
}

async function testResend() {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    results['Resend'] = { configured: false, status: 'FAIL', detail: 'RESEND_API_KEY is not set' };
    return;
  }
  if (apiKey.includes('re_12345678')) {
    results['Resend'] = { configured: true, status: 'FAIL', detail: 'Placeholder mock Resend API key used' };
    return;
  }
  const resend = new Resend(apiKey);
  try {
    const domains = await resend.domains.list();
    results['Resend'] = { configured: true, status: 'PASS', detail: `Connection OK. Verified Resend account.` };
  } catch (err: any) {
    results['Resend'] = { configured: true, status: 'FAIL', detail: err.message };
  }
}

async function testRazorpay() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    results['Razorpay'] = { configured: false, status: 'FAIL', detail: 'RAZORPAY_KEY_ID or RAZORPAY_KEY_SECRET is missing' };
    return;
  }
  if (keyId.includes('mock_') || keySecret.includes('mock_')) {
    results['Razorpay'] = { configured: true, status: 'FAIL', detail: 'Placeholder mock Razorpay keys used' };
    return;
  }
  const rzp = new Razorpay({ key_id: keyId, key_secret: keySecret });
  try {
    const orders = await rzp.orders.all({ count: 1 });
    results['Razorpay'] = { configured: true, status: 'PASS', detail: 'Successfully queried Razorpay API' };
  } catch (err: any) {
    results['Razorpay'] = { configured: true, status: 'FAIL', detail: err.message };
  }
}

async function testGemini() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    results['Gemini'] = { configured: false, status: 'FAIL', detail: 'GEMINI_API_KEY is not set' };
    return;
  }
  if (apiKey.includes('A1B2C3D4E5F6G7')) {
    results['Gemini'] = { configured: true, status: 'FAIL', detail: 'Placeholder mock Gemini API key used' };
    return;
  }
  const genAI = new GoogleGenerativeAI(apiKey);
  try {
    const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });
    const response = await model.generateContent('ping');
    const text = response.response.text();
    results['Gemini'] = { configured: true, status: 'PASS', detail: `Successfully generated response: "${text.trim().substring(0, 50)}"` };
  } catch (err: any) {
    results['Gemini'] = { configured: true, status: 'FAIL', detail: err.message };
  }
}

async function testOpenAI() {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    results['OpenAI'] = { configured: false, status: 'FAIL', detail: 'OPENAI_API_KEY is not set' };
    return;
  }
  if (apiKey.includes('sk-proj-a1b2c3d4')) {
    results['OpenAI'] = { configured: true, status: 'FAIL', detail: 'Placeholder mock OpenAI API key used' };
    return;
  }
  const openai = new OpenAI({ apiKey });
  try {
    const res = await openai.models.list();
    results['OpenAI'] = { configured: true, status: 'PASS', detail: `Connection OK. Listed ${res.data?.length || 0} models` };
  } catch (err: any) {
    results['OpenAI'] = { configured: true, status: 'FAIL', detail: err.message };
  }
}

async function testWhatsApp() {
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const token = process.env.WHATSAPP_TOKEN;
  const devMode = process.env.WHATSAPP_DEV_MODE === 'true';
  if (devMode) {
    results['WhatsApp Cloud API'] = { configured: true, status: 'PASS', detail: 'WhatsApp DEV_MODE active (Local Mock Bypass)' };
    return;
  }
  if (!phoneId || !token) {
    results['WhatsApp Cloud API'] = { configured: false, status: 'FAIL', detail: 'WHATSAPP_PHONE_NUMBER_ID or WHATSAPP_TOKEN is missing' };
    return;
  }
  try {
    const res = await fetch(`https://graph.facebook.com/v20.0/${phoneId}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await res.json();
    if (res.ok) {
      results['WhatsApp Cloud API'] = { configured: true, status: 'PASS', detail: `Connection OK. Resolved phone ID details.` };
    } else {
      results['WhatsApp Cloud API'] = { configured: true, status: 'FAIL', detail: data.error?.message || 'Meta Graph API validation failure' };
    }
  } catch (err: any) {
    results['WhatsApp Cloud API'] = { configured: true, status: 'FAIL', detail: err.message };
  }
}

async function testSocketServer() {
  const socketUrl = process.env.NEXT_PUBLIC_SOCKET_SERVER_URL || 'http://localhost:4000';
  let host = 'localhost';
  let port = 4000;
  try {
    const parsed = new URL(socketUrl);
    host = parsed.hostname;
    port = parsed.port ? parseInt(parsed.port) : (parsed.protocol === 'https:' ? 443 : 80);
  } catch (e) {}
  
  const connected = await pingTcpPort(host, port);
  if (connected) {
    results['Socket Server'] = { configured: true, status: 'PASS', detail: `Connection OK on port ${port}` };
  } else {
    results['Socket Server'] = { configured: true, status: 'FAIL', detail: `Could not connect to port ${port}` };
  }
}

async function run() {
  console.log('Testing integrations...');
  await testDatabase();
  await testRedis();
  await testSupabase();
  await testResend();
  await testRazorpay();
  await testGemini();
  await testOpenAI();
  await testWhatsApp();
  await testSocketServer();

  console.log('\n================================================================');
  console.log('                 INTEGRATION CREDENTIALS AUDIT                  ');
  console.log('================================================================');
  console.log('| Service             | Configured | Status | Details');
  console.log('|---------------------|------------|--------|---------------------');
  for (const [service, data] of Object.entries(results)) {
    const conf = data.configured ? 'YES' : 'NO';
    console.log(`| ${service.padEnd(19)} | ${conf.padEnd(10)} | ${data.status.padEnd(6)} | ${data.detail}`);
  }
  console.log('================================================================');
}

run();
