import fs from 'fs';
import path from 'path';

async function runE2eTests() {
  console.log('=== END-TO-END LOCAL RUNTIME TEST ===\n');

  const endpoints = [
    { name: 'App Root / Login', url: 'http://localhost:3000/login', expectStatus: 200 },
    { name: 'App Health Check API', url: 'http://localhost:3000/api/health', expectStatus: 200 },
    { name: 'Widget Landing Page', url: 'http://localhost:3000/widget', expectStatus: 200 },
    { name: 'WebSocket Health API', url: 'http://localhost:4000/health', expectStatus: 200 },
  ];

  for (const ep of endpoints) {
    try {
      const res = await fetch(ep.url);
      const pass = res.status === ep.expectStatus;
      console.log(`${pass ? '✅ PASS' : '❌ FAIL'}  ${ep.name.padEnd(25)} — Status: ${res.status}`);
    } catch (err: any) {
      console.log(`❌ FAIL  ${ep.name.padEnd(25)} — Error: ${err.message}`);
    }
  }
}

runE2eTests().catch(console.error);
