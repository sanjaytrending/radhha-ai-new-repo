// Test fixture: Deliberately vulnerable code for security analyzer unit tests.
// DO NOT deploy or import this file in production — it exists solely for testing.

import { exec } from 'child_process';

// SQLI: Unsuppressed SQL concatenation via template literal in query call
const userId = 'user-input';
const userInput = 'console.log("pwned")';
db.query(`SELECT * FROM users WHERE id=${userId}`);

// SQLI: Suppressed SQL concatenation (should be suppressed by radha-ignore-next-line)
// radha-ignore-next-line SQLI
db.query(`SELECT * FROM accounts WHERE email='${userId}'`);

// EVAL: Dangerous eval usage
eval(userInput);

// SECRET_LEAK: Hardcoded secret
const apiKey = 'sk-live-abc123def456ghi789';

// CMD_INJECTION: child_process.exec with user input
exec('ls ' + userInput);

// PROTO_POLLUTION: __proto__ assignment (not a comment line)
const obj: Record<string, unknown> = {};
obj.__proto__ = { polluted: true };
