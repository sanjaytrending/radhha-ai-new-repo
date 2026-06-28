-- Migration 028: Expand email_logs send_status constraint to support lifecycle tracking

ALTER TABLE email_logs DROP CONSTRAINT IF EXISTS email_logs_send_status_check;
ALTER TABLE email_logs ADD CONSTRAINT email_logs_send_status_check 
  CHECK (send_status IN ('queued', 'processing', 'sent', 'failed'));
