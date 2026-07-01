// Set required environment variables for tests
process.env.NEXTAUTH_SECRET = 'test-nextauth-secret-key-for-unit-tests-1234567890';
// @ts-expect-error - overriding readonly NODE_ENV property
process.env.NODE_ENV = 'test';
process.env.WHATSAPP_DEV_MODE = 'false';
