-- Migration 041: Add performance tracking columns to ai_token_logs
ALTER TABLE ai_token_logs ADD COLUMN IF NOT EXISTS response_time_ms INTEGER;
ALTER TABLE ai_token_logs ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'success';
ALTER TABLE ai_token_logs ADD COLUMN IF NOT EXISTS error_message TEXT;
ALTER TABLE ai_token_logs ADD COLUMN IF NOT EXISTS fallback_count INTEGER DEFAULT 0;
