'use client';

import React, { useState, useEffect } from 'react';
import { 
  History, 
  Search, 
  RefreshCw, 
  ChevronLeft, 
  ChevronRight, 
  Clock, 
  User, 
  Eye, 
  EyeOff,
  Building,
  Activity,
  Filter
} from 'lucide-react';

interface AuditLog {
  id: string;
  hotel_id: string | null;
  hotel_name: string | null;
  user_id: string | null;
  user_email: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  metadata: any;
  created_at: string;
}

export default function AuditLogsViewer() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  
  // Pagination
  const [limit] = useState(20);
  const [offset, setOffset] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // Expanded row details index mapping
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});

  const fetchLogs = async () => {
    setLoading(true);
    try {
      const query = new URLSearchParams({
        search,
        action: actionFilter,
        limit: limit.toString(),
        offset: offset.toString()
      });

      const res = await fetch(`/api/super-admin/audit?${query.toString()}`);
      if (!res.ok) throw new Error('Failed to load system audit trails');
      const data = await res.json();
      setLogs(data.logs);
      setTotalCount(data.pagination.total);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, [search, actionFilter, offset, refreshTrigger]);

  const toggleRow = (id: string) => {
    setExpandedRows(prev => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Title */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">System Audit Logs</h2>
          <p className="text-sm text-neutral-500">Immutable operations log recording administrative changes, overrides, and access events.</p>
        </div>
        <button
          onClick={() => setRefreshTrigger(prev => prev + 1)}
          className="flex items-center gap-2 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2 bg-white dark:bg-neutral-900 text-sm font-semibold hover:bg-neutral-50 transition-all shadow-xs"
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
      </div>

      {/* Filter panel */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-5 rounded-2xl shadow-2xs">
        <div className="relative flex-1 min-w-[280px]">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-neutral-400" />
          <input
            type="text"
            placeholder="Search action, entity type, hotel, user email..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setOffset(0); }}
            className="w-full pl-10 pr-4 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm focus:outline-hidden"
          />
        </div>

        <div className="flex items-center gap-3">
          <Filter className="h-4 w-4 text-neutral-400" />
          <select
            value={actionFilter}
            onChange={(e) => { setActionFilter(e.target.value); setOffset(0); }}
            className="border border-neutral-200 dark:border-neutral-800 rounded-xl px-3 py-2 text-sm bg-neutral-50 dark:bg-neutral-950"
          >
            <option value="">All Actions</option>
            <option value="activate_hotel">Activate Hotel</option>
            <option value="suspend_hotel">Suspend Hotel</option>
            <option value="archive_hotel">Archive Hotel</option>
            <option value="restore_hotel">Restore Hotel</option>
            <option value="upgrade_plan">Upgrade Plan</option>
            <option value="downgrade_plan">Downgrade Plan</option>
            <option value="extend_subscription">Extend Subscription</option>
            <option value="change_limits">Override Limits</option>
            <option value="reset_usage">Reset Usage</option>
            <option value="start_impersonate">Start Impersonation</option>
            <option value="exit_impersonate">Exit Impersonation</option>
            <option value="create_invoice">Create Invoice</option>
            <option value="record_payment">Record Payment</option>
            <option value="process_refund">Process Refund</option>
          </select>
        </div>
      </div>

      {/* Logs Table */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/50 text-xs font-bold text-neutral-500 uppercase">
                <th className="w-10 px-6 py-4"></th>
                <th className="px-6 py-4">Timestamp</th>
                <th className="px-6 py-4">Actor User</th>
                <th className="px-6 py-4">Target Hotel</th>
                <th className="px-6 py-4">Action Type</th>
                <th className="px-6 py-4">Entity Context</th>
                <th className="px-6 py-4 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={7} className="text-center py-20 text-neutral-400">
                    <RefreshCw className="h-6 w-6 animate-spin mx-auto mb-2 text-neutral-350" />
                    Querying audit index...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-20 text-neutral-400 font-medium">
                    No operations recorded matching parameters.
                  </td>
                </tr>
              ) : (
                logs.map((log) => {
                  const isExpanded = !!expandedRows[log.id];
                  return (
                    <React.Fragment key={log.id}>
                      <tr className="hover:bg-neutral-50/40 dark:hover:bg-neutral-850/40 transition-colors">
                        <td className="px-6 py-4">
                          <button
                            onClick={() => toggleRow(log.id)}
                            className="text-neutral-400 hover:text-neutral-600 transition-colors"
                          >
                            {isExpanded ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </td>
                        <td className="px-6 py-4 font-mono text-[11px] text-neutral-400 flex items-center gap-1.5 mt-1">
                          <Clock className="h-3.5 w-3.5" />
                          {new Date(log.created_at).toLocaleString()}
                        </td>
                        <td className="px-6 py-4">
                          <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-200 flex items-center gap-1">
                            <User className="h-3.5 w-3.5 text-neutral-400" /> {log.user_email || 'System'}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          {log.hotel_name ? (
                            <span className="text-xs text-neutral-900 dark:text-neutral-200 flex items-center gap-1 font-semibold">
                              <Building className="h-3.5 w-3.5 text-neutral-400" /> {log.hotel_name}
                            </span>
                          ) : (
                            <span className="text-xs text-neutral-400 italic">Global Platform</span>
                          )}
                        </td>
                        <td className="px-6 py-4">
                          <span className="inline-block bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-300 font-mono text-[10px] px-2.5 py-0.5 rounded font-bold uppercase">
                            {log.action}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-xs font-mono text-neutral-400 space-y-0.5">
                          <span className="block font-medium text-neutral-700 dark:text-neutral-300 capitalize">{log.entity_type}</span>
                          <span className="block text-[10px]">{log.entity_id ? log.entity_id.substring(0, 8) + '...' : 'N/A'}</span>
                        </td>
                        <td className="px-6 py-4 text-right font-mono text-xs text-neutral-400">
                          {log.metadata?.reason ? (
                            <span className="truncate max-w-[150px] inline-block" title={log.metadata.reason}>
                              {log.metadata.reason}
                            </span>
                          ) : (
                            'N/A'
                          )}
                        </td>
                      </tr>
                      {/* Expanded details container */}
                      {isExpanded && (
                        <tr>
                          <td colSpan={7} className="bg-neutral-50/50 dark:bg-neutral-900/40 p-6">
                            <div className="space-y-4 text-xs font-mono max-w-4xl">
                              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 bg-white dark:bg-neutral-950 p-4 border border-neutral-150 dark:border-neutral-850 rounded-2xl">
                                <div>
                                  <span className="text-[10px] text-neutral-400 uppercase font-bold block mb-0.5">Log Record ID</span>
                                  <span className="text-neutral-800 dark:text-neutral-200">{log.id}</span>
                                </div>
                                <div>
                                  <span className="text-[10px] text-neutral-400 uppercase font-bold block mb-0.5">Actor User ID</span>
                                  <span className="text-neutral-800 dark:text-neutral-200">{log.user_id || 'System'}</span>
                                </div>
                                <div>
                                  <span className="text-[10px] text-neutral-400 uppercase font-bold block mb-0.5">Target Hotel ID</span>
                                  <span className="text-neutral-800 dark:text-neutral-200">{log.hotel_id || 'Global'}</span>
                                </div>
                                <div>
                                  <span className="text-[10px] text-neutral-400 uppercase font-bold block mb-0.5">Auditable Reason</span>
                                  <span className="text-amber-600 dark:text-amber-400 font-semibold">{log.metadata?.reason || 'System Action'}</span>
                                </div>
                              </div>

                              <div className="bg-white dark:bg-neutral-950 p-4 border border-neutral-150 dark:border-neutral-850 rounded-2xl space-y-2">
                                <span className="text-[10px] text-neutral-400 uppercase font-bold block mb-2">Change Matrix Metadata</span>
                                <pre className="text-[11px] leading-relaxed text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap font-mono p-2 bg-neutral-50 dark:bg-neutral-900 rounded-lg overflow-x-auto">
                                  {JSON.stringify(log.metadata, null, 2)}
                                </pre>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-neutral-100 dark:border-neutral-800 px-6 py-4 bg-neutral-50/50 dark:bg-neutral-900/20 text-xs">
          <span className="text-neutral-500">
            Showing <strong>{offset + 1}</strong> to <strong>{Math.min(offset + limit, totalCount)}</strong> of <strong>{totalCount}</strong> operations log lines
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setOffset(prev => Math.max(0, prev - limit))}
              disabled={offset === 0}
              className="border border-neutral-200 dark:border-neutral-800 rounded-lg p-2 bg-white dark:bg-neutral-950 disabled:opacity-50"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setOffset(prev => (prev + limit < totalCount ? prev + limit : prev))}
              disabled={offset + limit >= totalCount}
              className="border border-neutral-200 dark:border-neutral-800 rounded-lg p-2 bg-white dark:bg-neutral-950 disabled:opacity-50"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

    </div>
  );
}
