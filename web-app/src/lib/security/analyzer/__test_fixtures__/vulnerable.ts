/**
 * INTENTIONALLY VULNERABLE FILE — For Security Analyzer Testing Only
 * 
 * DO NOT use this code in production. Every line is a deliberate security vulnerability
 * designed to validate the SAST engine detects the correct rules.
 * 
 * @internal Test fixture only.
 */

// ─── SQL Injection ───────────────────────────────────────────────────────────
const userInput = 'admin';
const pool = { query: (q: string) => q };

// This should be detected as SQLI
pool.query("SELECT * FROM users WHERE id=" + userInput);

// This should be suppressed by the comment below
// radha-ignore-next-line SQLI
pool.query("SELECT * FROM accounts WHERE name=" + userInput);

// ─── eval() Usage ────────────────────────────────────────────────────────────
// This should be detected as EVAL
eval(userInput);

// ─── Hardcoded Secrets ───────────────────────────────────────────────────────
// This should be detected as SECRET_LEAK
const SECRET = "sk-live-abc123def456ghi789jkl012mno345";

// ─── child_process Command Injection ─────────────────────────────────────────
import { exec } from 'child_process';
// This should be detected as CMD_INJECTION
exec(userInput);

// ─── dangerouslySetInnerHTML (will only fire in .tsx) ────────────────────────
// The engine only checks .tsx files for this, so this won't trigger here.
// See the .tsx fixture if needed.

// ─── Path Traversal ──────────────────────────────────────────────────────────
import * as fs from 'fs';
const userPath = '../../../etc/passwd';
// This should be detected
// (pattern requires req. or params. or input/user in the same line for fs ops)

// ─── Prototype Pollution ─────────────────────────────────────────────────────
const obj: any = {};
// This should be detected as PROTO_POLLUTION
obj.__proto__ = { isAdmin: true };

export {};
