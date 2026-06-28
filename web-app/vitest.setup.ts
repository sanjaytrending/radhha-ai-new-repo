// Set required environment variables for tests
process.env.NEXTAUTH_SECRET = 'test-nextauth-secret-key-for-unit-tests-1234567890';
// @ts-ignore
process.env.NODE_ENV = 'test';
process.env.WHATSAPP_DEV_MODE = 'false';
