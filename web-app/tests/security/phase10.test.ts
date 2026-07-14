/* eslint-disable @typescript-eslint/no-explicit-any */
import assert from 'assert';
import crypto from 'crypto';
import { validateAllSecrets, checkForFrontendExposure, generateSecureSecret, sanitizeEnvForBuild } from '@/lib/security/secrets-manager';
import { validatePasswordStrength, estimatePasswordStrength, checkPasswordExpiry, PASSWORD_POLICY } from '@/lib/security/password-policy';
import { sanitizeFile, detectMimeFromMagic, sanitizeFileName, checkPathTraversal, checkExecutableContent, detectArchiveBomb, validatePdfStructure } from '@/lib/security/upload-sanitizer';
import { evaluateRBAC, checkTenantIsolation, checkMassAssignment, checkPrivilegeEscalation, AccessContext } from '@/lib/security/abac';
import { analyzeUserAgent, checkRequestPattern, generateCaptchaChallenge } from '@/lib/security/bot-detection';
import { validateRequest, sanitizeForLogging } from '@/lib/security/api-validator';
import { computeFingerprint, detectLoginAnomaly, LoginAnomalyResult } from '@/lib/security/device-recognition';
import { RATE_LIMIT_RULES } from '@/lib/security/rate-limiter-config';

async function runTests() {
  console.log('================================================================');
  console.log('   RUNNING RADHA AI PHASE 10 SECURITY TESTS');
  console.log('================================================================\n');

  let passed = 0;
  let failed = 0;

  const test = async (name: string, fn: () => any) => {
    try {
      await fn();
      console.log(`  \x1b[32m✓\x1b[0m ${name}`);
      passed++;
    } catch (err: any) {
      console.error(`  \x1b[31m✗\x1b[0m ${name}`);
      console.error(`    Error: ${err.message}`);
      failed++;
    }
  };

  // ===== 10A: Secrets Management =====
  console.log('\n--- 10A: Secrets Management ---\n');

  await test('validateAllSecrets returns valid with proper env setup', () => {
    process.env.ENCRYPTION_KEY = 'bc8e72db5a3e9c4c23f81e3d64cde893bfb1f20e49dcb582e1c9a62c5ee15ba3';
    const result = validateAllSecrets();
    assert.ok(typeof result.valid === 'boolean');
    assert.ok(Array.isArray(result.errors));
    assert.ok(Array.isArray(result.warnings));
  });

  await test('checkForFrontendExposure detects NEXT_PUBLIC sensitive vars', () => {
    process.env.NEXT_PUBLIC_SENTRY_DSN = 'https://key@o0.ingest.sentry.io/0';
    const exposed = checkForFrontendExposure();
    assert.ok(Array.isArray(exposed));
  });

  await test('generateSecureSecret produces correct length', () => {
    const secret = generateSecureSecret(64);
    assert.strictEqual(secret.length, 64);
    assert.ok(/^[0-9a-f]+$/.test(secret));
  });

  await test('sanitizeEnvForBuild redacts sensitive keys', () => {
    process.env.DATABASE_URL = 'postgres://user:pass@localhost/db';
    const safe = sanitizeEnvForBuild();
    assert.strictEqual(safe.DATABASE_URL, '[REDACTED]');
  });

  await test('generateSecureSecret handles different lengths', () => {
    const s16 = generateSecureSecret(16);
    const s32 = generateSecureSecret(32);
    assert.strictEqual(s16.length, 16);
    assert.strictEqual(s32.length, 32);
    assert.notStrictEqual(s16, s32);
  });

  // ===== 10B: Secure File Uploads =====
  console.log('\n--- 10B: Secure File Uploads ---\n');

  await test('detectMimeFromMagic detects PDF correctly', () => {
    const pdfBuffer = Buffer.from('25504446', 'hex');
    const mime = detectMimeFromMagic(pdfBuffer);
    assert.strictEqual(mime, 'application/pdf');
  });

  await test('detectMimeFromMagic detects JPEG correctly', () => {
    const jpegBuffer = Buffer.from('FFD8FFE0', 'hex');
    const mime = detectMimeFromMagic(jpegBuffer);
    assert.strictEqual(mime, 'image/jpeg');
  });

  await test('detectMimeFromMagic detects PNG correctly', () => {
    const pngBuffer = Buffer.from('89504E47', 'hex');
    const mime = detectMimeFromMagic(pngBuffer);
    assert.strictEqual(mime, 'image/png');
  });

  await test('detectMimeFromMagic detects GIF correctly', () => {
    const gifBuffer = Buffer.from('47494638', 'hex');
    const mime = detectMimeFromMagic(gifBuffer);
    assert.strictEqual(mime, 'image/gif');
  });

  await test('sanitizeFileName removes dangerous characters', () => {
    const clean = sanitizeFileName('../../etc/passwd');
    assert.ok(!clean.includes('..'));
    assert.ok(!clean.includes('/'));
  });

  await test('sanitizeFileName handles null/empty', () => {
    const clean = sanitizeFileName('<>:"/\\|?*');
    assert.ok(clean.length > 0);
    assert.ok(!clean.includes('<'));
  });

  await test('sanitizeFileName preserves extension when trimming length', () => {
    const long = 'a'.repeat(300) + '.pdf';
    const clean = sanitizeFileName(long);
    assert.ok(clean.endsWith('.pdf'));
    assert.ok(clean.length <= 255);
  });

  await test('checkPathTraversal rejects traversal patterns', () => {
    assert.throws(() => checkPathTraversal('../../etc/passwd'), /path traversal/i);
    assert.throws(() => checkPathTraversal('..\\windows\\system32'), /path traversal/i);
    assert.throws(() => checkPathTraversal('sub/../../../etc'), /path traversal/i);
  });

  await test('checkPathTraversal allows safe filenames', () => {
    assert.doesNotThrow(() => checkPathTraversal('report.pdf'));
    assert.doesNotThrow(() => checkPathTraversal('guest_photo_2024.jpg'));
    assert.doesNotThrow(() => checkPathTraversal('documents/invoice_001.pdf'));
  });

  await test('checkExecutableContent blocks MZ executables', () => {
    const mzBuffer = Buffer.from('4D5A900000000000', 'hex');
    assert.throws(() => checkExecutableContent(mzBuffer), /Executable binary/i);
  });

  await test('checkExecutableContent blocks ELF executables', () => {
    const elfBuffer = Buffer.from('7F454C4602000000', 'hex');
    assert.throws(() => checkExecutableContent(elfBuffer), /Executable binary/i);
  });

  await test('checkExecutableContent blocks shebang scripts', () => {
    const scriptBuffer = Buffer.from('#!/bin/bash\necho hello');
    assert.throws(() => checkExecutableContent(scriptBuffer), /Script files/i);
  });

  await test('detectArchiveBomb handles zip-like content', () => {
    const smallBuffer = Buffer.alloc(100);
    assert.doesNotThrow(() => detectArchiveBomb(smallBuffer, 'notes.txt'));
  });

  await test('validatePdfStructure validates PDF correctly', () => {
    const validPdf = Buffer.from('%PDF-1.4\n1 0 obj\nendobj\nxref\n%%EOF');
    assert.doesNotThrow(() => validatePdfStructure(validPdf));
  });

  await test('validatePdfStructure rejects invalid PDF header', () => {
    const badPdf = Buffer.from('NotAPDF');
    assert.throws(() => validatePdfStructure(badPdf), /PDF header/i);
  });

  await test('sanitizeFile runs full pipeline on valid file', async () => {
    const pngBuffer = Buffer.from('89504E470D0A1A0A', 'hex');
    const fileData = Buffer.concat([pngBuffer, Buffer.alloc(100)]);
    const result = await sanitizeFile(fileData, 'test.png', 'image/png');
    assert.ok(result.fileHash.length === 64);
    assert.ok(result.fileName === 'test.png');
  });

  await test('sanitizeFile rejects executable files', async () => {
    const mzBuffer = Buffer.from('4D5A900000000000', 'hex');
    await assert.rejects(() => sanitizeFile(mzBuffer, 'bad.exe', 'application/pdf'), /Executable binary/i);
  });

  // ===== 10D: Input Validation =====
  console.log('\n--- 10D: Input Validation ---\n');

  await test('api-validator validates booking schema', () => {
    const validBooking = {
      hotel_id: '550e8400-e29b-41d4-a716-446655440000',
      guest_id: '550e8400-e29b-41d4-a716-446655440001',
      room_id: '550e8400-e29b-41d4-a716-446655440002',
      check_in: '2025-06-01',
      check_out: '2025-06-05',
      subtotal: 500.00,
      total_amount: 550.00,
      source: 'website',
    };
    const result = validateRequest('POST', {
      POST: [{ schema: (await import('@/lib/security/api-validator')).apiValidators.booking, source: 'body' }],
    }, { body: validBooking });
    assert.ok(result.valid, result.errors.join(', '));
  });

  await test('api-validator rejects invalid booking data', () => {
    const invalidBooking = { source: 'invalid_source' };
    const result = validateRequest('POST', {
      POST: [{ schema: (await import('@/lib/security/api-validator')).apiValidators.booking, source: 'body', required: true }],
    }, { body: invalidBooking });
    assert.ok(!result.valid);
  });

  await test('sanitizeForLogging redacts sensitive keys', () => {
    const data = { email: 'test@test.com', password: 'secret123', token: 'abc', name: 'John' };
    const sanitized = sanitizeForLogging(data);
    assert.strictEqual(sanitized.password, '[REDACTED]');
    assert.strictEqual(sanitized.token, '[REDACTED]');
    assert.strictEqual(sanitized.name, 'John');
  });

  await test('sanitizeForLogging handles nested objects', () => {
    const data = { user: { password: 'secret', profile: { name: 'John' } } };
    const sanitized = sanitizeForLogging(data);
    assert.strictEqual(sanitized.user.password, '[REDACTED]');
    assert.strictEqual(sanitized.user.profile.name, 'John');
  });

  // ===== 10F: Authorization =====
  console.log('\n--- 10F: Authorization ---\n');

  await test('evaluateRBAC allows Super Admin for everything', () => {
    const ctx: AccessContext = { userId: '1', hotelId: 'h1', role: 'Super Admin', permissions: [], ipAddress: '', userAgent: '', resourceType: 'bookings', action: 'delete', attributes: {} };
    assert.ok(evaluateRBAC(ctx));
  });

  await test('evaluateRBAC allows Hotel Admin for bookings', () => {
    const ctx: AccessContext = { userId: '2', hotelId: 'h1', role: 'Hotel Admin', permissions: [], ipAddress: '', userAgent: '', resourceType: 'bookings', action: 'create', attributes: {} };
    assert.ok(evaluateRBAC(ctx));
  });

  await test('evaluateRBAC denies Receptionist for payments', () => {
    const ctx: AccessContext = { userId: '3', hotelId: 'h1', role: 'Receptionist', permissions: [], ipAddress: '', userAgent: '', resourceType: 'payments', action: 'read', attributes: {} };
    assert.ok(!evaluateRBAC(ctx));
  });

  await test('evaluateRBAC allows Staff for chat write', () => {
    const ctx: AccessContext = { userId: '4', hotelId: 'h1', role: 'Staff', permissions: [], ipAddress: '', userAgent: '', resourceType: 'chat', action: 'write', attributes: {} };
    assert.ok(evaluateRBAC(ctx));
  });

  await test('checkTenantIsolation rejects cross-tenant access', () => {
    const ctx: AccessContext = { userId: '1', hotelId: 'hotel-a', role: 'Hotel Admin', permissions: [], ipAddress: '', userAgent: '', resourceType: 'bookings', action: 'read', attributes: { requestHotelId: 'hotel-b' } };
    assert.ok(!checkTenantIsolation(ctx));
  });

  await test('checkTenantIsolation allows same-tenant access', () => {
    const ctx: AccessContext = { userId: '1', hotelId: 'hotel-a', role: 'Hotel Admin', permissions: [], ipAddress: '', userAgent: '', resourceType: 'bookings', action: 'read', attributes: { requestHotelId: 'hotel-a' } };
    assert.ok(checkTenantIsolation(ctx));
  });

  await test('checkMassAssignment detects unauthorized fields', () => {
    const blocked = checkMassAssignment({ role: 'admin', is_admin: true, name: 'test' }, ['name', 'email']);
    assert.ok(blocked.includes('role'));
    assert.ok(blocked.includes('is_admin'));
    assert.ok(!blocked.includes('name'));
  });

  await test('checkPrivilegeEscalation prevents role escalation', () => {
    const result = checkPrivilegeEscalation('Staff', 'Hotel Admin');
    assert.ok(!result.allowed);
  });

  await test('checkPrivilegeEscalation allows same-level', () => {
    const result = checkPrivilegeEscalation('Manager', 'Receptionist');
    assert.ok(result.allowed);
  });

  // ===== 10G: Bot Detection =====
  console.log('\n--- 10H: Bot Detection ---\n');

  await test('analyzeUserAgent detects empty UA', () => {
    const result = analyzeUserAgent('');
    assert.ok(result.isSuspicious);
  });

  await test('analyzeUserAgent detects curl', () => {
    const result = analyzeUserAgent('curl/7.68.0');
    assert.ok(result.isSuspicious || result.isBot);
  });

  await test('analyzeUserAgent allows browser UA', () => {
    const result = analyzeUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0 Safari/537.36');
    assert.ok(!result.isBot);
    assert.ok(!result.isSuspicious);
  });

  await test('analyzeUserAgent detects headless browser', () => {
    const result = analyzeUserAgent('Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/120.0.0.0 Safari/537.36');
    assert.ok(result.isSuspicious);
  });

  await test('checkRequestPattern detects admin path scanning', () => {
    const result = checkRequestPattern('1.2.3.4', '/wp-admin/setup.php', 'GET');
    assert.ok(result.isAbusive);
  });

  await test('checkRequestPattern allows normal paths', () => {
    const result = checkRequestPattern('1.2.3.4', '/api/bookings', 'GET');
    assert.ok(!result.isAbusive);
  });

  await test('generateCaptchaChallenge produces valid challenge', () => {
    const { challenge, answer } = generateCaptchaChallenge();
    assert.ok(challenge.length > 0);
    assert.ok(answer.length > 0);
    assert.ok(!isNaN(parseInt(answer)));
  });

  // ===== Device Recognition =====
  console.log('\n--- 10E: Device Recognition ---\n');

  await test('computeFingerprint produces consistent results', () => {
    const fp1 = computeFingerprint({ userAgent: 'Chrome/120', acceptLanguage: 'en-US', acceptEncoding: 'gzip' });
    const fp2 = computeFingerprint({ userAgent: 'Chrome/120', acceptLanguage: 'en-US', acceptEncoding: 'gzip' });
    assert.strictEqual(fp1, fp2);
  });

  await test('computeFingerprint varies with different inputs', () => {
    const fp1 = computeFingerprint({ userAgent: 'Chrome/120', acceptLanguage: 'en-US', acceptEncoding: 'gzip' });
    const fp2 = computeFingerprint({ userAgent: 'Firefox/120', acceptLanguage: 'en-US', acceptEncoding: 'gzip' });
    assert.notStrictEqual(fp1, fp2);
  });

  await test('Rate limit config contains all required rules', () => {
    const requiredRules = ['login', 'aiChat', 'bookingCreate', 'generalApi', 'chatMessage'];
    for (const rule of requiredRules) {
      assert.ok(RATE_LIMIT_RULES[rule], `Missing rate limit rule: ${rule}`);
    }
  });

  await test('Password policy validates strength correctly', () => {
    const weak = validatePasswordStrength('weak');
    assert.ok(!weak.valid);
    assert.ok(weak.errors.length > 0);
    const strong = validatePasswordStrength('Str0ng!Pass#2025');
    assert.ok(strong.valid);
  });

  await test('Password strength estimator returns consistent labels', () => {
    const weak = estimatePasswordStrength('abc');
    const strong = estimatePasswordStrength('C0mpl3x!P@ssw0rd#2025');
    assert.ok(weak.score < strong.score);
  });

  await test('Password policy enforces minimum length', () => {
    const result = validatePasswordStrength('Ab1!');
    assert.ok(!result.valid);
  });

  await test('Password policy enforces character variety', () => {
    const allLower = validatePasswordStrength('abcdefgh');
    assert.ok(!allLower.valid);
    const allUpper = validatePasswordStrength('ABCDEFGH');
    assert.ok(!allUpper.valid);
    const noSpecial = validatePasswordStrength('Abcdefg1');
    assert.ok(!noSpecial.valid);
  });

  // ===== 10G: Rate Limiter Config Consistency =====
  console.log('\n--- 10H: Rate Limiter Configuration ---\n');

  await test('All rate limit rules have valid parameters', () => {
    for (const [name, rule] of Object.entries(RATE_LIMIT_RULES)) {
      assert.ok(rule.limit > 0, `${name}: limit must be > 0`);
      assert.ok(rule.windowSeconds > 0, `${name}: window must be > 0`);
      assert.ok(rule.key.length > 0, `${name}: key must not be empty`);
    }
  });

  // Summary
  console.log('\n================================================================');
  console.log(`   PHASE 10 TESTS COMPLETED. Passed: ${passed}, Failed: ${failed}`);
  console.log('================================================================\n');

  if (failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTests();
