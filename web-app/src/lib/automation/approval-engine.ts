import { db } from '@/lib/db/client';
import { generateCorrelationId } from './utils';

export type ApprovalStrategy = 'any' | 'all' | 'sequential' | 'parallel';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'escalated' | 'expired' | 'cancelled';
export type AssigneeStatus = 'pending' | 'approved' | 'rejected' | 'delegated' | 'escalated' | 'skipped';

export async function createApprovalRequest(params: {
  hotelId: string; title: string; description?: string;
  entityType: string; entityId?: string; requestType: string;
  config?: Record<string, any>; strategy?: ApprovalStrategy;
  escalationMinutes?: number; expiresInMinutes?: number;
  assignees: { userId: string; step?: number }[];
  requestedBy: string; correlationId?: string;
}): Promise<any> {
  const totalSteps = Math.max(...params.assignees.map(a => a.step || 1), 1);
  const expiresAt = params.expiresInMinutes ? new Date(Date.now() + params.expiresInMinutes * 60000).toISOString() : null;

  const request = await db.tenantQuery<any>(
    params.hotelId,
    `INSERT INTO approval_requests (hotel_id, title, description, entity_type, entity_id, request_type, config, approval_strategy, escalation_minutes, expires_at, total_steps, requested_by, correlation_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12, $13) RETURNING *`,
    [
      params.hotelId, params.title, params.description || null,
      params.entityType, params.entityId || null, params.requestType,
      JSON.stringify(params.config || {}), params.strategy || 'any',
      params.escalationMinutes || null, expiresAt,
      totalSteps, params.requestedBy, params.correlationId || generateCorrelationId(),
    ]
  );
  const approvalId = request.rows[0].id;

  // Create assignee records
  for (const assignee of params.assignees) {
    await db.tenantQuery(
      params.hotelId,
      `INSERT INTO approval_assignees (approval_id, user_id, step) VALUES ($1, $2, $3)`,
      [approvalId, assignee.userId, assignee.step || 1]
    );
  }

  return request.rows[0];
}

export async function getApprovalRequests(hotelId: string, opts?: { status?: string; entityType?: string; limit?: number }): Promise<any[]> {
  const conditions = ['hotel_id = $1'];
  const params: any[] = [hotelId];
  let idx = 2;
  if (opts?.status) { conditions.push(`status = $${idx++}`); params.push(opts.status); }
  if (opts?.entityType) { conditions.push(`entity_type = $${idx++}`); params.push(opts.entityType); }
  const result = await db.tenantQuery<any>(hotelId, `SELECT * FROM approval_requests WHERE ${conditions.join(' AND ')} ORDER BY requested_at DESC LIMIT $${idx}`, [...params, opts?.limit || 50]);
  return result.rows;
}

export async function getApprovalById(hotelId: string, id: string): Promise<any> {
  const [request, assignees] = await Promise.all([
    db.tenantQuery<any>(hotelId, 'SELECT * FROM approval_requests WHERE id = $1', [id]),
    db.tenantQuery<any>(hotelId, 'SELECT * FROM approval_assignees WHERE approval_id = $1 ORDER BY step ASC', [id]),
  ]);
  return { ...request.rows[0], assignees: assignees.rows };
}

export async function approveOrReject(params: {
  hotelId: string; approvalId: string; userId: string;
  decision: 'approved' | 'rejected'; comment?: string;
}): Promise<{ status: ApprovalStatus; updated: boolean }> {
  const approvalRes = await db.tenantQuery<any>(params.hotelId, 'SELECT * FROM approval_requests WHERE id = $1', [params.approvalId]);
  const approval = approvalRes.rows[0];
  if (!approval || approval.status !== 'pending') return { status: approval?.status, updated: false };

  await db.tenantQuery(
    params.hotelId,
    `UPDATE approval_assignees SET status = $1, comment = $2, responded_at = NOW()
     WHERE approval_id = $3 AND user_id = $4 AND step = $5`,
    [params.decision, params.comment || null, params.approvalId, params.userId, approval.current_step]
  );

  const strategy = approval.approval_strategy;
  const allDecisions = await db.tenantQuery<any>(
    params.hotelId,
    'SELECT status FROM approval_assignees WHERE approval_id = $1 AND step = $2',
    [params.approvalId, approval.current_step]
  );

  const hasRejection = (allDecisions.rows || []).some((d: any) => d.status === 'rejected');
  const allApproved = (allDecisions.rows || []).every((d: any) => d.status === 'approved');

  let newStatus: ApprovalStatus = 'pending';

  if (hasRejection && (strategy === 'any' || strategy === 'all')) {
    newStatus = 'rejected';
  } else if (allApproved && (strategy === 'all' || strategy === 'sequential')) {
    if (approval.current_step >= approval.total_steps) {
      newStatus = 'approved';
    } else {
      await advanceStep(params.hotelId, params.approvalId, approval.current_step);
    }
  } else if (strategy === 'any' && params.decision === 'approved') {
    // Mark others as skipped
    await db.tenantQuery(
      params.hotelId,
      `UPDATE approval_assignees SET status = 'skipped' WHERE approval_id = $1 AND user_id != $2 AND step = $3`,
      [params.approvalId, params.userId, approval.current_step]
    );
    if (approval.current_step >= approval.total_steps) {
      newStatus = 'approved';
    } else {
      await advanceStep(params.hotelId, params.approvalId, approval.current_step);
    }
  }

  if (newStatus !== 'pending') {
    const decisions = (allDecisions.rows || []).map((d: any) => d.status);
    await db.tenantQuery(
      params.hotelId,
      `UPDATE approval_requests SET status = $1, completed_at = NOW(), decisions = $2::jsonb WHERE id = $3`,
      [newStatus, JSON.stringify(decisions), params.approvalId]
    );
  }

  return { status: newStatus, updated: true };
}

async function advanceStep(hotelId: string, approvalId: string, currentStep: number): Promise<void> {
  await db.tenantQuery(
    hotelId,
    'UPDATE approval_requests SET current_step = current_step + 1 WHERE id = $1',
    [approvalId]
  );
}

export async function cancelApproval(hotelId: string, id: string): Promise<void> {
  await db.tenantQuery(hotelId, "UPDATE approval_requests SET status = 'cancelled', completed_at = NOW() WHERE id = $1", [id]);
}

export async function delegateApproval(params: {
  hotelId: string; approvalId: string; fromUserId: string;
  toUserId: string; reason?: string;
}): Promise<void> {
  await db.tenantQuery(
    params.hotelId,
    `UPDATE approval_assignees SET status = 'delegated', delegated_to = $1, delegation_reason = $2
     WHERE approval_id = $3 AND user_id = $4`,
    [params.toUserId, params.reason || null, params.approvalId, params.fromUserId]
  );

  // Create new assignee for the delegate
  const assigneeRes = await db.tenantQuery<any>(
    params.hotelId,
    'SELECT step FROM approval_assignees WHERE approval_id = $1 AND user_id = $2',
    [params.approvalId, params.fromUserId]
  );
  const assignee = assigneeRes.rows[0];

  await db.tenantQuery(
    params.hotelId,
    `INSERT INTO approval_assignees (approval_id, user_id, step) VALUES ($1, $2, $3)`,
    [params.approvalId, params.toUserId, assignee?.step || 1]
  );
}
