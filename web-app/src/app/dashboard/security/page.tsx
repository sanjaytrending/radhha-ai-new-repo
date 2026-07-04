'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { 
  ShieldAlert, 
  Terminal, 
  Users, 
  Key, 
  RefreshCw, 
  AlertTriangle,
  CheckCircle,
  XCircle,
  Mail,
  Bug,
  Play,
  ChevronDown,
  ChevronRight,
  Search,
  Filter,
  Sparkles,
  FileCode,
  Clock
} from 'lucide-react';

interface SecurityEvent {
  id: string;
  event_type: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  ip_address: string;
  details: any;
  resolved: boolean;
  created_at: string;
}

interface UserSession {
  id: string;
  device_name: string;
  location: string;
  ip_address: string;
  last_active: string;
  created_at: string;
  is_current: boolean;
}

interface AuditLog {
  id: string;
  user_email: string | null;
  action: string;
  entity_type: string;
  timestamp: string;
  metadata: any;
}

interface EmailLog {
  id: string;
  send_status: 'sent' | 'failed';
  provider: 'resend' | 'smtp';
  recipient: string;
  subject: string;
  error: string | null;
  timestamp: string;
}

interface CodeScan {
  id: string;
  started_at: string;
  completed_at: string | null;
  status: 'pending' | 'running' | 'completed' | 'failed';
  scanner_version: string;
  triggered_by: string;
  branch: string | null;
  total_files: number;
  total_findings: number;
  critical_count: number;
  high_count: number;
  medium_count: number;
  low_count: number;
  duration_ms: number | null;
}

interface CodeFinding {
  id: string;
  scan_id: string;
  file_path: string;
  line_number: number;
  rule_id: string;
  category: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  confidence: 'high' | 'medium' | 'low';
  message: string;
  snippet: string | null;
  recommendation: string | null;
  cwe: string | null;
  owasp: string | null;
  status: 'open' | 'dismissed' | 'false_positive';
}

interface AIReview {
  explanation: string;
  exploitScenario: string;
  owaspReference: string;
  suggestedFix: string;
  affectedFiles: string;
}

export default function SecurityDashboard() {
  const router = useRouter();
  const { data: session, status } = useSession({
    required: true,
    onUnauthenticated() {
      router.push('/login');
    },
  });

  const [securityEvents, setSecurityEvents] = useState<SecurityEvent[]>([]);
  const [failedLogins, setFailedLogins] = useState<SecurityEvent[]>([]);
  const [sessions, setSessions] = useState<UserSession[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [emailLogs, setEmailLogs] = useState<EmailLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<'events' | 'logins' | 'sessions' | 'audit' | 'emails' | 'codescan'>('events');

  // Code Scan State
  const [scanHistory, setScanHistory] = useState<CodeScan[]>([]);
  const [activeScan, setActiveScan] = useState<CodeScan | null>(null);
  const [findings, setFindings] = useState<CodeFinding[]>([]);
  const [scanning, setScanning] = useState(false);
  const [expandedFinding, setExpandedFinding] = useState<string | null>(null);
  const [aiReviews, setAiReviews] = useState<Record<string, AIReview>>({});
  const [aiReviewLoading, setAiReviewLoading] = useState<string | null>(null);
  const [findingSearch, setFindingSearch] = useState('');
  const [findingSeverityFilter, setFindingSeverityFilter] = useState<string>('all');
  const [findingSort, setFindingSort] = useState<'severity' | 'file' | 'rule'>('severity');

  const hotelId = (session?.user as any)?.hotel_id;
  const userRole = (session?.user as any)?.role;

  const loadSecurityData = async () => {
    if (!hotelId) return;
    setRefreshing(true);
    try {
      // Fetch security events
      const secRes = await fetch(`/api/security/events?hotelId=${hotelId}`);
      const secData = await secRes.json();
      if (secData.success) {
        setSecurityEvents(secData.events || []);
        const failed = (secData.events || []).filter((e: any) => e.event_type === 'failed_login');
        setFailedLogins(failed);
      }

      // Fetch active sessions
      const sessRes = await fetch('/api/auth/session/revoke');
      const sessData = await sessRes.json();
      if (sessData.success) {
        setSessions(sessData.sessions || []);
      }

      // Fetch audit logs
      const auditRes = await fetch(`/api/dashboard/audit-logs?hotel_id=${hotelId}`);
      const auditData = await auditRes.json();
      if (auditData.success) {
        setAuditLogs(auditData.audit_logs || []);
      }

      // Fetch email logs
      const emailRes = await fetch(`/api/dashboard/email-logs?hotel_id=${hotelId}`);
      const emailData = await emailRes.json();
      if (emailData.success) {
        setEmailLogs(emailData.email_logs || []);
      }
    } catch (err) {
      console.error('Failed to load security dashboard data:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const loadCodeScanData = useCallback(async () => {
    try {
      const res = await fetch('/api/security/analyze');
      const data = await res.json();
      if (data.success && data.scans) {
        setScanHistory(data.scans);
        // Auto-load the latest completed scan
        const latest = data.scans.find((s: CodeScan) => s.status === 'completed');
        if (latest) {
          setActiveScan(latest);
          // Fetch findings for this scan
          const findingsRes = await fetch(`/api/security/analyze/${latest.id}`);
          const findingsData = await findingsRes.json();
          if (findingsData.success) {
            setFindings(findingsData.findings || []);
          }
        }
      }
    } catch (err) {
      console.error('Failed to load code scan data:', err);
    }
  }, []);

  const runCodeScan = async () => {
    setScanning(true);
    try {
      const csrfRes = await fetch('/api/csrf');
      const csrfData = await csrfRes.json();

      const res = await fetch('/api/security/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-csrf-token': csrfData.csrfToken || '',
        },
        body: JSON.stringify({ mode: 'full' }),
      });
      const data = await res.json();
      if (data.success) {
        // Reload scan data
        await loadCodeScanData();
      }
    } catch (err) {
      console.error('Failed to run code scan:', err);
    } finally {
      setScanning(false);
    }
  };

  const requestAIReview = async (findingId: string) => {
    if (aiReviews[findingId]) return; // already loaded
    setAiReviewLoading(findingId);
    try {
      const res = await fetch(`/api/security/analyze?ai_review=${findingId}`);
      const data = await res.json();
      if (data.success && data.review) {
        setAiReviews(prev => ({ ...prev, [findingId]: data.review }));
      }
    } catch (err) {
      console.error('AI Review failed:', err);
    } finally {
      setAiReviewLoading(null);
    }
  };

  useEffect(() => {
    loadSecurityData();
  }, [hotelId]);

  useEffect(() => {
    if (activeTab === 'codescan') {
      loadCodeScanData();
    }
  }, [activeTab, loadCodeScanData]);

  if (status === 'loading' || loading) {
    return (
      <div className="flex h-64 items-center justify-center text-xs text-neutral-500 font-mono">
        <RefreshCw className="h-4 w-4 animate-spin mr-2" />
        Syncing Property Security Logs...
      </div>
    );
  }

  // Authorize Admin / Super Admin roles only
  if (userRole !== 'Hotel Admin' && userRole !== 'Super Admin') {
    return (
      <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/20 p-6 max-w-2xl mx-auto mt-8 text-center">
        <XCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />
        <h2 className="text-lg font-bold text-red-800 dark:text-red-400">Access Denied</h2>
        <p className="text-xs text-red-600 dark:text-red-500 mt-2">
          You must have Hotel Admin or Super Admin privileges to view the security operations console.
        </p>
        <button 
          onClick={() => router.push('/dashboard')}
          className="mt-4 inline-flex items-center rounded-lg bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 px-4 py-2 text-xs font-semibold hover:bg-neutral-800"
        >
          Return to Overview
        </button>
      </div>
    );
  }

  const getSeverityBadgeColor = (severity: string) => {
    switch (severity) {
      case 'critical':
        return 'bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-400 border border-red-200 dark:border-red-900';
      case 'high':
        return 'bg-orange-100 text-orange-800 dark:bg-orange-950/40 dark:text-orange-400 border border-orange-200 dark:border-orange-900';
      case 'medium':
        return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-950/40 dark:text-yellow-400 border border-yellow-200 dark:border-yellow-900';
      default:
        return 'bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-400 border border-blue-200 dark:border-blue-900';
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Top Header Panel */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Radha PMS Security Control Center</h1>
          <p className="text-xs text-neutral-500">Read-only auditing console for real-time security events, authentication logs, and active session telemetries.</p>
        </div>
        <div>
          <button 
            onClick={loadSecurityData}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 hover:bg-neutral-50 dark:hover:bg-neutral-800 px-3 py-1.5 text-xs font-semibold shadow-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh Logs
          </button>
        </div>
      </div>

      {/* Tab Selectors */}
      <div className="flex border-b border-neutral-200 dark:border-neutral-800 gap-2">
        <button
          onClick={() => setActiveTab('events')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-all ${
            activeTab === 'events'
              ? 'border-neutral-900 dark:border-white text-neutral-900 dark:text-white'
              : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5" />
            Security Events ({securityEvents.length})
          </div>
        </button>

        <button
          onClick={() => setActiveTab('logins')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-all ${
            activeTab === 'logins'
              ? 'border-neutral-900 dark:border-white text-neutral-900 dark:text-white'
              : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <Key className="h-3.5 w-3.5" />
            Failed Logins ({failedLogins.length})
          </div>
        </button>

        <button
          onClick={() => setActiveTab('sessions')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-all ${
            activeTab === 'sessions'
              ? 'border-neutral-900 dark:border-white text-neutral-900 dark:text-white'
              : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5" />
            Active Staff Sessions ({sessions.length})
          </div>
        </button>

        <button
          onClick={() => setActiveTab('audit')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-all ${
            activeTab === 'audit'
              ? 'border-neutral-900 dark:border-white text-neutral-900 dark:text-white'
              : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <Terminal className="h-3.5 w-3.5" />
            Auditable Operations ({auditLogs.length})
          </div>
        </button>

        <button
          onClick={() => setActiveTab('emails')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-all ${
            activeTab === 'emails'
              ? 'border-neutral-900 dark:border-white text-neutral-900 dark:text-white'
              : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <Mail className="h-3.5 w-3.5" />
            Email Logs ({emailLogs.length})
          </div>
        </button>
        <button
          onClick={() => setActiveTab('codescan')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-all ${
            activeTab === 'codescan'
              ? 'border-neutral-900 dark:border-white text-neutral-900 dark:text-white'
              : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <Bug className="h-3.5 w-3.5" />
            Code Scan {activeScan ? `(${activeScan.total_findings})` : ''}
          </div>
        </button>
      </div>

      {/* Main Content Area */}
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs">
        
        {/* TAB 1: SECURITY EVENTS */}
        {activeTab === 'events' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-900 pb-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Security Incident Logs</h2>
              <span className="text-[10px] text-neutral-400 font-mono">BOLA, CSRF & Rate limit violations</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px] border-collapse font-mono">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-400/80">
                    <th className="py-2 font-medium">Timestamp</th>
                    <th className="py-2 font-medium">Severity</th>
                    <th className="py-2 font-medium">Event Type</th>
                    <th className="py-2 font-medium">IP Address</th>
                    <th className="py-2 font-medium">Telemetry Details</th>
                    <th className="py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900 text-neutral-700 dark:text-neutral-300">
                  {securityEvents.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-4 text-center text-neutral-500">No security incidents detected.</td>
                    </tr>
                  ) : (
                    securityEvents.map((event) => (
                      <tr key={event.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/10">
                        <td className="py-2.5">{new Date(event.created_at).toLocaleString()}</td>
                        <td className="py-2.5">
                          <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold capitalize ${getSeverityBadgeColor(event.severity)}`}>
                            {event.severity}
                          </span>
                        </td>
                        <td className="py-2.5 font-semibold text-neutral-900 dark:text-white uppercase text-[10px]">{event.event_type}</td>
                        <td className="py-2.5">{event.ip_address}</td>
                        <td className="py-2.5 truncate max-w-[300px] text-neutral-500" title={JSON.stringify(event.details)}>
                          {JSON.stringify(event.details)}
                        </td>
                        <td className="py-2.5">
                          {event.resolved ? (
                            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold">
                              <CheckCircle className="h-3 w-3" /> Resolved
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 font-bold">
                              <AlertTriangle className="h-3 w-3 animate-pulse" /> Unresolved
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 2: FAILED LOGINS */}
        {activeTab === 'logins' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-900 pb-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Failed Authentication Attempts</h2>
              <span className="text-[10px] text-neutral-400 font-mono font-bold text-red-500">Potential brute-force monitors</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px] border-collapse font-mono">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-400/80">
                    <th className="py-2 font-medium">Timestamp</th>
                    <th className="py-2 font-medium">IP Address</th>
                    <th className="py-2 font-medium">Attempt Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900 text-neutral-700 dark:text-neutral-300">
                  {failedLogins.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-4 text-center text-neutral-500">No failed logins registered.</td>
                    </tr>
                  ) : (
                    failedLogins.map((login) => (
                      <tr key={login.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/10">
                        <td className="py-2.5">{new Date(login.created_at).toLocaleString()}</td>
                        <td className="py-2.5">{login.ip_address}</td>
                        <td className="py-2.5 text-neutral-500" title={JSON.stringify(login.details)}>
                          {JSON.stringify(login.details)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: ACTIVE SESSIONS */}
        {activeTab === 'sessions' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-900 pb-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Active Staff Session Directory</h2>
              <span className="text-[10px] text-neutral-400 font-mono">Concurrent logins & device identifiers</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px] border-collapse font-mono">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-400/80">
                    <th className="py-2 font-medium">Device Info</th>
                    <th className="py-2 font-medium">Location</th>
                    <th className="py-2 font-medium">IP Address</th>
                    <th className="py-2 font-medium">Last Active</th>
                    <th className="py-2 font-medium">Session Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900 text-neutral-700 dark:text-neutral-300">
                  {sessions.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-4 text-center text-neutral-500">No active sessions retrieved.</td>
                    </tr>
                  ) : (
                    sessions.map((sess) => (
                      <tr key={sess.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/10">
                        <td className="py-2.5 font-semibold text-neutral-900 dark:text-white">{sess.device_name}</td>
                        <td className="py-2.5">{sess.location}</td>
                        <td className="py-2.5">{sess.ip_address}</td>
                        <td className="py-2.5">{new Date(sess.last_active).toLocaleString()}</td>
                        <td className="py-2.5">
                          {sess.is_current ? (
                            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold bg-emerald-50 dark:bg-emerald-950/20 px-2 py-0.5 rounded-full border border-emerald-100 dark:border-emerald-900">
                              Current Session
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-neutral-500 bg-neutral-50 dark:bg-neutral-900 px-2 py-0.5 rounded-full border border-neutral-100 dark:border-neutral-800">
                              Active concurrent
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: AUDIT LOGS */}
        {activeTab === 'audit' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-900 pb-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">PMS Operations Security Trails</h2>
              <span className="text-[10px] text-neutral-400 font-mono">Authorized staff actions and changes</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px] border-collapse font-mono">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-400/80">
                    <th className="py-2 font-medium">Timestamp</th>
                    <th className="py-2 font-medium">Operator</th>
                    <th className="py-2 font-medium">Action</th>
                    <th className="py-2 font-medium">Target Module</th>
                    <th className="py-2 font-medium">Detailed Metadata</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900 text-neutral-700 dark:text-neutral-300">
                  {auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-4 text-center text-neutral-500">No operational audit logs synced.</td>
                    </tr>
                  ) : (
                    auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/10">
                        <td className="py-2.5">{new Date(log.timestamp).toLocaleString()}</td>
                        <td className="py-2.5 truncate max-w-[150px]" title={log.user_email || 'System'}>{log.user_email || 'System'}</td>
                        <td className="py-2.5 font-semibold text-neutral-900 dark:text-white">{log.action}</td>
                        <td className="py-2.5 uppercase text-[10px] font-bold">{log.entity_type}</td>
                        <td className="py-2.5 truncate max-w-[300px] text-neutral-500" title={JSON.stringify(log.metadata)}>
                          {JSON.stringify(log.metadata)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 5: EMAIL LOGS */}
        {activeTab === 'emails' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-900 pb-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Email Dispatch Telemetries</h2>
              <span className="text-[10px] text-neutral-400 font-mono">Transactional Resend & SMTP logs</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px] border-collapse font-mono">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-400/80">
                    <th className="py-2 font-medium">Timestamp</th>
                    <th className="py-2 font-medium">Recipient</th>
                    <th className="py-2 font-medium">Subject</th>
                    <th className="py-2 font-medium">Provider</th>
                    <th className="py-2 font-medium">Status</th>
                    <th className="py-2 font-medium">Diagnostics / Error</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900 text-neutral-700 dark:text-neutral-300">
                  {emailLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-4 text-center text-neutral-500">No emails dispatched yet.</td>
                    </tr>
                  ) : (
                    emailLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/10">
                        <td className="py-2.5">{new Date(log.timestamp).toLocaleString()}</td>
                        <td className="py-2.5 font-semibold text-neutral-900 dark:text-white">{log.recipient}</td>
                        <td className="py-2.5">{log.subject}</td>
                        <td className="py-2.5 uppercase font-bold text-[10px]">{log.provider}</td>
                        <td className="py-2.5">
                          {log.send_status === 'sent' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold bg-emerald-50 dark:bg-emerald-950/20 px-2 py-0.5 rounded-full border border-emerald-100 dark:border-emerald-900">
                              <CheckCircle className="h-3 w-3" /> Sent
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 font-bold bg-red-50 dark:bg-red-950/20 px-2 py-0.5 rounded-full border border-red-100 dark:border-red-900">
                              <XCircle className="h-3 w-3 animate-pulse" /> Failed
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 truncate max-w-[250px] text-neutral-500" title={log.error || 'Success'}>
                          {log.error || 'Success'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 6: CODE SCAN */}
        {activeTab === 'codescan' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-900 pb-3">
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Static Application Security Testing</h2>
                <span className="text-[10px] text-neutral-400 font-mono">
                  {activeScan
                    ? `Last scan: ${new Date(activeScan.started_at).toLocaleString()} · ${activeScan.total_files} files · ${activeScan.duration_ms ? `${(activeScan.duration_ms / 1000).toFixed(1)}s` : ''}`
                    : 'No scans have been run yet'}
                </span>
              </div>
              <button
                onClick={runCodeScan}
                disabled={scanning}
                className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 px-3 py-1.5 text-xs font-semibold hover:bg-neutral-800 dark:hover:bg-neutral-200 disabled:opacity-50"
              >
                {scanning ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    Scanning...
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" />
                    Run Scan
                  </>
                )}
              </button>
            </div>

            {/* Severity Summary Cards */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/20 p-3">
                <div className="text-[10px] font-bold uppercase text-red-600 dark:text-red-400">Critical</div>
                <div className="text-xl font-bold text-red-800 dark:text-red-300">{activeScan?.critical_count ?? 0}</div>
              </div>
              <div className="rounded-lg border border-orange-200 dark:border-orange-900 bg-orange-50 dark:bg-orange-950/20 p-3">
                <div className="text-[10px] font-bold uppercase text-orange-600 dark:text-orange-400">High</div>
                <div className="text-xl font-bold text-orange-800 dark:text-orange-300">{activeScan?.high_count ?? 0}</div>
              </div>
              <div className="rounded-lg border border-yellow-200 dark:border-yellow-900 bg-yellow-50 dark:bg-yellow-950/20 p-3">
                <div className="text-[10px] font-bold uppercase text-yellow-600 dark:text-yellow-400">Medium</div>
                <div className="text-xl font-bold text-yellow-800 dark:text-yellow-300">{activeScan?.medium_count ?? 0}</div>
              </div>
              <div className="rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/20 p-3">
                <div className="text-[10px] font-bold uppercase text-blue-600 dark:text-blue-400">Low</div>
                <div className="text-xl font-bold text-blue-800 dark:text-blue-300">{activeScan?.low_count ?? 0}</div>
              </div>
            </div>

            {/* Filter / Search / Sort Controls */}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-neutral-400" />
                <input
                  type="text"
                  value={findingSearch}
                  onChange={(e) => setFindingSearch(e.target.value)}
                  placeholder="Search by file, rule, or message..."
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-neutral-400"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <Filter className="h-3.5 w-3.5 text-neutral-400" />
                <select
                  value={findingSeverityFilter}
                  onChange={(e) => setFindingSeverityFilter(e.target.value)}
                  className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 px-2 py-1.5 text-xs focus:outline-none"
                >
                  <option value="all">All Severities</option>
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
              <select
                value={findingSort}
                onChange={(e) => setFindingSort(e.target.value as 'severity' | 'file' | 'rule')}
                className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 px-2 py-1.5 text-xs focus:outline-none"
              >
                <option value="severity">Sort: Severity</option>
                <option value="file">Sort: File</option>
                <option value="rule">Sort: Rule</option>
              </select>
            </div>

            {/* Findings Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px] border-collapse font-mono">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-400/80">
                    <th className="py-2 font-medium w-6"></th>
                    <th className="py-2 font-medium">Severity</th>
                    <th className="py-2 font-medium">File</th>
                    <th className="py-2 font-medium">Rule</th>
                    <th className="py-2 font-medium">Message</th>
                    <th className="py-2 font-medium">Confidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900 text-neutral-700 dark:text-neutral-300">
                  {(() => {
                    const severityRank: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
                    const filtered = findings
                      .filter((f) => findingSeverityFilter === 'all' || f.severity === findingSeverityFilter)
                      .filter((f) => {
                        if (!findingSearch.trim()) return true;
                        const q = findingSearch.toLowerCase();
                        return (
                          f.file_path.toLowerCase().includes(q) ||
                          f.rule_id.toLowerCase().includes(q) ||
                          f.message.toLowerCase().includes(q)
                        );
                      })
                      .sort((a, b) => {
                        if (findingSort === 'severity') return severityRank[a.severity] - severityRank[b.severity];
                        if (findingSort === 'file') return a.file_path.localeCompare(b.file_path);
                        return a.rule_id.localeCompare(b.rule_id);
                      });

                    if (filtered.length === 0) {
                      return (
                        <tr>
                          <td colSpan={6} className="py-4 text-center text-neutral-500">
                            {activeScan ? 'No findings match the current filters.' : 'Run a scan to detect vulnerabilities.'}
                          </td>
                        </tr>
                      );
                    }

                    return filtered.map((finding) => {
                      const isExpanded = expandedFinding === finding.id;
                      const review = aiReviews[finding.id];
                      return (
                        <React.Fragment key={finding.id}>
                          <tr
                            className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/10 cursor-pointer"
                            onClick={() => setExpandedFinding(isExpanded ? null : finding.id)}
                          >
                            <td className="py-2.5">
                              {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                            </td>
                            <td className="py-2.5">
                              <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold capitalize ${getSeverityBadgeColor(finding.severity)}`}>
                                {finding.severity}
                              </span>
                            </td>
                            <td className="py-2.5 truncate max-w-[220px]" title={finding.file_path}>
                              <span className="inline-flex items-center gap-1">
                                <FileCode className="h-3 w-3 text-neutral-400" />
                                {finding.file_path}:{finding.line_number}
                              </span>
                            </td>
                            <td className="py-2.5 font-semibold text-neutral-900 dark:text-white uppercase text-[10px]">{finding.rule_id}</td>
                            <td className="py-2.5 truncate max-w-[300px] text-neutral-500" title={finding.message}>{finding.message}</td>
                            <td className="py-2.5 capitalize">{finding.confidence}</td>
                          </tr>
                          {isExpanded && (
                            <tr>
                              <td colSpan={6} className="py-3 px-3 bg-neutral-50 dark:bg-neutral-900/30">
                                <div className="space-y-3">
                                  <div className="grid grid-cols-2 gap-3 text-[10px]">
                                    <div><span className="text-neutral-400">CWE:</span> {finding.cwe || 'N/A'}</div>
                                    <div><span className="text-neutral-400">OWASP:</span> {finding.owasp || 'N/A'}</div>
                                  </div>
                                  {finding.snippet && (
                                    <pre className="rounded-lg bg-neutral-900 dark:bg-black text-neutral-200 p-3 text-[10px] overflow-x-auto">
                                      {finding.snippet}
                                    </pre>
                                  )}
                                  {finding.recommendation && (
                                    <div className="text-[11px] text-neutral-600 dark:text-neutral-400">
                                      <span className="font-bold text-neutral-900 dark:text-white">Recommendation: </span>
                                      {finding.recommendation}
                                    </div>
                                  )}

                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      requestAIReview(finding.id);
                                    }}
                                    disabled={aiReviewLoading === finding.id}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 hover:bg-neutral-50 dark:hover:bg-neutral-800 px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                                  >
                                    {aiReviewLoading === finding.id ? (
                                      <>
                                        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                                        Analyzing...
                                      </>
                                    ) : (
                                      <>
                                        <Sparkles className="h-3.5 w-3.5" />
                                        {review ? 'AI Review' : 'Run AI Review'}
                                      </>
                                    )}
                                  </button>

                                  {review && (
                                    <div className="space-y-2 rounded-lg border border-neutral-200 dark:border-neutral-800 p-3 text-[11px]">
                                      <div>
                                        <div className="font-bold text-neutral-900 dark:text-white mb-1">Why This Is Dangerous</div>
                                        <p className="text-neutral-600 dark:text-neutral-400 whitespace-pre-wrap">{review.explanation}</p>
                                      </div>
                                      <div>
                                        <div className="font-bold text-neutral-900 dark:text-white mb-1">Example Exploit Scenario</div>
                                        <p className="text-neutral-600 dark:text-neutral-400 whitespace-pre-wrap">{review.exploitScenario}</p>
                                      </div>
                                      <div>
                                        <div className="font-bold text-neutral-900 dark:text-white mb-1">OWASP Reference</div>
                                        <p className="text-neutral-600 dark:text-neutral-400 whitespace-pre-wrap">{review.owaspReference}</p>
                                      </div>
                                      <div>
                                        <div className="font-bold text-neutral-900 dark:text-white mb-1">Suggested Fix</div>
                                        <p className="text-neutral-600 dark:text-neutral-400 whitespace-pre-wrap">{review.suggestedFix}</p>
                                      </div>
                                      <div>
                                        <div className="font-bold text-neutral-900 dark:text-white mb-1">Affected Scope</div>
                                        <p className="text-neutral-600 dark:text-neutral-400 whitespace-pre-wrap">{review.affectedFiles}</p>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    });
                  })()}
                </tbody>
              </table>
            </div>

            {/* Scan History */}
            {scanHistory.length > 1 && (
              <div className="pt-2">
                <h3 className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 mb-2 flex items-center gap-1.5">
                  <Clock className="h-3 w-3" />
                  Scan History
                </h3>
                <div className="space-y-1.5">
                  {scanHistory.map((scan) => (
                    <button
                      key={scan.id}
                      onClick={async () => {
                        setActiveScan(scan);
                        const res = await fetch(`/api/security/analyze/${scan.id}`);
                        const data = await res.json();
                        if (data.success) setFindings(data.findings || []);
                      }}
                      className={`w-full flex items-center justify-between rounded-lg border px-3 py-2 text-[10px] font-mono ${
                        activeScan?.id === scan.id
                          ? 'border-neutral-900 dark:border-white bg-neutral-50 dark:bg-neutral-900'
                          : 'border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900/50'
                      }`}
                    >
                      <span>{new Date(scan.started_at).toLocaleString()} · {scan.triggered_by}</span>
                      <span className="flex items-center gap-2">
                        <span className="capitalize">{scan.status}</span>
                        <span className="font-bold">{scan.total_findings} findings</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

      </div>
    </div>
  );
}
