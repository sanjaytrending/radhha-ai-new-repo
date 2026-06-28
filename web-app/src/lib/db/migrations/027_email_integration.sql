-- Migration 027: Email Integration DDL (Email Logs & Background Job Type)

-- 1. Create email_logs table
CREATE TABLE IF NOT EXISTS email_logs (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    hotel_id    UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    send_status VARCHAR(50) NOT NULL CHECK (send_status IN ('sent', 'failed')),
    provider    VARCHAR(50) NOT NULL CHECK (provider IN ('resend', 'smtp')),
    recipient   VARCHAR(255) NOT NULL,
    subject     VARCHAR(255) NOT NULL,
    error       TEXT,
    timestamp   TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- Index for multi-tenant isolation and sorting
CREATE INDEX IF NOT EXISTS idx_email_logs_hotel ON email_logs(hotel_id);
CREATE INDEX IF NOT EXISTS idx_email_logs_timestamp ON email_logs(timestamp DESC);

-- Enable Row-Level Security
ALTER TABLE email_logs ENABLE ROW LEVEL SECURITY;

-- Tenant Isolation Policy
DROP POLICY IF EXISTS email_logs_isolation ON email_logs;
CREATE POLICY email_logs_isolation ON email_logs
    FOR ALL
    USING (hotel_id = CAST(current_setting('app.current_hotel_id', true) AS UUID));

-- 2. Modify background_jobs job_type CHECK constraint to support 'send_email'
ALTER TABLE background_jobs DROP CONSTRAINT IF EXISTS background_jobs_job_type_check;
ALTER TABLE background_jobs ADD CONSTRAINT background_jobs_job_type_check 
    CHECK (job_type IN ('media_processing', 'virus_scanning', 'voice_transcription', 'template_sync', 'generate_report', 'send_email'));
