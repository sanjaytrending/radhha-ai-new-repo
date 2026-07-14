import { db } from '@/lib/db/client';
import { generateCorrelationId } from './utils';

export type WorkflowStepType =
  | 'action' | 'condition' | 'parallel' | 'delay' | 'approval'
  | 'webhook' | 'notification' | 'sub_workflow' | 'transform' | 'script';

export interface WorkflowStep {
  id: string;
  type: WorkflowStepType;
  label: string;
  config: Record<string, any>;
  next?: string[];
  on_failure?: 'retry' | 'skip' | 'fail' | 'rollback';
  retry_policy?: { max_attempts?: number; backoff?: string; delay_ms?: number };
  rollback_step_id?: string;
}

export interface WorkflowEdge {
  id: string;
  from: string;
  to: string;
  condition?: string;
  label?: string;
}

export interface WorkflowDefinition {
  id: string;
  hotel_id: string;
  name: string;
  description?: string;
  category: string;
  is_system: boolean;
  is_active: boolean;
  version: number;
  status: string;
  config: Record<string, any>;
  metadata: Record<string, any>;
  created_at: string;
}

export interface WorkflowVersion {
  id: string;
  workflow_id: string;
  version: number;
  steps: WorkflowStep[];
  edges: WorkflowEdge[];
  variables: Record<string, any>;
  config: Record<string, any>;
}

export type WorkflowExecutionStatus = 'pending' | 'running' | 'paused' | 'waiting_approval' | 'completed' | 'failed' | 'cancelled' | 'rolled_back';

export type WorkflowTriggerType = 'manual' | 'scheduled' | 'event' | 'webhook' | 'api' | 'child';

// -- CRUD --

export async function createWorkflow(params: {
  hotelId: string; name: string; description?: string; category?: string;
  steps: WorkflowStep[]; edges?: WorkflowEdge[]; variables?: Record<string, any>;
  config?: Record<string, any>; createdBy: string;
}): Promise<WorkflowDefinition> {
  const def = await db.tenantQuery<any>(
    params.hotelId,
    `INSERT INTO workflow_definitions (hotel_id, name, description, category, created_by)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [params.hotelId, params.name, params.description || null, params.category || 'general', params.createdBy]
  );
  const definition = def.rows[0];
  await createWorkflowVersion(definition.id, 1, params.steps, params.edges || [], params.variables || {}, params.config || {}, params.createdBy);
  return definition;
}

export async function createWorkflowVersion(
  workflowId: string, version: number, steps: WorkflowStep[], edges: WorkflowEdge[],
  variables: Record<string, any>, config: Record<string, any>, createdBy: string
): Promise<WorkflowVersion> {
  const result = await db.query<any>(
    `INSERT INTO workflow_versions (workflow_id, version, steps, edges, variables, config, created_by)
     VALUES ($1, $2, $3::jsonb, $4::jsonb, $5::jsonb, $6::jsonb, $7) RETURNING *`,
    [workflowId, version, JSON.stringify(steps), JSON.stringify(edges), JSON.stringify(variables), JSON.stringify(config), createdBy]
  );
  return result.rows[0];
}

export async function getWorkflows(hotelId: string, opts?: { status?: string; category?: string }): Promise<WorkflowDefinition[]> {
  const conditions = ['hotel_id = $1'];
  const params: any[] = [hotelId];
  let idx = 2;
  if (opts?.status) { conditions.push(`status = $${idx++}`); params.push(opts.status); }
  if (opts?.category) { conditions.push(`category = $${idx++}`); params.push(opts.category); }
  const result = await db.tenantQuery<any>(hotelId, `SELECT * FROM workflow_definitions WHERE ${conditions.join(' AND ')} ORDER BY updated_at DESC`, params);
  return result.rows;
}

export async function getWorkflowById(hotelId: string, id: string): Promise<WorkflowDefinition | null> {
  const result = await db.tenantQuery<any>(hotelId, 'SELECT * FROM workflow_definitions WHERE id = $1', [id]);
  return result.rows[0] || null;
}

export async function getWorkflowVersion(workflowId: string, version?: number): Promise<WorkflowVersion | null> {
  if (version) {
    const result = await db.query<any>('SELECT * FROM workflow_versions WHERE workflow_id = $1 AND version = $2', [workflowId, version]);
    return result.rows[0] || null;
  }
  const result = await db.query<any>('SELECT * FROM workflow_versions WHERE workflow_id = $1 ORDER BY version DESC LIMIT 1', [workflowId]);
  return result.rows[0] || null;
}

export async function updateWorkflowStatus(hotelId: string, id: string, status: string): Promise<void> {
  await db.tenantQuery(hotelId, "UPDATE workflow_definitions SET status = $1, updated_at = NOW() WHERE id = $2", [status, id]);
}

// -- Execution --

export async function executeWorkflow(params: {
  hotelId: string; workflowId: string; triggerType: WorkflowTriggerType;
  triggerData?: Record<string, any>; variables?: Record<string, any>;
  correlationId?: string; createdBy?: string;
}): Promise<string> {
  const version = await getWorkflowVersion(params.workflowId);
  if (!version) throw new Error('No workflow version found');

  const execution = await db.tenantQuery<any>(
    params.hotelId,
    `INSERT INTO workflow_executions (workflow_id, workflow_version_id, hotel_id, trigger_type, trigger_data, variables, correlation_id, created_by, status, started_at)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8, 'running', NOW()) RETURNING *`,
    [
      params.workflowId, version.id, params.hotelId, params.triggerType,
      JSON.stringify(params.triggerData || {}),
      JSON.stringify({ ...version.variables, ...params.variables }),
      params.correlationId || generateCorrelationId(),
      params.createdBy || null,
    ]
  );
  const executionId = execution.rows[0].id;

  // Process steps asynchronously (fire and forget in this context)
  processWorkflowSteps(executionId, version.steps, version.edges, params.hotelId).catch(console.error);

  return executionId;
}

async function processWorkflowSteps(executionId: string, steps: WorkflowStep[], edges: WorkflowEdge[], hotelId: string): Promise<void> {
  try {
    const stepMap = new Map(steps.map(s => [s.id, s]));
    const edgeMap = new Map<string, WorkflowEdge[]>();
    for (const edge of edges) {
      if (!edgeMap.has(edge.from)) edgeMap.set(edge.from, []);
      edgeMap.get(edge.from)!.push(edge);
    }

    const entrySteps = steps.filter(s => !edges.some(e => e.to === s.id));
    const queue: { step: WorkflowStep; attempt: number }[] = entrySteps.map(s => ({ step: s, attempt: 1 }));
    const visited = new Set<string>();

    while (queue.length > 0) {
      const current = queue.shift()!;
      if (visited.has(current.step.id)) continue;
      visited.add(current.step.id);

      const attempt = await executeStep(executionId, current.step, current.attempt, hotelId);
      if (!attempt) continue;

      if (attempt.status === 'completed') {
        const nextEdges = edgeMap.get(current.step.id) || [];
        for (const edge of nextEdges) {
          const nextStep = stepMap.get(edge.to);
          if (nextStep) queue.push({ step: nextStep, attempt: 1 });
        }
      } else if (attempt.status === 'failed' && current.step.on_failure === 'retry' && current.attempt < (current.step.retry_policy?.max_attempts || 3)) {
        queue.push({ step: current.step, attempt: current.attempt + 1 });
      }
    }

    const status = visited.size === steps.length ? 'completed' : 'failed';
    await db.query(
      `UPDATE workflow_executions SET status = $1, completed_at = NOW(), duration_ms = EXTRACT(EPOCH FROM (NOW() - started_at))::INT * 1000 WHERE id = $2`,
      [status, executionId]
    );
  } catch (err: any) {
    await db.query(
      `UPDATE workflow_executions SET status = 'failed', error_message = $1, completed_at = NOW() WHERE id = $2`,
      [err.message, executionId]
    );
  }
}

async function executeStep(executionId: string, step: WorkflowStep, attempt: number, hotelId: string): Promise<any> {
  try {
    const record = await db.query<any>(
      `INSERT INTO workflow_step_attempts (execution_id, step_id, step_type, step_label, status, input, attempt_number, max_attempts, started_at)
       VALUES ($1, $2, $3, $4, 'running', $5::jsonb, $6, $7, NOW()) RETURNING *`,
      [executionId, step.id, step.type, step.label, JSON.stringify(step.config), attempt, step.retry_policy?.max_attempts || 3]
    );

    let output: any = {};

    switch (step.type) {
      case 'delay':
        const ms = step.config.duration_ms || 1000;
        await new Promise(r => setTimeout(r, ms));
        output = { waited_ms: ms };
        break;
      case 'notification':
        output = { notification_sent: true };
        break;
      case 'approval':
        await db.query(`UPDATE workflow_executions SET status = 'waiting_approval' WHERE id = $1`, [executionId]);
        output = { requires_approval: true };
        break;
      case 'action':
      case 'transform':
      case 'script':
        output = { processed: true };
        break;
      case 'condition':
        output = { evaluated: true };
        break;
      case 'parallel':
        output = { parallel: true };
        break;
      default:
        output = { executed: true };
    }

    await db.query(
      `UPDATE workflow_step_attempts SET status = 'completed', output = $1::jsonb, completed_at = NOW(), duration_ms = EXTRACT(EPOCH FROM (NOW() - started_at))::INT * 1000 WHERE id = $2`,
      [JSON.stringify(output), record.rows[0].id]
    );

    return { ...record.rows[0], status: 'completed', output };
  } catch (err: any) {
    await db.query(
      `UPDATE workflow_step_attempts SET status = 'failed', error_message = $1, completed_at = NOW() WHERE execution_id = $2 AND step_id = $3 AND attempt_number = $4`,
      [err.message, executionId, step.id, attempt]
    );
    return { status: 'failed', error_message: err.message };
  }
}

export async function getExecutions(hotelId: string, workflowId?: string, limit = 50): Promise<any[]> {
  const conditions = ['hotel_id = $1'];
  const params: any[] = [hotelId];
  let idx = 2;
  if (workflowId) { conditions.push(`workflow_id = $${idx++}`); params.push(workflowId); }
  const result = await db.tenantQuery<any>(
    hotelId,
    `SELECT * FROM workflow_executions WHERE ${conditions.join(' AND ')} ORDER BY created_at DESC LIMIT $${idx}`,
    [...params, limit]
  );
  return result.rows;
}

export async function getExecutionSteps(executionId: string): Promise<any[]> {
  const result = await db.query<any>('SELECT * FROM workflow_step_attempts WHERE execution_id = $1 ORDER BY attempt_number ASC, started_at ASC', [executionId]);
  return result.rows;
}

export async function cancelExecution(hotelId: string, executionId: string): Promise<void> {
  await db.tenantQuery(hotelId, "UPDATE workflow_executions SET status = 'cancelled', cancelled_at = NOW() WHERE id = $1", [executionId]);
}

export async function deleteWorkflow(hotelId: string, id: string): Promise<void> {
  await db.tenantQuery(hotelId, 'DELETE FROM workflow_definitions WHERE id = $1', [id]);
}
