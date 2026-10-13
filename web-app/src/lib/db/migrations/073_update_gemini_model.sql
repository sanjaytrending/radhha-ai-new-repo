-- Migration 073_update_gemini_model.sql
-- ─────────────────────────────────────────────────────────────────────────────
-- Updates all hotels configured with legacy/deprecated Gemini models to gemini-3.6-flash.
-- ─────────────────────────────────────────────────────────────────────────────

-- Update hotels whose model_config uses gemini-2.0-flash or gemini-2.5-flash
UPDATE hotels
SET model_config = jsonb_set(
  COALESCE(model_config, '{}'::jsonb),
  '{model}',
  '"gemini-3.6-flash"'
)
WHERE
  model_config IS NOT NULL
  AND model_config->>'provider' = 'gemini'
  AND (model_config->>'model' = 'gemini-2.0-flash' OR model_config->>'model' = 'gemini-2.5-flash');

-- Verify
DO $$
DECLARE
  v_count INT;
BEGIN
  SELECT COUNT(*) INTO v_count
  FROM hotels
  WHERE model_config->>'model' IN ('gemini-2.0-flash', 'gemini-2.5-flash');

  IF v_count > 0 THEN
    RAISE WARNING '[073] % hotel(s) still have deprecated Gemini models — check migration', v_count;
  ELSE
    RAISE NOTICE '[073] All hotels updated to gemini-3.6-flash';
  END IF;
END $$;
