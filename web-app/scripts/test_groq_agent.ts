import fs from 'fs';
import path from 'path';
import { Client } from 'pg';

// Mock PG Client query before importing anything else
Client.prototype.query = async function(this: any, queryText: any, values: any) {
  const sql = typeof queryText === 'string' ? queryText : queryText?.text || '';
  if (sql.includes('SELECT') && sql.includes('messages')) {
    return { rows: [], rowCount: 0 };
  }
  if (sql.includes('INSERT') && sql.includes('messages')) {
    return { rows: [{ id: 'msg-123', message: 'mocked response', sender_type: 'ai' }], rowCount: 1 };
  }
  if (sql.includes('INSERT') && sql.includes('ai_token_logs')) {
    return { rows: [], rowCount: 1 };
  }
  return { rows: [], rowCount: 0 };
} as any;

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
        process.env[key] = value.trim();
      }
    });
  }
}
loadEnv();

async function testAgent() {
  const agent = await import('../src/lib/ai/agent');

  const config = {
    hotel: {
      id: '9f8e7d6c-5b4a-4f2e-8d0c-9b8a7f6e5d4c',
      name: 'Radha Luxury Stay',
      address: 'Jaipur, India',
      model_config: { provider: 'groq' as const, model: 'llama-3.3-70b-versatile' }
    } as any,
    conversation: {
      id: '5f4e3d2c-1b0a-4f8e-8d6c-5b4a3f2e1d0c',
      platform: 'webchat' as const,
      responder_mode: 'ai' as const
    } as any,
    guestName: 'John Doe'
  };

  try {
    console.log('Running RadhaAgent with Groq (llama-3.3-70b-versatile)...');
    const result = await agent.runRadhaAgent(config, 'Hello, I want to book a room.');
    console.log('Success!');
    console.log('Response text:', result.text);
    console.log('Tool calls:', result.toolCalls);
  } catch (err: any) {
    console.error('Failed to run agent:', err);
  }
}

testAgent();
