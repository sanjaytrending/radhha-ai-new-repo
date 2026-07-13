'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import {
  ArrowLeft, Save, Play, Plus, Trash2, GripVertical,
  Clock, CheckCircle2,
  Globe, Bell, Layers
} from 'lucide-react';

const stepTypes = [
  { id: 'action', label: 'Action', icon: 'A', color: 'bg-blue-100 dark:bg-blue-950 text-blue-700' },
  { id: 'condition', label: 'Condition', icon: 'C', color: 'bg-amber-100 dark:bg-amber-950 text-amber-700' },
  { id: 'parallel', label: 'Parallel', icon: 'P', color: 'bg-purple-100 dark:bg-purple-950 text-purple-700' },
  { id: 'delay', label: 'Delay', icon: 'D', color: 'bg-neutral-100 dark:bg-neutral-900 text-neutral-700' },
  { id: 'approval', label: 'Approval', icon: 'A', color: 'bg-rose-100 dark:bg-rose-950 text-rose-700' },
  { id: 'webhook', label: 'Webhook', icon: 'W', color: 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700' },
  { id: 'notification', label: 'Notify', icon: 'N', color: 'bg-orange-100 dark:bg-orange-950 text-orange-700' },
  { id: 'script', label: 'Script', icon: 'S', color: 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700' },
];

interface Step {
  id: string;
  type: string;
  label: string;
  config: Record<string, any>;
  next: string[];
  on_failure?: string;
  retry_policy?: { max_attempts?: number };
}

export default function WorkflowEditorPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: session } = useSession();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('general');
  const [steps, setSteps] = useState<Step[]>([]);
  const [saving, setSaving] = useState(false);

  const hotelId = (session?.user as any)?.hotel_id;
  const userId = (session?.user as any)?.id;
  const editId = searchParams.get('id');
  const templateId = searchParams.get('template');

  useEffect(() => {
    if (templateId) {
      const templateLabels: Record<string, string> = {
        'guest-welcome': 'Guest Welcome',
        'booking-confirmation': 'Booking Confirmation',
        'checkout-process': 'Checkout Process',
        'complaint-escalation': 'Complaint Escalation',
        'maintenance-request': 'Maintenance Request',
        'review-request': 'Review Request',
        'vip-treatment': 'VIP Treatment',
        'late-checkout': 'Late Checkout',
        'housekeeping-schedule': 'Housekeeping Schedule',
      };
      setName(templateLabels[templateId] || 'New Workflow');
      setSteps([
        { id: crypto.randomUUID?.() || 'step_1', type: 'action', label: 'Start', config: {}, next: [] },
        { id: crypto.randomUUID?.() || 'step_2', type: 'action', label: 'Process', config: {}, next: [] },
        { id: crypto.randomUUID?.() || 'step_3', type: 'notification', label: 'Notify', config: { channel: 'in_app' }, next: [] },
      ]);
    }
  }, [templateId]);

  const addStep = (type: string) => {
    const newStep: Step = {
      id: crypto.randomUUID?.() || `step_${Date.now()}`,
      type,
      label: `New ${type} step`,
      config: {},
      next: [],
      on_failure: 'retry',
      retry_policy: { max_attempts: 3 },
    };
    setSteps([...steps, newStep]);
  };

  const removeStep = (id: string) => {
    setSteps(steps.filter(s => s.id !== id));
  };

  const updateStep = (id: string, updates: Partial<Step>) => {
    setSteps(steps.map(s => s.id === id ? { ...s, ...updates } : s));
  };

  const saveWorkflow = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      const body = {
        hotel_id: hotelId,
        name,
        description,
        category,
        steps,
        edges: [],
      };

      const url = editId
        ? `/api/automation/workflows/${editId}`
        : '/api/automation/workflows';
      const method = editId ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (res.ok) router.push('/dashboard/automation/workflows');
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <button onClick={() => router.back()} className="rounded-lg p-2 hover:bg-neutral-100 dark:hover:bg-neutral-900">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="text-2xl font-extrabold tracking-tight">{editId ? 'Edit Workflow' : 'Create Workflow'}</h1>
        </div>
        <button
          onClick={saveWorkflow}
          disabled={saving || !name.trim()}
          className="flex items-center gap-2 bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 rounded-xl px-4 py-2 text-sm font-semibold hover:opacity-90 disabled:opacity-50"
        >
          {saving ? 'Saving...' : <><Save className="h-4 w-4" /> Save</>}
        </button>
      </div>

      <div className="grid md:grid-cols-[1fr_300px] gap-6">
        <div className="space-y-6">
          <div className="p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm space-y-4">
            <div className="grid md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-neutral-500 mb-1">Workflow Name</label>
                <input type="text" value={name} onChange={e => setName(e.target.value)} placeholder="My Workflow" className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-transparent px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-500 mb-1">Category</label>
                <select value={category} onChange={e => setCategory(e.target.value)} className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-transparent px-3 py-2 text-sm">
                  <option value="general">General</option>
                  <option value="guest-journey">Guest Journey</option>
                  <option value="bookings">Bookings</option>
                  <option value="operations">Operations</option>
                  <option value="service">Service</option>
                  <option value="marketing">Marketing</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-neutral-500 mb-1">Description</label>
                <input type="text" value={description} onChange={e => setDescription(e.target.value)} placeholder="What does this workflow do?" className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-transparent px-3 py-2 text-sm" />
              </div>
            </div>
          </div>

          <div className="space-y-2">
            {steps.map((step, idx) => (
              <div key={step.id} className="p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm">
                <div className="flex items-center gap-3">
                  <GripVertical className="h-4 w-4 text-neutral-300 cursor-move" />
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold ${stepTypes.find(t => t.id === step.type)?.color || 'bg-neutral-100'}`}>
                    {stepTypes.find(t => t.id === step.type)?.icon || '?'}
                  </div>
                  <div className="flex-1">
                    <input
                      type="text"
                      value={step.label}
                      onChange={e => updateStep(step.id, { label: e.target.value })}
                      className="font-bold text-sm bg-transparent border-b border-transparent hover:border-neutral-300 focus:border-neutral-500 outline-none px-1 py-0.5 w-full"
                    />
                  </div>
                  <span className="text-[10px] font-mono uppercase text-neutral-400">{step.type}</span>
                  <select
                    value={step.on_failure || 'retry'}
                    onChange={e => updateStep(step.id, { on_failure: e.target.value })}
                    className="text-[10px] bg-transparent border border-neutral-200 dark:border-neutral-800 rounded px-1.5 py-0.5"
                  >
                    <option value="retry">Retry</option>
                    <option value="skip">Skip</option>
                    <option value="fail">Fail</option>
                  </select>
                  <button onClick={() => removeStep(step.id)} className="rounded-lg p-1.5 text-neutral-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                {step.type === 'delay' && (
                  <div className="mt-2 ml-11">
                    <input
                      type="number"
                      placeholder="Duration (ms)"
                      value={step.config.duration_ms || ''}
                      onChange={e => updateStep(step.id, { config: { ...step.config, duration_ms: parseInt(e.target.value) || 1000 } })}
                      className="text-xs bg-transparent border border-neutral-200 dark:border-neutral-800 rounded px-2 py-1 w-32"
                    />
                  </div>
                )}
                {step.type === 'notification' && (
                  <div className="mt-2 ml-11">
                    <select
                      value={step.config.channel || 'in_app'}
                      onChange={e => updateStep(step.id, { config: { ...step.config, channel: e.target.value } })}
                      className="text-xs bg-transparent border border-neutral-200 dark:border-neutral-800 rounded px-2 py-1"
                    >
                      <option value="in_app">In-App</option>
                      <option value="email">Email</option>
                      <option value="whatsapp">WhatsApp</option>
                      <option value="sms">SMS</option>
                    </select>
                  </div>
                )}
                {step.type === 'webhook' && (
                  <div className="mt-2 ml-11">
                    <input
                      type="text"
                      placeholder="Webhook URL"
                      value={step.config.url || ''}
                      onChange={e => updateStep(step.id, { config: { ...step.config, url: e.target.value } })}
                      className="text-xs bg-transparent border border-neutral-200 dark:border-neutral-800 rounded px-2 py-1 w-full font-mono"
                    />
                  </div>
                )}
                {step.type === 'approval' && (
                  <div className="mt-2 ml-11">
                    <select
                      value={step.config.strategy || 'any'}
                      onChange={e => updateStep(step.id, { config: { ...step.config, strategy: e.target.value } })}
                      className="text-xs bg-transparent border border-neutral-200 dark:border-neutral-800 rounded px-2 py-1"
                    >
                      <option value="any">Any Approver</option>
                      <option value="all">All Approvers</option>
                      <option value="sequential">Sequential</option>
                    </select>
                  </div>
                )}
              </div>
            ))}
          </div>

          {steps.length === 0 && (
            <div className="flex flex-col items-center justify-center h-48 text-neutral-400 space-y-2 border-2 border-dashed border-neutral-200 dark:border-neutral-800 rounded-2xl">
              <Layers className="h-10 w-10" />
              <p className="text-sm">No steps yet. Add steps from the panel on the right.</p>
            </div>
          )}
        </div>

        <div className="p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm h-fit sticky top-6 space-y-4">
          <h3 className="text-sm font-bold">Step Types</h3>
          <div className="space-y-2">
            {stepTypes.map(st => (
              <button
                key={st.id}
                onClick={() => addStep(st.id)}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors"
              >
                <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-[10px] font-bold ${st.color}`}>{st.icon}</div>
                {st.label}
              </button>
            ))}
          </div>
          <div className="border-t border-neutral-200 dark:border-neutral-800 pt-4">
            <button
              onClick={saveWorkflow}
              disabled={saving || !name.trim()}
              className="w-full flex items-center justify-center gap-2 bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 rounded-xl px-4 py-2.5 text-sm font-semibold hover:opacity-90 disabled:opacity-50"
            >
              {saving ? 'Saving...' : <><Save className="h-4 w-4" /> Save Workflow</>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
