-- Radha AI — Phase 7 Enterprise Automation Platform
-- Migration 059: Workflow Engine, Scheduler, Event Bus, Notification Automation,
-- Approval Engine, SLA Management, Integration Center, Automation Analytics
--
-- This migration requires 058_phase6_enterprise_saas.sql to be applied first.
-- All tables have RLS with tenant isolation where applicable.
-- Global (cross-tenant) tables use `app.current_hotel_id = '00000000-0000-0000-0000-000000000000'` for super admin.

BEGIN;

-- ============================================================================
-- MODULE 7A — Enterprise Workflow Engine
-- ============================================================================

-- Workflow definitions (templates)
CREATE TABLE IF NOT EXISTS workflow_definitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  category VARCHAR(100) DEFAULT 'general',
  tags TEXT[] DEFAULT '{}',
  is_system BOOLEAN DEFAULT false,
  is_active BOOLEAN DEFAULT true,
  version INT NOT NULL DEFAULT 1,
  status VARCHAR(50) DEFAULT 'draft' CHECK (status IN ('draft','active','paused','archived')),
  config JSONB DEFAULT '{}'::jsonb,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Workflow versions (immutable snapshots)
CREATE TABLE IF NOT EXISTS workflow_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id UUID REFERENCES workflow_definitions(id) ON DELETE CASCADE,
  version INT NOT NULL,
  steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  edges JSONB DEFAULT '[]'::jsonb,
  variables JSONB DEFAULT '{}'::jsonb,
  config JSONB DEFAULT '{}'::jsonb,
  changelog TEXT,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(workflow_id, version)
);

-- Workflow executions (runtime instances)
CREATE TABLE IF NOT EXISTS workflow_executions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id UUID REFERENCES workflow_definitions(id) ON DELETE CASCADE,
  workflow_version_id UUID REFERENCES workflow_versions(id) ON DELETE SET NULL,
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  status VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending','running','paused','waiting_approval','completed','failed','cancelled','rolled_back')),
  trigger_type VARCHAR(50) DEFAULT 'manual' CHECK (trigger_type IN ('manual','scheduled','event','webhook','api','child')),
  trigger_data JSONB DEFAULT '{}'::jsonb,
  context JSONB DEFAULT '{}'::jsonb,
  variables JSONB DEFAULT '{}'::jsonb,
  current_step_id UUID,
  error_message TEXT,
  error_stack TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  duration_ms INT,
  correlation_id VARCHAR(255),
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Workflow step attempts (detailed step execution)
CREATE TABLE IF NOT EXISTS workflow_step_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  execution_id UUID REFERENCES workflow_executions(id) ON DELETE CASCADE,
  step_id VARCHAR(255) NOT NULL,
  step_type VARCHAR(100) NOT NULL,
  step_label VARCHAR(255),
  status VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending','running','completed','failed','skipped','waiting_approval','rolled_back')),
  input JSONB DEFAULT '{}'::jsonb,
  output JSONB DEFAULT '{}'::jsonb,
  error_message TEXT,
  error_stack TEXT,
  attempt_number INT DEFAULT 1,
  max_attempts INT DEFAULT 3,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  duration_ms INT,
  assigned_to UUID REFERENCES users(id),
  approval_status VARCHAR(50) CHECK (approval_status IN ('pending','approved','rejected','escalated')),
  approval_comment TEXT,
  rollback_status VARCHAR(50) CHECK (rollback_status IN ('none','pending','completed','failed')),
  metadata JSONB DEFAULT '{}'::jsonb
);

CREATE INDEX idx_workflow_definitions_hotel ON workflow_definitions(hotel_id);
CREATE INDEX idx_workflow_definitions_category ON workflow_definitions(category);
CREATE INDEX idx_workflow_versions_workflow ON workflow_versions(workflow_id);
CREATE INDEX idx_workflow_executions_hotel ON workflow_executions(hotel_id);
CREATE INDEX idx_workflow_executions_status ON workflow_executions(status);
CREATE INDEX idx_workflow_executions_trigger ON workflow_executions(trigger_type);
CREATE INDEX idx_workflow_executions_correlation ON workflow_executions(correlation_id);
CREATE INDEX idx_workflow_step_attempts_execution ON workflow_step_attempts(execution_id);
CREATE INDEX idx_workflow_step_attempts_status ON workflow_step_attempts(status);

-- ============================================================================
-- MODULE 7B — Enterprise Scheduler
-- ============================================================================

CREATE TABLE IF NOT EXISTS scheduled_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  job_type VARCHAR(100) NOT NULL CHECK (job_type IN ('cron','recurring','one_time','delayed','calendar')),
  status VARCHAR(50) DEFAULT 'active' CHECK (status IN ('active','paused','completed','failed','cancelled','archived')),
  priority INT DEFAULT 5 CHECK (priority BETWEEN 0 AND 10),
  cron_expression VARCHAR(100),
  recurring_interval VARCHAR(50),
  timezone VARCHAR(100) DEFAULT 'UTC',
  start_at TIMESTAMPTZ,
  end_at TIMESTAMPTZ,
  last_run_at TIMESTAMPTZ,
  next_run_at TIMESTAMPTZ,
  max_runs INT,
  run_count INT DEFAULT 0,
  max_retries INT DEFAULT 3,
  retry_delay_seconds INT DEFAULT 60,
  concurrency_limit INT DEFAULT 1,
  payload JSONB DEFAULT '{}'::jsonb,
  config JSONB DEFAULT '{}'::jsonb,
  tags TEXT[] DEFAULT '{}',
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS scheduled_job_executions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID REFERENCES scheduled_jobs(id) ON DELETE CASCADE,
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  status VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending','running','completed','failed','cancelled','missed')),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  duration_ms INT,
  error_message TEXT,
  error_stack TEXT,
  attempt INT DEFAULT 1,
  max_attempts INT DEFAULT 3,
  trigger_type VARCHAR(50) DEFAULT 'scheduled',
  payload JSONB DEFAULT '{}'::jsonb,
  output JSONB DEFAULT '{}'::jsonb,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_scheduled_jobs_hotel ON scheduled_jobs(hotel_id);
CREATE INDEX idx_scheduled_jobs_status ON scheduled_jobs(status);
CREATE INDEX idx_scheduled_jobs_next_run ON scheduled_jobs(next_run_at) WHERE status = 'active';
CREATE INDEX idx_scheduled_jobs_type ON scheduled_jobs(job_type);
CREATE INDEX idx_scheduled_job_executions_job ON scheduled_job_executions(job_id);
CREATE INDEX idx_scheduled_job_executions_status ON scheduled_job_executions(status);

-- ============================================================================
-- MODULE 7C — Event Bus
-- ============================================================================

CREATE TABLE IF NOT EXISTS event_bus_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  event_type VARCHAR(255) NOT NULL,
  event_pattern VARCHAR(255),
  destination_type VARCHAR(50) NOT NULL CHECK (destination_type IN ('webhook','workflow','notification','slack','email','internal')),
  destination_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  filters JSONB DEFAULT '{}'::jsonb,
  status VARCHAR(50) DEFAULT 'active' CHECK (status IN ('active','paused','disabled','error')),
  retry_policy JSONB DEFAULT '{"max_retries":3,"backoff":"exponential","initial_delay_ms":1000}'::jsonb,
  rate_limit INT,
  rate_window_seconds INT DEFAULT 60,
  last_delivered_at TIMESTAMPTZ,
  last_error TEXT,
  delivery_count INT DEFAULT 0,
  failure_count INT DEFAULT 0,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS event_bus_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type VARCHAR(255) NOT NULL,
  source VARCHAR(255) NOT NULL,
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  correlation_id VARCHAR(255),
  causation_id VARCHAR(255),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  metadata JSONB DEFAULT '{}'::jsonb,
  priority INT DEFAULT 5 CHECK (priority BETWEEN 0 AND 10),
  status VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending','delivered','failed','expired','replayed')),
  retry_count INT DEFAULT 0,
  max_retries INT DEFAULT 3,
  last_error TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  delivered_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS event_bus_dlq (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID REFERENCES event_bus_events(id) ON DELETE SET NULL,
  subscription_id UUID REFERENCES event_bus_subscriptions(id) ON DELETE SET NULL,
  event_type VARCHAR(255) NOT NULL,
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_message TEXT,
  error_stack TEXT,
  retry_count INT DEFAULT 0,
  max_retries INT DEFAULT 3,
  status VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending','resolved','dead')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX idx_event_subscriptions_hotel ON event_bus_subscriptions(hotel_id);
CREATE INDEX idx_event_subscriptions_type ON event_bus_subscriptions(event_type);
CREATE INDEX idx_event_subscriptions_status ON event_bus_subscriptions(status);
CREATE INDEX idx_event_bus_events_type ON event_bus_events(event_type);
CREATE INDEX idx_event_bus_events_hotel ON event_bus_events(hotel_id);
CREATE INDEX idx_event_bus_events_correlation ON event_bus_events(correlation_id);
CREATE INDEX idx_event_bus_events_status ON event_bus_events(status);
CREATE INDEX idx_event_bus_events_created ON event_bus_events(created_at);
CREATE INDEX idx_event_bus_dlq_hotel ON event_bus_dlq(hotel_id);
CREATE INDEX idx_event_bus_dlq_status ON event_bus_dlq(status);

-- ============================================================================
-- MODULE 7D — Notification Automation
-- ============================================================================

CREATE TABLE IF NOT EXISTS notification_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  event_type VARCHAR(255) NOT NULL,
  conditions JSONB DEFAULT '{}'::jsonb,
  channels VARCHAR(50)[] DEFAULT '{"in_app"}'::varchar[],
  template_id TEXT,
  priority INT DEFAULT 5 CHECK (priority BETWEEN 0 AND 10),
  rate_limit INT,
  rate_window_seconds INT DEFAULT 300,
  quiet_hours JSONB DEFAULT '{}'::jsonb,
  status VARCHAR(50) DEFAULT 'active' CHECK (status IN ('active','paused','disabled')),
  cooldown_seconds INT DEFAULT 0,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notification_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  channel VARCHAR(50) NOT NULL CHECK (channel IN ('email','whatsapp','sms','push','in_app','webhook')),
  subject VARCHAR(500),
  body_template TEXT NOT NULL,
  variables JSONB DEFAULT '[]'::jsonb,
  mime_type VARCHAR(100) DEFAULT 'text/plain',
  status VARCHAR(50) DEFAULT 'active' CHECK (status IN ('active','draft','archived')),
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notification_delivery_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  rule_id UUID REFERENCES notification_rules(id) ON DELETE SET NULL,
  template_id UUID REFERENCES notification_templates(id) ON DELETE SET NULL,
  channel VARCHAR(50) NOT NULL,
  recipient VARCHAR(500) NOT NULL,
  subject VARCHAR(500),
  body TEXT,
  status VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending','sent','delivered','failed','bounced','read','clicked')),
  provider_message_id VARCHAR(255),
  error_message TEXT,
  attempt_count INT DEFAULT 1,
  max_attempts INT DEFAULT 3,
  sent_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  read_at TIMESTAMPTZ,
  metadata JSONB DEFAULT '{}'::jsonb,
  correlation_id VARCHAR(255),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_notification_rules_hotel ON notification_rules(hotel_id);
CREATE INDEX idx_notification_rules_event ON notification_rules(event_type);
CREATE INDEX idx_notification_templates_hotel ON notification_templates(hotel_id);
CREATE INDEX idx_notification_templates_channel ON notification_templates(channel);
CREATE INDEX idx_notification_delivery_hotel ON notification_delivery_log(hotel_id);
CREATE INDEX idx_notification_delivery_status ON notification_delivery_log(status);
CREATE INDEX idx_notification_delivery_created ON notification_delivery_log(created_at);
CREATE INDEX idx_notification_delivery_correlation ON notification_delivery_log(correlation_id);

-- ============================================================================
-- MODULE 7E — Approval Engine
-- ============================================================================

CREATE TABLE IF NOT EXISTS approval_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  title VARCHAR(500) NOT NULL,
  description TEXT,
  entity_type VARCHAR(100) NOT NULL,
  entity_id UUID,
  request_type VARCHAR(100) NOT NULL,
  config JSONB DEFAULT '{}'::jsonb,
  status VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','escalated','expired','cancelled')),
  approval_strategy VARCHAR(50) DEFAULT 'any' CHECK (approval_strategy IN ('any','all','sequential','parallel')),
  escalation_minutes INT,
  expires_at TIMESTAMPTZ,
  current_step INT DEFAULT 1,
  total_steps INT DEFAULT 1,
  requested_by UUID REFERENCES users(id),
  requested_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  decisions JSONB DEFAULT '[]'::jsonb,
  metadata JSONB DEFAULT '{}'::jsonb,
  correlation_id VARCHAR(255)
);

CREATE TABLE IF NOT EXISTS approval_assignees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  approval_id UUID REFERENCES approval_requests(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  step INT DEFAULT 1,
  status VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','delegated','escalated','skipped')),
  comment TEXT,
  assigned_at TIMESTAMPTZ DEFAULT NOW(),
  responded_at TIMESTAMPTZ,
  delegated_to UUID REFERENCES users(id),
  delegation_reason TEXT,
  UNIQUE(approval_id, user_id, step)
);

CREATE INDEX idx_approval_requests_hotel ON approval_requests(hotel_id);
CREATE INDEX idx_approval_requests_status ON approval_requests(status);
CREATE INDEX idx_approval_requests_entity ON approval_requests(entity_type, entity_id);
CREATE INDEX idx_approval_assignees_approval ON approval_assignees(approval_id);
CREATE INDEX idx_approval_assignees_user ON approval_assignees(user_id);

-- ============================================================================
-- MODULE 7F — SLA Management
-- ============================================================================

CREATE TABLE IF NOT EXISTS sla_policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  entity_type VARCHAR(100) NOT NULL,
  priority VARCHAR(50) DEFAULT 'normal' CHECK (priority IN ('critical','high','normal','low')),
  response_time_minutes INT NOT NULL,
  resolution_time_minutes INT NOT NULL,
  escalation_rule JSONB DEFAULT '{}'::jsonb,
  business_hours_only BOOLEAN DEFAULT false,
  business_hours JSONB DEFAULT '{"start":"09:00","end":"18:00","timezone":"UTC","days":[1,2,3,4,5]}'::jsonb,
  notification_channels VARCHAR(50)[] DEFAULT '{"in_app","email"}'::varchar[],
  status VARCHAR(50) DEFAULT 'active' CHECK (status IN ('active','paused','archived')),
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sla_tracking (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sla_policy_id UUID REFERENCES sla_policies(id) ON DELETE CASCADE,
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  entity_type VARCHAR(100) NOT NULL,
  entity_id UUID NOT NULL,
  status VARCHAR(50) DEFAULT 'active' CHECK (status IN ('active','breached','resolved','closed')),
  response_deadline TIMESTAMPTZ NOT NULL,
  resolution_deadline TIMESTAMPTZ NOT NULL,
  first_response_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  response_breached BOOLEAN DEFAULT false,
  resolution_breached BOOLEAN DEFAULT false,
  breach_count INT DEFAULT 0,
  escalation_level INT DEFAULT 0,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sla_breaches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sla_tracking_id UUID REFERENCES sla_tracking(id) ON DELETE CASCADE,
  sla_policy_id UUID REFERENCES sla_policies(id) ON DELETE CASCADE,
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  breach_type VARCHAR(50) NOT NULL CHECK (breach_type IN ('response','resolution','both')),
  severity VARCHAR(50) DEFAULT 'warning' CHECK (severity IN ('info','warning','critical','breach')),
  details JSONB DEFAULT '{}'::jsonb,
  notification_sent BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_sla_policies_hotel ON sla_policies(hotel_id);
CREATE INDEX idx_sla_tracking_hotel ON sla_tracking(hotel_id);
CREATE INDEX idx_sla_tracking_entity ON sla_tracking(entity_type, entity_id);
CREATE INDEX idx_sla_tracking_status ON sla_tracking(status);
CREATE INDEX idx_sla_breaches_tracking ON sla_breaches(sla_tracking_id);

-- ============================================================================
-- MODULE 7G — Integration Center
-- ============================================================================

CREATE TABLE IF NOT EXISTS integration_endpoints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  type VARCHAR(50) NOT NULL CHECK (type IN ('rest','webhook','oauth','import','export','custom')),
  provider VARCHAR(100),
  base_url VARCHAR(500),
  auth_type VARCHAR(50) DEFAULT 'api_key' CHECK (auth_type IN ('api_key','oauth2','basic','bearer','custom','none')),
  auth_config JSONB DEFAULT '{}'::jsonb,
  rate_limit INT DEFAULT 60,
  rate_window_seconds INT DEFAULT 60,
  timeout_ms INT DEFAULT 30000,
  retry_policy JSONB DEFAULT '{"max_retries":3,"backoff":"exponential","initial_delay_ms":1000}'::jsonb,
  headers JSONB DEFAULT '{}'::jsonb,
  status VARCHAR(50) DEFAULT 'active' CHECK (status IN ('active','inactive','error')),
  last_health_check_at TIMESTAMPTZ,
  health_status VARCHAR(50) DEFAULT 'unknown' CHECK (health_status IN ('healthy','degraded','down','unknown')),
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS integration_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  endpoint_id UUID REFERENCES integration_endpoints(id) ON DELETE CASCADE,
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  direction VARCHAR(10) CHECK (direction IN ('inbound','outbound')),
  request_method VARCHAR(10),
  request_url TEXT,
  request_headers JSONB DEFAULT '{}'::jsonb,
  request_body TEXT,
  response_status INT,
  response_headers JSONB DEFAULT '{}'::jsonb,
  response_body TEXT,
  status VARCHAR(50) DEFAULT 'success' CHECK (status IN ('success','error','timeout','rate_limited')),
  error_message TEXT,
  duration_ms INT,
  correlation_id VARCHAR(255),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS integration_api_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  key_hash VARCHAR(255) NOT NULL,
  key_prefix VARCHAR(20) NOT NULL,
  permissions JSONB DEFAULT '[]'::jsonb,
  scopes JSONB DEFAULT '[]'::jsonb,
  rate_limit INT,
  expires_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ,
  status VARCHAR(50) DEFAULT 'active' CHECK (status IN ('active','revoked','expired')),
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_integration_endpoints_hotel ON integration_endpoints(hotel_id);
CREATE INDEX idx_integration_endpoints_type ON integration_endpoints(type);
CREATE INDEX idx_integration_logs_endpoint ON integration_logs(endpoint_id);
CREATE INDEX idx_integration_logs_hotel ON integration_logs(hotel_id);
CREATE INDEX idx_integration_logs_status ON integration_logs(status);
CREATE INDEX idx_integration_api_keys_hotel ON integration_api_keys(hotel_id);
CREATE INDEX idx_integration_api_keys_prefix ON integration_api_keys(key_prefix);

-- ============================================================================
-- MODULE 7H — Circuit Breaker (part of Retry & Recovery)
-- ============================================================================

CREATE TABLE IF NOT EXISTS circuit_breaker_states (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  circuit_name VARCHAR(255) NOT NULL,
  state VARCHAR(50) DEFAULT 'closed' CHECK (state IN ('closed','open','half_open')),
  failure_count INT DEFAULT 0,
  success_count INT DEFAULT 0,
  threshold INT DEFAULT 5,
  recovery_timeout_ms INT DEFAULT 30000,
  half_open_max_requests INT DEFAULT 3,
  last_failure_at TIMESTAMPTZ,
  last_success_at TIMESTAMPTZ,
  last_state_change_at TIMESTAMPTZ DEFAULT NOW(),
  last_error TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(hotel_id, circuit_name)
);

CREATE INDEX idx_circuit_breaker_hotel ON circuit_breaker_states(hotel_id);
CREATE INDEX idx_circuit_breaker_state ON circuit_breaker_states(state);

-- ============================================================================
-- MODULE 7I — Automation Metrics
-- ============================================================================

CREATE TABLE IF NOT EXISTS automation_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  metric_date DATE NOT NULL DEFAULT CURRENT_DATE,
  metric_type VARCHAR(100) NOT NULL CHECK (metric_type IN (
    'workflow_success_rate','workflow_failure_rate','workflow_avg_runtime',
    'scheduler_queue_depth','scheduler_missed_jobs',
    'event_bus_throughput','event_bus_dlq_depth',
    'notification_success_rate','notification_throughput',
    'approval_avg_time','approval_pending_count',
    'sla_breach_count','sla_compliance_rate',
    'integration_success_rate','integration_avg_latency',
    'circuit_breaker_open_count',
    'worker_throughput','worker_failure_rate',
    'retry_queue_depth','dlq_depth'
  )),
  metric_value DECIMAL(20,4) NOT NULL,
  metric_unit VARCHAR(50),
  dimensions JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(hotel_id, metric_date, metric_type)
);

CREATE INDEX idx_automation_metrics_hotel ON automation_metrics(hotel_id);
CREATE INDEX idx_automation_metrics_date ON automation_metrics(metric_date);
CREATE INDEX idx_automation_metrics_type ON automation_metrics(metric_type);

-- ============================================================================
-- ENHANCED AUDIT EVENTS (Module 7K)
-- ============================================================================

-- Extend existing audit_logs with automation-specific fields
ALTER TABLE IF EXISTS audit_logs
  ADD COLUMN IF NOT EXISTS correlation_id VARCHAR(255),
  ADD COLUMN IF NOT EXISTS execution_id UUID,
  ADD COLUMN IF NOT EXISTS entity_type VARCHAR(100),
  ADD COLUMN IF NOT EXISTS previous_state JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS new_state JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS device_info JSONB DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_audit_logs_correlation ON audit_logs(correlation_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_execution ON audit_logs(execution_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type);

-- ============================================================================
-- UPGRADE EXISTING QUEUE TABLES (Module 7H)
-- ============================================================================

-- Add circuit_breaker tracking to retry_queue
ALTER TABLE IF EXISTS retry_queue
  ADD COLUMN IF NOT EXISTS circuit_name VARCHAR(255),
  ADD COLUMN IF NOT EXISTS correlation_id VARCHAR(255);

-- ============================================================================
-- RLS POLICIES
-- ============================================================================

-- Enable RLS on all new tables
ALTER TABLE workflow_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE workflow_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE workflow_executions ENABLE ROW LEVEL SECURITY;
ALTER TABLE workflow_step_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE scheduled_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE scheduled_job_executions ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_bus_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_bus_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_bus_dlq ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_delivery_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE approval_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE approval_assignees ENABLE ROW LEVEL SECURITY;
ALTER TABLE sla_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE sla_tracking ENABLE ROW LEVEL SECURITY;
ALTER TABLE sla_breaches ENABLE ROW LEVEL SECURITY;
ALTER TABLE integration_endpoints ENABLE ROW LEVEL SECURITY;
ALTER TABLE integration_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE integration_api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE circuit_breaker_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE automation_metrics ENABLE ROW LEVEL SECURITY;

-- RLS Policies: tenant isolation via app.current_hotel_id
-- For hotel-scoped tables: allow access where hotel_id matches session context or user is Super Admin
CREATE OR REPLACE FUNCTION automation_is_tenant_accessible()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN (
    current_setting('app.current_hotel_id', true) = hotel_id::text
    OR current_setting('app.current_hotel_id', true) = '00000000-0000-0000-0000-000000000000'
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- Workflow definitions
CREATE POLICY tenant_isolation ON workflow_definitions FOR ALL
  USING (automation_is_tenant_accessible());

-- Workflow versions
CREATE POLICY tenant_isolation ON workflow_versions FOR ALL
  USING (EXISTS (SELECT 1 FROM workflow_definitions w WHERE w.id = workflow_id AND automation_is_tenant_accessible()));

-- Workflow executions
CREATE POLICY tenant_isolation ON workflow_executions FOR ALL
  USING (automation_is_tenant_accessible());

-- Workflow step attempts (via execution -> workflow -> hotel)
CREATE POLICY tenant_isolation ON workflow_step_attempts FOR ALL
  USING (EXISTS (SELECT 1 FROM workflow_executions e WHERE e.id = execution_id AND automation_is_tenant_accessible()));

-- Scheduled jobs
CREATE POLICY tenant_isolation ON scheduled_jobs FOR ALL
  USING (automation_is_tenant_accessible());

-- Scheduled job executions
CREATE POLICY tenant_isolation ON scheduled_job_executions FOR ALL
  USING (automation_is_tenant_accessible());

-- Event bus subscriptions
CREATE POLICY tenant_isolation ON event_bus_subscriptions FOR ALL
  USING (automation_is_tenant_accessible());

-- Event bus events
CREATE POLICY tenant_isolation ON event_bus_events FOR ALL
  USING (automation_is_tenant_accessible());

-- Event bus DLQ
CREATE POLICY tenant_isolation ON event_bus_dlq FOR ALL
  USING (automation_is_tenant_accessible());

-- Notification rules
CREATE POLICY tenant_isolation ON notification_rules FOR ALL
  USING (automation_is_tenant_accessible());

-- Notification templates
CREATE POLICY tenant_isolation ON notification_templates FOR ALL
  USING (automation_is_tenant_accessible());

-- Notification delivery log
CREATE POLICY tenant_isolation ON notification_delivery_log FOR ALL
  USING (automation_is_tenant_accessible());

-- Approval requests
CREATE POLICY tenant_isolation ON approval_requests FOR ALL
  USING (automation_is_tenant_accessible());

-- Approval assignees
CREATE POLICY tenant_isolation ON approval_assignees FOR ALL
  USING (EXISTS (SELECT 1 FROM approval_requests a WHERE a.id = approval_id AND automation_is_tenant_accessible()));

-- SLA policies
CREATE POLICY tenant_isolation ON sla_policies FOR ALL
  USING (automation_is_tenant_accessible());

-- SLA tracking
CREATE POLICY tenant_isolation ON sla_tracking FOR ALL
  USING (automation_is_tenant_accessible());

-- SLA breaches
CREATE POLICY tenant_isolation ON sla_breaches FOR ALL
  USING (automation_is_tenant_accessible());

-- Integration endpoints
CREATE POLICY tenant_isolation ON integration_endpoints FOR ALL
  USING (automation_is_tenant_accessible());

-- Integration logs
CREATE POLICY tenant_isolation ON integration_logs FOR ALL
  USING (automation_is_tenant_accessible());

-- Integration API keys
CREATE POLICY tenant_isolation ON integration_api_keys FOR ALL
  USING (automation_is_tenant_accessible());

-- Circuit breaker states
CREATE POLICY tenant_isolation ON circuit_breaker_states FOR ALL
  USING (automation_is_tenant_accessible());

-- Automation metrics
CREATE POLICY tenant_isolation ON automation_metrics FOR ALL
  USING (automation_is_tenant_accessible());

-- Grant access to radha_app role
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO radha_app;

-- ============================================================================
-- SECURITY DEFINER FUNCTIONS
-- ============================================================================

-- Function to fetch next scheduled job (bypasses RLS for worker)
CREATE OR REPLACE FUNCTION fetch_next_scheduled_job()
RETURNS SETOF scheduled_jobs
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  job_record scheduled_jobs%ROWTYPE;
BEGIN
  SELECT * INTO job_record
  FROM scheduled_jobs
  WHERE status = 'active'
    AND next_run_at <= NOW()
    AND run_count < max_runs
  ORDER BY priority DESC, next_run_at ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF FOUND THEN
    RETURN NEXT job_record;
  END IF;

  RETURN;
END;
$$;

-- Function to log automation audit event
CREATE OR REPLACE FUNCTION log_automation_audit(
  p_hotel_id UUID,
  p_user_id UUID,
  p_action VARCHAR(255),
  p_entity_type VARCHAR(100),
  p_entity_id UUID,
  p_previous_state JSONB DEFAULT '{}',
  p_new_state JSONB DEFAULT '{}',
  p_correlation_id VARCHAR(255) DEFAULT NULL,
  p_execution_id UUID DEFAULT NULL,
  p_ip_address VARCHAR(45) DEFAULT NULL,
  p_details JSONB DEFAULT '{}'
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_id UUID;
BEGIN
  INSERT INTO audit_logs (
    hotel_id, user_id, action, entity_type, entity_id,
    previous_state, new_state, correlation_id, execution_id,
    ip_address, details, created_at
  ) VALUES (
    p_hotel_id, p_user_id, p_action, p_entity_type, p_entity_id,
    p_previous_state, p_new_state, p_correlation_id, p_execution_id,
    p_ip_address, p_details, NOW()
  ) RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

-- Function to record automation metrics
CREATE OR REPLACE FUNCTION record_automation_metric(
  p_hotel_id UUID,
  p_metric_type VARCHAR(100),
  p_metric_value DECIMAL,
  p_metric_unit VARCHAR(50) DEFAULT NULL,
  p_dimensions JSONB DEFAULT '{}'
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  INSERT INTO automation_metrics (hotel_id, metric_type, metric_value, metric_unit, dimensions)
  VALUES (p_hotel_id, p_metric_type, p_metric_value, p_metric_unit, p_dimensions)
  ON CONFLICT (hotel_id, metric_date, metric_type)
  DO UPDATE SET metric_value = EXCLUDED.metric_value, dimensions = EXCLUDED.dimensions;
END;
$$;

-- Function to cleanup expired automation data
CREATE OR REPLACE FUNCTION cleanup_automation_data()
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  deleted_count INT := 0;
BEGIN
  -- Cleanup expired approval requests
  DELETE FROM approval_requests WHERE expires_at < NOW() - INTERVAL '90 days';
  deleted_count := deleted_count + 1;

  -- Cleanup old event bus events
  DELETE FROM event_bus_events WHERE created_at < NOW() - INTERVAL '30 days';
  deleted_count := deleted_count + 1;

  -- Cleanup resolved DLQ items
  DELETE FROM event_bus_dlq WHERE resolved_at < NOW() - INTERVAL '30 days';
  deleted_count := deleted_count + 1;

  -- Cleanup old integration logs
  DELETE FROM integration_logs WHERE created_at < NOW() - INTERVAL '90 days';
  deleted_count := deleted_count + 1;

  -- Cleanup old workflow executions
  DELETE FROM workflow_executions WHERE created_at < NOW() - INTERVAL '90 days' AND status IN ('completed','failed','cancelled');
  deleted_count := deleted_count + 1;

  RETURN deleted_count;
END;
$$;

-- Grant execute on functions
GRANT EXECUTE ON FUNCTION fetch_next_scheduled_job() TO radha_app;
GRANT EXECUTE ON FUNCTION log_automation_audit(UUID, UUID, VARCHAR, VARCHAR, UUID, JSONB, JSONB, VARCHAR, UUID, VARCHAR, JSONB) TO radha_app;
GRANT EXECUTE ON FUNCTION record_automation_metric(UUID, VARCHAR, DECIMAL, VARCHAR, JSONB) TO radha_app;
GRANT EXECUTE ON FUNCTION cleanup_automation_data() TO radha_app;

COMMIT;
