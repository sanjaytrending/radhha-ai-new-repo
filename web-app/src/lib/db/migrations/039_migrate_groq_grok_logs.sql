-- Migration: 039_migrate_groq_grok_logs
-- Alter the check constraint on ai_token_logs to allow 'groq' and 'grok' providers.

ALTER TABLE ai_token_logs DROP CONSTRAINT IF EXISTS ai_token_logs_provider_check;

ALTER TABLE ai_token_logs ADD CONSTRAINT ai_token_logs_provider_check
  CHECK (provider::text = ANY (ARRAY['openai'::text, 'gemini'::text, 'xai'::text, 'groq'::text, 'grok'::text]));
