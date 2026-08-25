-- ══════════════════════════════════════════════════════════════════════════════
-- Migration 073: Fix Deprecated Gemini Model Strings in Hotel Config
--
-- Google Generative AI API has retired the following models:
--   gemini-2.5-flash, gemini-2.0-flash, gemini-1.5-flash,
--   gemini-2.5-pro, gemini-2.0-pro, gemini-1.5-pro
--
-- The only available Flash model is now: gemini-3.6-flash
--
-- This migration updates all hotels whose model_config references a
-- deprecated Gemini model string to use gemini-3.6-flash instead.
-- Safe to run multiple times (idempotent — only updates matching rows).
-- ══════════════════════════════════════════════════════════════════════════════

-- Fix hotels with deprecated Gemini model strings
UPDATE hotels
SET model_config = jsonb_set(model_config, '{model}', '"gemini-3.6-flash"')
WHERE model_config IS NOT NULL
  AND model_config::jsonb->>'provider' = 'gemini'
  AND model_config::jsonb->>'model' IN (
    'gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash',
    'gemini-2.5-pro', 'gemini-2.0-pro', 'gemini-1.5-pro'
  );

-- Also fix hotels still set to xai/groq/grok providers (from migration 071)
UPDATE hotels
SET model_config = '{"provider":"gemini","model":"gemini-3.6-flash"}'::jsonb
WHERE model_config IS NOT NULL
  AND model_config::jsonb->>'provider' IN ('xai', 'grok', 'groq');
