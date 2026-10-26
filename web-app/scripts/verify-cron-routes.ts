if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = 'postgresql://postgres:password@localhost:5432/jjnexus_utf8_test';
}

import { GET as cronGET } from '../src/app/api/cron/route';
import { GET as automationGET } from '../src/app/api/cron/automation/route';
import { NextRequest } from 'next/server';

async function testCronAuthGuards() {
  console.log('====================================================');
  console.log('       JJ NEXUS — CRON ROUTE AUTH GAURD TESTS       ');
  console.log('====================================================\n');

  let passed = 0;
  let total = 0;

  function assert(condition: boolean, msg: string) {
    total++;
    if (condition) {
      console.log(`[PASS] ${msg}`);
      passed++;
    } else {
      console.error(`[FAIL] ${msg}`);
    }
  }

  const origSecret = process.env.CRON_SECRET;
  const validSecret = 'test_cron_secret_key_32_characters_minimum_len!';

  try {
    // 1. Unset secret check (HTTP 503)
    delete process.env.CRON_SECRET;
    const req1 = new Request('http://localhost/api/cron');
    const res1 = await cronGET(req1);
    assert(res1.status === 503, 'Unset CRON_SECRET returns HTTP 503');

    // 2. Short secret check (< 32 chars -> HTTP 503)
    process.env.CRON_SECRET = 'short_secret';
    const req2 = new Request('http://localhost/api/cron');
    const res2 = await cronGET(req2);
    assert(res2.status === 503, 'Short CRON_SECRET (< 32 chars) returns HTTP 503');

    // 3. Missing Authorization header (HTTP 401)
    process.env.CRON_SECRET = validSecret;
    const req3 = new Request('http://localhost/api/cron');
    const res3 = await cronGET(req3);
    assert(res3.status === 401, 'Missing Authorization header returns HTTP 401');

    // 4. "Bearer undefined" Authorization header (HTTP 401)
    const req4 = new Request('http://localhost/api/cron', {
      headers: { authorization: 'Bearer undefined' }
    });
    const res4 = await cronGET(req4);
    assert(res4.status === 401, '"Bearer undefined" header returns HTTP 401');

    // 5. Valid Authorization header (HTTP 200)
    if (!process.env.DATABASE_URL) {
      process.env.DATABASE_URL = 'postgresql://postgres:password@localhost:5432/jjnexus_utf8_test';
    }
    const req5 = new Request('http://localhost/api/cron', {
      headers: { authorization: `Bearer ${validSecret}` }
    });
    const res5 = await cronGET(req5);
    assert(res5.status === 200, 'Valid Bearer CRON_SECRET header returns HTTP 200');

  } finally {
    if (origSecret) process.env.CRON_SECRET = origSecret;
    else delete process.env.CRON_SECRET;
  }

  console.log(`\n====================================================`);
  console.log(`Results: ${passed}/${total} cron route auth tests PASSED.`);
  console.log(`====================================================\n`);

  if (passed !== total) process.exit(1);
}

testCronAuthGuards().catch((err) => {
  console.error('[Cron Test Failure]:', err);
  process.exit(1);
});
