'use client';

import React, { useState } from 'react';
import { useSession } from 'next-auth/react';
import { Settings, Save, RotateCcw } from 'lucide-react';

export default function AutomationSettingsPage() {
  const { data: session } = useSession();
  const [saved, setSaved] = useState(false);
  const [config, setConfig] = useState({
    maxWorkflowRetries: 3,
    defaultWorkflowTimeout: 300,
    schedulerPollInterval: 60,
    eventBusRetentionDays: 30,
    notificationRetryCount: 3,
    approvalExpiryMinutes: 1440,
    cleanupRetentionDays: 90,
    circuitBreakerThreshold: 5,
    circuitBreakerTimeout: 30,
  });

  const hotelId = (session?.user as any)?.hotel_id;

  const handleSave = async () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const fields = [
    { key: 'maxWorkflowRetries', label: 'Max Workflow Retries', desc: 'Default retry attempts per step', type: 'number' },
    { key: 'defaultWorkflowTimeout', label: 'Workflow Timeout (s)', desc: 'Max execution time per workflow', type: 'number' },
    { key: 'schedulerPollInterval', label: 'Scheduler Poll Interval (s)', desc: 'How often scheduler checks for due jobs', type: 'number' },
    { key: 'eventBusRetentionDays', label: 'Event Retention (days)', desc: 'How long events are kept', type: 'number' },
    { key: 'notificationRetryCount', label: 'Notification Retries', desc: 'Max delivery attempts', type: 'number' },
    { key: 'approvalExpiryMinutes', label: 'Approval Expiry (min)', desc: 'Auto-expire pending approvals after', type: 'number' },
    { key: 'cleanupRetentionDays', label: 'Cleanup Retention (days)', desc: 'Auto-cleanup completed executions after', type: 'number' },
    { key: 'circuitBreakerThreshold', label: 'Circuit Breaker Threshold', desc: 'Failures before circuit opens', type: 'number' },
    { key: 'circuitBreakerTimeout', label: 'Circuit Breaker Timeout (s)', desc: 'Time before attempting recovery', type: 'number' },
  ];

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Automation Settings</h1>
          <p className="text-xs text-neutral-500 mt-1">Configure retry policies, defaults, and system behavior</p>
        </div>
        <button onClick={handleSave} className={`flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-all ${saved ? 'bg-emerald-600 text-white' : 'bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 hover:opacity-90'}`}>
          {saved ? <><RotateCcw className="h-4 w-4" /> Saved</> : <><Save className="h-4 w-4" /> Save Settings</>}
        </button>
      </div>

      <div className="p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm space-y-6">
        {fields.map(field => (
          <div key={field.key} className="flex items-center justify-between">
            <div>
              <label className="text-sm font-medium">{field.label}</label>
              <p className="text-[10px] text-neutral-400">{field.desc}</p>
            </div>
            <input
              type="number"
              value={(config as any)[field.key]}
              onChange={e => setConfig({ ...config, [field.key]: parseInt(e.target.value) || 0 })}
              className="w-24 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-transparent px-3 py-2 text-sm text-right font-mono"
            />
          </div>
        ))}
      </div>
    </div>
  );
}
