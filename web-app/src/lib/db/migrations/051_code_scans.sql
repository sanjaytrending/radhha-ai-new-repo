-- Phase 4: Enterprise Security Analyzer — Code Scan Tables
-- Migration: 051_code_scans.sql
-- These tables are admin-global (no tenant isolation).

-- 1. code_scans: Stores scan metadata
CREATE TABLE IF NOT EXISTS code_scans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed')),
  scanner_version TEXT NOT NULL DEFAULT '1.0.0',
  rules_version TEXT NOT NULL DEFAULT '1.0.0',
  triggered_by TEXT, -- user email who triggered
  branch TEXT,
  git_commit TEXT,
  total_files INTEGER NOT NULL DEFAULT 0,
  total_findings INTEGER NOT NULL DEFAULT 0,
  critical_count INTEGER NOT NULL DEFAULT 0,
  high_count INTEGER NOT NULL DEFAULT 0,
  medium_count INTEGER NOT NULL DEFAULT 0,
  low_count INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER
);

-- 2. code_scan_findings: Stores individual findings per scan
CREATE TABLE IF NOT EXISTS code_scan_findings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scan_id UUID NOT NULL REFERENCES code_scans(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,
  line_number INTEGER NOT NULL,
  rule_id TEXT NOT NULL,
  category TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low')),
  confidence TEXT NOT NULL CHECK (confidence IN ('high', 'medium', 'low')),
  message TEXT NOT NULL,
  snippet TEXT,
  recommendation TEXT,
  cwe TEXT,
  owasp TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'dismissed', 'false_positive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Indexes for query performance
CREATE INDEX IF NOT EXISTS idx_code_scan_findings_scan_id ON code_scan_findings(scan_id);
CREATE INDEX IF NOT EXISTS idx_code_scan_findings_severity ON code_scan_findings(severity);
CREATE INDEX IF NOT EXISTS idx_code_scan_findings_rule_id ON code_scan_findings(rule_id);
CREATE INDEX IF NOT EXISTS idx_code_scan_findings_status ON code_scan_findings(status);
CREATE INDEX IF NOT EXISTS idx_code_scan_findings_file_path ON code_scan_findings(file_path);
CREATE INDEX IF NOT EXISTS idx_code_scans_status ON code_scans(status);
CREATE INDEX IF NOT EXISTS idx_code_scans_started_at ON code_scans(started_at DESC);

-- 4. Enable RLS (access controlled via API RBAC, not tenant policies)
ALTER TABLE code_scans ENABLE ROW LEVEL SECURITY;
ALTER TABLE code_scan_findings ENABLE ROW LEVEL SECURITY;

-- Allow the application role to access these tables without tenant context
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'radha_app') THEN
    -- code_scans policies
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'code_scans' AND policyname = 'code_scans_app_all') THEN
      EXECUTE 'CREATE POLICY code_scans_app_all ON code_scans FOR ALL TO radha_app USING (true) WITH CHECK (true)';
    END IF;
    -- code_scan_findings policies
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'code_scan_findings' AND policyname = 'code_scan_findings_app_all') THEN
      EXECUTE 'CREATE POLICY code_scan_findings_app_all ON code_scan_findings FOR ALL TO radha_app USING (true) WITH CHECK (true)';
    END IF;

    -- Grant permissions
    GRANT SELECT, INSERT, UPDATE, DELETE ON code_scans TO radha_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON code_scan_findings TO radha_app;
  END IF;
END $$;
