-- Migration: 038_migrate_grok_default
-- Update all existing hotels to use xAI Grok as the default AI provider unless a custom provider was explicitly selected.
-- We check if model_config is NULL, empty, or currently configured with the old default (gemini-2.0-flash).

UPDATE hotels
SET model_config = '{"provider":"xai","model":"grok-2-1212"}'::jsonb
WHERE model_config IS NULL
   OR model_config::jsonb = '{}'::jsonb
   OR (model_config::jsonb->>'provider' = 'gemini' AND model_config::jsonb->>'model' = 'gemini-2.0-flash');
