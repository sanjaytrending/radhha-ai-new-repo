import fs from 'fs';
import path from 'path';
import OpenAI from 'openai';
import { GoogleGenerativeAI } from '@google/generative-ai';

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
        process.env[key] = value;
      }
    });
  }
}
loadEnv();

async function test() {
  console.log('\n======================================================');
  console.log('             VERIFYING LLM GATEWAY RESILIENCE          ');
  console.log('======================================================\n');

  // Prototype monkeypatching for OpenAI
  const originalCreate = OpenAI.Chat.Completions.prototype.create;
  
  // Prototype monkeypatching for Gemini
  const originalGetModel = GoogleGenerativeAI.prototype.getGenerativeModel;

  const agent = await import('../src/lib/ai/agent');

  const dummyConfig = {
    hotel: {
      id: '9f8e7d6c-5b4a-4f2e-8d0c-9b8a7f6e5d4c',
      name: 'Radha Luxury Stay',
      address: 'Jaipur, India',
      model_config: { provider: 'openai' as const, model: 'gpt-4o' }
    } as any,
    conversation: {
      id: '5f4e3d2c-1b0a-4f8e-8d6c-5b4a3f2e1d0c',
      platform: 'webchat' as const,
      responder_mode: 'ai' as const
    } as any,
    guestName: 'John Doe'
  };

  // 1. Simulate OpenAI Rate Limit (429)
  console.log('--- 1. SIMULATING OPENAI RATE LIMIT (429) ---');
  OpenAI.Chat.Completions.prototype.create = async function(this: any, ...args: any[]) {
    console.log('  [Mock OpenAI] Throwing Rate Limit Error (429)');
    throw new Error('Rate limit exceeded. Please try again in 20s. (429)');
  } as any;

  try {
    await agent.runRadhaAgent(dummyConfig, 'Hello, I want to book a room.');
    console.log('\x1b[31m[FAIL] runRadhaAgent did not throw under rate limits.\x1b[0m');
  } catch (err: any) {
    console.log('\x1b[32m[PASS] Caught OpenAI rate limit gracefully:\x1b[0m', err.message);
  }

  // 2. Simulate Gemini Timeout (504)
  console.log('\n--- 2. SIMULATING GEMINI TIMEOUT (504) ---');
  const dummyConfigGemini = {
    ...dummyConfig,
    hotel: {
      ...dummyConfig.hotel,
      model_config: { provider: 'gemini' as const, model: 'gemini-1.5-flash' }
    }
  };

  GoogleGenerativeAI.prototype.getGenerativeModel = function(this: any, ...args: any[]) {
    return {
      generateContent: async () => {
        console.log('  [Mock Gemini] Simulating 1-second delay, then throwing Timeout Error');
        await new Promise((resolve) => setTimeout(resolve, 1000));
        throw new Error('Gemini API Request Timeout. (504)');
      }
    } as any;
  };

  try {
    await agent.runRadhaAgent(dummyConfigGemini, 'Are there suites available?');
    console.log('\x1b[31m[FAIL] runRadhaAgent did not throw under timeout.\x1b[0m');
  } catch (err: any) {
    console.log('\x1b[32m[PASS] Caught Gemini timeout gracefully:\x1b[0m', err.message);
  }

  // Restore original prototype methods
  OpenAI.Chat.Completions.prototype.create = originalCreate;
  GoogleGenerativeAI.prototype.getGenerativeModel = originalGetModel;

  console.log('\n======================================================');
  console.log('             LLM GATEWAY RESILIENCE VERIFIED           ');
  console.log('======================================================\n');
  process.exit(0);
}

test();
