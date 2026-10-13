// jjnexus-ignore-file
// This file is marked for file-level suppression.
// The security analyzer should skip scanning this entire file.

const query = `SELECT * FROM users WHERE id=${someVar}`;
const secret = 'sk-live-should-not-be-detected';
