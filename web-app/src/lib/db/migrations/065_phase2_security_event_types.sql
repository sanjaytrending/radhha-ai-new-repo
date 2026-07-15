-- Migration: Expand security_events.event_type allowed values for isolation and audit observability
-- Created for Authentication Isolation Phase 2

ALTER TABLE security_events DROP CONSTRAINT IF EXISTS security_events_event_type_check;
ALTER TABLE security_events ADD CONSTRAINT security_events_event_type_check CHECK (event_type IN (
    'failed_login', 'suspicious_login', 'csrf_violation', 
    'invalid_webhook_signature', 'permission_denial', 
    'session_hijack_attempt', 'rate_limit_violation', 
    'api_abuse_detected', 'excessive_file_uploads',
    'session_created', 'session_revoked', 'impersonation_start', 
    'impersonation_end', 'token_refresh', 'cookie_rejected', 'jwt_invalid'
));
