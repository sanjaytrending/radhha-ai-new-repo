-- Migration 071: Fix model_config for hotels with unavailable providers
-- Root cause: hotels were configured to use providers (xai/groq) whose API keys
-- are not configured on the production Vercel deployment. Gemini has a valid key.

UPDATE hotels
SET model_config = '{"provider":"gemini","model":"gemini-2.0-flash"}'::jsonb
WHERE model_config IS NOT NULL
  AND model_config::jsonb->>'provider' IN ('xai', 'grok', 'groq');
