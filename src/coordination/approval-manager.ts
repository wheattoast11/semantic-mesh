// ApprovalManager - Production-ready HITL approval system
import { v4 as uuidv4 } from 'uuid';
import { Mesh } from '../core/mesh.js';
import type {
  ApprovalRequest,
  ApprovalResponse,
  ApprovalDecision,
  ApprovalPolicy,
  ApprovalStatus,
  ApprovalSensitivity,
  ApprovalNotification,
  ApprovalMetrics,
} from '../core/types.js';
import { SemanticMeshError, ValidationError, TimeoutError, withErrorContext, withTimeout, isValidUUID } from '../core/errors.js';

export class ApprovalError extends SemanticMeshError {
  constructor(message: string, details?: any) {
    super(message, 'APPROVAL_ERROR', details);
    this.name = 'ApprovalError';
  }
}

export interface ApprovalRequestOptions {
  reason: string;
  sensitivity?: ApprovalSensitivity;
  taskContext?: Record<string, any>;
  policy?: Partial<ApprovalPolicy>;
  metadata?: Record<string, any>;
  notification?: ApprovalNotification;
}

export class ApprovalManager {
  private mesh: Mesh;
  private notifications: Map<string, ApprovalNotification> = new Map();
  private timeoutHandlers: Map<string, NodeJS.Timeout> = new Map();
  private escalationHandlers: Map<string, NodeJS.Timeout> = new Map();

  constructor(mesh: Mesh) {
    if (!mesh) {
      throw new ValidationError('Mesh instance is required', { mesh });
    }
    this.mesh = mesh;
  }

  /**
   * Request approval for a task operation
   */
  async requestApproval(
    taskId: string,
    agentId: string,
    options: ApprovalRequestOptions
  ): Promise<ApprovalRequest> {
    return withErrorContext(async () => {
      // Validate inputs
      if (!isValidUUID(taskId)) {
        throw new ValidationError('Task ID must be a valid UUID', { taskId });
      }
      if (!isValidUUID(agentId)) {
        throw new ValidationError('Agent ID must be a valid UUID', { agentId });
      }
      if (!options.reason || typeof options.reason !== 'string') {
        throw new ValidationError('Approval reason is required', { options });
      }

      const approvalId = uuidv4();
      const sensitivity = options.sensitivity || 'medium';
      const policy = this.buildPolicy(options.policy);
      const taskContext = options.taskContext || {};
      const metadata = options.metadata || {};

      // Calculate timeout and escalation timestamps
      const requestedAt = new Date();
      const timeoutAt = policy.timeoutMs
        ? new Date(requestedAt.getTime() + policy.timeoutMs)
        : null;
      const escalateAt = policy.escalateAfterMs
        ? new Date(requestedAt.getTime() + policy.escalateAfterMs)
        : null;

      // Insert approval request
      const result = await withTimeout(
        this.mesh.query(
          `
          INSERT INTO approval_requests (
            id, task_id, agent_id, reason, sensitivity, task_context,
            status, requested_at, policy, timeout_at, escalate_at, metadata
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
          RETURNING *
          `,
          [
            approvalId,
            taskId,
            agentId,
            options.reason,
            sensitivity,
            JSON.stringify(taskContext),
            'pending',
            requestedAt,
            JSON.stringify(policy),
            timeoutAt,
            escalateAt,
            JSON.stringify(metadata),
          ]
        ),
        5000,
        'approval request insertion'
      );

      const approvalRequest = this.mapRowToApprovalRequest(result.rows[0]);

      // Emit approval_requested event
      await this.mesh.emit({
        type: 'approval_requested',
        payload: {
          approval_id: approvalId,
          task_id: taskId,
          agent_id: agentId,
          reason: options.reason,
          sensitivity,
          policy,
        },
      });

      // Set up notification if provided
      if (options.notification) {
        this.notifications.set(approvalId, options.notification);
        await this.sendNotification(approvalRequest, options.notification);
      }

      // Set up timeout handler
      if (policy.timeoutMs) {
        this.setupTimeoutHandler(approvalRequest);
      }

      // Set up escalation handler
      if (policy.escalateAfterMs) {
        this.setupEscalationHandler(approvalRequest);
      }

      console.log(`Approval ${approvalId} requested for task ${taskId} by agent ${agentId}`);
      return approvalRequest;
    }, 'Approval request', ApprovalError);
  }

  /**
   * Wait for approval decision (blocking)
   */
  async waitForApproval(approvalId: string, timeoutMs?: number): Promise<ApprovalDecision> {
    return withErrorContext(async () => {
      if (!isValidUUID(approvalId)) {
        throw new ValidationError('Approval ID must be a valid UUID', { approvalId });
      }

      const maxTimeout = timeoutMs || 300000; // Default 5 minutes max wait
      const pollInterval = 1000; // Poll every second
      const startTime = Date.now();

      while (Date.now() - startTime < maxTimeout) {
        const result = await this.mesh.query(
          `SELECT * FROM approval_requests WHERE id = $1`,
          [approvalId]
        );

        if (result.rows.length === 0) {
          throw new ApprovalError('Approval request not found', { approvalId });
        }

        const request = this.mapRowToApprovalRequest(result.rows[0]);

        if (request.status !== 'pending') {
          return {
            approved: request.status === 'approved',
            approvalId: request.id,
            status: request.status,
            approverId: request.approverId,
            respondedAt: request.respondedAt,
            timedOut: request.status === 'timeout',
            escalated: request.status === 'escalated',
          };
        }

        // Wait before next poll
        await new Promise((resolve) => setTimeout(resolve, pollInterval));
      }

      throw new TimeoutError('Approval wait timed out', { approvalId, timeoutMs: maxTimeout });
    }, 'Approval wait', ApprovalError);
  }

  /**
   * Approve a request
   * Supports two signatures:
   * - approve(approvalId: string, options: {approverId: string, comment?: string, metadata?: Record<string, any>})
   * - approve(approvalId: string, approverId: string, comment?: string, metadata?: Record<string, any>)
   */
  async approve(
    approvalIdOrRequest: string | ApprovalRequest,
    approverIdOrOptions: string | { approverId: string; comment?: string; metadata?: Record<string, any> },
    comment?: string,
    metadata?: Record<string, any>
  ): Promise<ApprovalDecision> {
    // Handle overloaded signatures
    let approvalId: string;
    let approverId: string;
    let approvalComment: string | undefined;
    // @ts-ignore - Metadata parameter preserved for API compatibility but not yet used
    let _approvalMetadata: Record<string, any> | undefined;

    if (typeof approvalIdOrRequest === 'string') {
      approvalId = approvalIdOrRequest;
      if (typeof approverIdOrOptions === 'string') {
        // Old signature: approve(approvalId: string, approverId: string, comment?: string, metadata?: Record<string, any>)
        approverId = approverIdOrOptions;
        approvalComment = comment;
        _approvalMetadata = metadata;
      } else {
        // New signature: approve(approvalId: string, options: {approverId: string, ...})
        approverId = approverIdOrOptions.approverId;
        approvalComment = approverIdOrOptions.comment;
        _approvalMetadata = approverIdOrOptions.metadata;
      }
    } else {
      // Signature with ApprovalRequest object: approve(request: ApprovalRequest, options: {...})
      approvalId = approvalIdOrRequest.id;
      if (typeof approverIdOrOptions === 'string') {
        approverId = approverIdOrOptions;
        approvalComment = comment;
        _approvalMetadata = metadata;
      } else {
        approverId = approverIdOrOptions.approverId;
        approvalComment = approverIdOrOptions.comment;
        _approvalMetadata = approverIdOrOptions.metadata;
      }
    }
    return withErrorContext(async () => {
      if (!isValidUUID(approvalId)) {
        throw new ValidationError('Approval ID must be a valid UUID', { approvalId });
      }
      if (!approverId || typeof approverId !== 'string') {
        throw new ValidationError('Approver ID is required', { approverId });
      }

      // Get current request
      const current = await this.getApprovalRequest(approvalId);
      if (!current) {
        throw new ApprovalError('Approval request not found', { approvalId });
      }
      if (current.status !== 'pending') {
        throw new ApprovalError('Approval request is not pending', {
          approvalId,
          currentStatus: current.status,
        });
      }

      // Validate approver is allowed
      if (
        current.policy.allowedApprovers &&
        current.policy.allowedApprovers.length > 0 &&
        !current.policy.allowedApprovers.includes(approverId)
      ) {
        throw new ApprovalError('Approver not authorized', {
          approvalId,
          approverId,
          allowedApprovers: current.policy.allowedApprovers,
        });
      }

      const response: ApprovalResponse = {
        approverId,
        approved: true,
        respondedAt: new Date(),
        comment,
        metadata,
      };

      // Handle multi-approver scenario
      const currentApprovers = current.approvers || [];
      const newApprovers = [...currentApprovers, response];
      const requiredApprovers = current.policy.requiredApprovers || 1;

      const approvedCount = newApprovers.filter((r) => r.approved).length;
      const finalStatus: ApprovalStatus = approvedCount >= requiredApprovers ? 'approved' : 'pending';

      // Update request
      const result = await this.mesh.query(
        `
        UPDATE approval_requests
        SET status = $1,
            approver_id = $2,
            approvers = $3,
            responded_at = $4,
            updated_at = NOW()
        WHERE id = $5 AND status = 'pending'
        RETURNING *
        `,
        [
          finalStatus,
          approverId,
          JSON.stringify(newApprovers),
          finalStatus === 'approved' ? new Date() : null,
          approvalId,
        ]
      );

      if (result.rows.length === 0) {
        throw new ApprovalError('Failed to update approval request (may have been modified)', {
          approvalId,
        });
      }

      // Clean up handlers if approved
      if (finalStatus === 'approved') {
        this.cleanupHandlers(approvalId);

        // Emit approval_granted event
        await this.mesh.emit({
          type: 'approval_granted',
          payload: {
            approval_id: approvalId,
            task_id: current.taskId,
            agent_id: current.agentId,
            approver_id: approverId,
            comment,
          },
        });
      }

      console.log(`Approval ${approvalId} ${finalStatus === 'approved' ? 'granted' : 'partially approved'} by ${approverId}`);

      return {
        approved: finalStatus === 'approved',
        approvalId,
        status: finalStatus,
        approverId,
        respondedAt: response.respondedAt,
        comment: approvalComment,
      };
    }, 'Approval grant', ApprovalError);
  }

  /**
   * Deny a request
   */
  async deny(
    approvalId: string,
    approverId: string,
    comment?: string,
    metadata?: Record<string, any>
  ): Promise<ApprovalDecision> {
    return withErrorContext(async () => {
      if (!isValidUUID(approvalId)) {
        throw new ValidationError('Approval ID must be a valid UUID', { approvalId });
      }
      if (!approverId || typeof approverId !== 'string') {
        throw new ValidationError('Approver ID is required', { approverId });
      }

      // Get current request
      const current = await this.getApprovalRequest(approvalId);
      if (!current) {
        throw new ApprovalError('Approval request not found', { approvalId });
      }
      if (current.status !== 'pending') {
        throw new ApprovalError('Approval request is not pending', {
          approvalId,
          currentStatus: current.status,
        });
      }

      // Validate approver is allowed
      if (
        current.policy.allowedApprovers &&
        current.policy.allowedApprovers.length > 0 &&
        !current.policy.allowedApprovers.includes(approverId)
      ) {
        throw new ApprovalError('Approver not authorized', {
          approvalId,
          approverId,
          allowedApprovers: current.policy.allowedApprovers,
        });
      }

      const response: ApprovalResponse = {
        approverId,
        approved: false,
        respondedAt: new Date(),
        comment,
        metadata,
      };

      const currentApprovers = current.approvers || [];
      const newApprovers = [...currentApprovers, response];

      // Check if should escalate on deny
      if (current.policy.escalateOnDeny && current.policy.escalateTo) {
        return this.escalateRequest(approvalId, `Denied by ${approverId}: ${comment || 'No comment'}`);
      }

      // Update request to denied
      const result = await this.mesh.query(
        `
        UPDATE approval_requests
        SET status = 'denied',
            approver_id = $1,
            approvers = $2,
            responded_at = NOW(),
            updated_at = NOW()
        WHERE id = $3 AND status = 'pending'
        RETURNING *
        `,
        [approverId, JSON.stringify(newApprovers), approvalId]
      );

      if (result.rows.length === 0) {
        throw new ApprovalError('Failed to update approval request (may have been modified)', {
          approvalId,
        });
      }

      // Clean up handlers
      this.cleanupHandlers(approvalId);

      // Emit approval_denied event
      await this.mesh.emit({
        type: 'approval_denied',
        payload: {
          approval_id: approvalId,
          task_id: current.taskId,
          agent_id: current.agentId,
          approver_id: approverId,
          comment,
        },
      });

      console.log(`Approval ${approvalId} denied by ${approverId}`);

      return {
        approved: false,
        approvalId,
        status: 'denied',
        approverId,
        respondedAt: response.respondedAt,
        comment,
      };
    }, 'Approval denial', ApprovalError);
  }

  /**
   * Reject a request (alias for deny)
   */
  async reject(
    approvalId: string,
    options: { approverId: string; comment?: string; metadata?: Record<string, any> }
  ): Promise<ApprovalDecision> {
    return this.deny(approvalId, options.approverId, options.comment, options.metadata);
  }

  /**
   * Cancel an approval request (alias for cancelApproval)
   */
  async cancel(approvalId: string, reason: string): Promise<void> {
    return this.cancelApproval(approvalId, reason);
  }

  /**
   * Get approval status
   */
  async getApprovalStatus(approvalId: string): Promise<ApprovalStatus> {
    if (!isValidUUID(approvalId)) {
      throw new ValidationError('Approval ID must be a valid UUID', { approvalId });
    }

    const request = await this.getApprovalRequest(approvalId);
    if (!request) {
      throw new ApprovalError('Approval request not found', { approvalId });
    }

    return request.status;
  }

  /**
   * Get pending approvals (optionally filtered by approver, sensitivity, etc.)
   */
  async getPendingApprovals(options?: {
    approverId?: string;
    sensitivity?: ApprovalSensitivity;
    limit?: number;
  }): Promise<ApprovalRequest[]> {
    let whereConditions = [`status = 'pending'`];
    const params: any[] = [];
    let paramIndex = 1;

    if (options?.approverId) {
      whereConditions.push(
        `(policy->>'allowedApprovers' IS NULL OR policy->'allowedApprovers' @> $${paramIndex})`
      );
      params.push(JSON.stringify([options.approverId]));
      paramIndex++;
    }

    if (options?.sensitivity) {
      whereConditions.push(`sensitivity = $${paramIndex}`);
      params.push(options.sensitivity);
      paramIndex++;
    }

    const limit = options?.limit || 100;

    const result = await this.mesh.query(
      `
      SELECT * FROM approval_requests
      WHERE ${whereConditions.join(' AND ')}
      ORDER BY
        CASE sensitivity
          WHEN 'critical' THEN 1
          WHEN 'high' THEN 2
          WHEN 'medium' THEN 3
          WHEN 'low' THEN 4
        END,
        requested_at ASC
      LIMIT $${paramIndex}
      `,
      [...params, limit]
    );

    return result.rows.map(this.mapRowToApprovalRequest);
  }

  /**
   * Get approval request by ID
   */
  async getApprovalRequest(approvalId: string): Promise<ApprovalRequest | null> {
    if (!isValidUUID(approvalId)) {
      throw new ValidationError('Approval ID must be a valid UUID', { approvalId });
    }

    const result = await this.mesh.query(
      `SELECT * FROM approval_requests WHERE id = $1`,
      [approvalId]
    );

    if (result.rows.length === 0) {
      return null;
    }

    return this.mapRowToApprovalRequest(result.rows[0]);
  }

  /**
   * Get approval metrics
   */
  async getMetrics(): Promise<ApprovalMetrics> {
    const result = await this.mesh.query(`
      SELECT
        COUNT(*) as total_requests,
        COUNT(*) FILTER (WHERE status = 'pending') as pending_requests,
        COUNT(*) FILTER (WHERE status = 'approved') as approved_requests,
        COUNT(*) FILTER (WHERE status = 'denied') as denied_requests,
        COUNT(*) FILTER (WHERE status = 'timeout') as timeout_requests,
        COUNT(*) FILTER (WHERE status = 'escalated') as escalated_requests,
        AVG(EXTRACT(EPOCH FROM (responded_at - requested_at)) * 1000)::BIGINT as avg_response_time_ms,
        CASE
          WHEN COUNT(*) FILTER (WHERE status IN ('approved', 'denied', 'timeout')) > 0
          THEN COUNT(*) FILTER (WHERE status = 'approved')::FLOAT / COUNT(*) FILTER (WHERE status IN ('approved', 'denied', 'timeout'))::FLOAT
          ELSE 0
        END as approval_rate
      FROM approval_requests
    `);

    const row = result.rows[0];
    const total = parseInt(row.total_requests || '0') || 0;
    const pending = parseInt(row.pending_requests || '0') || 0;
    const approved = parseInt(row.approved_requests || '0') || 0;
    const denied = parseInt(row.denied_requests || '0') || 0;
    
    return {
      total_requests: total,
      total,
      pending_requests: pending,
      pending,
      approved_requests: approved,
      approved,
      denied_requests: denied,
      rejected: denied, // reject is alias for deny
      denied,
      timeout_requests: parseInt(row.timeout_requests || '0') || 0,
      escalated_requests: parseInt(row.escalated_requests || '0') || 0,
      avg_response_time_ms: parseInt(row.avg_response_time_ms || '0') || 0,
      approval_rate: parseFloat(row.approval_rate || '0') || 0,
    };
  }

  /**
   * Cancel pending approval (admin function)
   */
  async cancelApproval(approvalId: string, reason: string): Promise<void> {
    return withErrorContext(async () => {
      if (!isValidUUID(approvalId)) {
        throw new ValidationError('Approval ID must be a valid UUID', { approvalId });
      }

      await this.mesh.query(
        `
        UPDATE approval_requests
        SET status = 'denied',
            responded_at = NOW(),
            updated_at = NOW(),
            metadata = metadata || jsonb_build_object('cancelled', true, 'cancel_reason', $1)
        WHERE id = $2 AND status = 'pending'
        `,
        [reason, approvalId]
      );

      this.cleanupHandlers(approvalId);
      console.log(`Approval ${approvalId} cancelled: ${reason}`);
    }, 'Approval cancellation', ApprovalError);
  }

  /**
   * Process timeout for an approval request
   */
  private async handleTimeout(approvalId: string): Promise<void> {
    try {
      const current = await this.getApprovalRequest(approvalId);
      if (!current || current.status !== 'pending') {
        return; // Already handled
      }

      const timeoutAction = current.policy.timeoutAction || 'deny';

      if (timeoutAction === 'escalate' && current.policy.escalateTo) {
        await this.escalateRequest(approvalId, 'Approval timeout - escalating');
        return;
      }

      const finalStatus: ApprovalStatus = timeoutAction === 'allow' ? 'approved' : 'timeout';

      await this.mesh.query(
        `
        UPDATE approval_requests
        SET status = $1,
            responded_at = NOW(),
            updated_at = NOW(),
            metadata = metadata || jsonb_build_object('timeout', true, 'timeout_action', $2)
        WHERE id = $3 AND status = 'pending'
        `,
        [finalStatus, timeoutAction, approvalId]
      );

      this.cleanupHandlers(approvalId);

      // Emit timeout event
      await this.mesh.emit({
        type: 'approval_timeout',
        payload: {
          approval_id: approvalId,
          task_id: current.taskId,
          agent_id: current.agentId,
          timeout_action: timeoutAction,
          final_status: finalStatus,
        },
      });

      console.log(`Approval ${approvalId} timed out - action: ${timeoutAction}`);
    } catch (error) {
      console.error(`Error handling timeout for approval ${approvalId}:`, error);
    }
  }

  /**
   * Escalate an approval request
   */
  private async escalateRequest(approvalId: string, reason: string): Promise<ApprovalDecision> {
    const current = await this.getApprovalRequest(approvalId);
    if (!current) {
      throw new ApprovalError('Approval request not found', { approvalId });
    }

    await this.mesh.query(
      `
      UPDATE approval_requests
      SET status = 'escalated',
          responded_at = NOW(),
          updated_at = NOW(),
          metadata = metadata || jsonb_build_object('escalated', true, 'escalation_reason', $1)
      WHERE id = $2
      `,
      [reason, approvalId]
    );

    this.cleanupHandlers(approvalId);

    // Emit escalation event
    await this.mesh.emit({
      type: 'approval_escalated',
      payload: {
        approval_id: approvalId,
        task_id: current.taskId,
        agent_id: current.agentId,
        reason,
        escalate_to: current.policy.escalateTo,
      },
    });

    console.log(`Approval ${approvalId} escalated: ${reason}`);

    return {
      approved: false,
      approvalId,
      status: 'escalated',
      escalated: true,
    };
  }

  /**
   * Set up timeout handler
   */
  private setupTimeoutHandler(request: ApprovalRequest): void {
    if (!request.policy.timeoutMs) {
      return;
    }

    const handler = setTimeout(() => {
      this.handleTimeout(request.id);
    }, request.policy.timeoutMs);

    this.timeoutHandlers.set(request.id, handler);
  }

  /**
   * Set up escalation handler
   */
  private setupEscalationHandler(request: ApprovalRequest): void {
    if (!request.policy.escalateAfterMs) {
      return;
    }

    const handler = setTimeout(() => {
      this.escalateRequest(request.id, 'Auto-escalation timeout reached');
    }, request.policy.escalateAfterMs);

    this.escalationHandlers.set(request.id, handler);
  }

  /**
   * Clean up timeout and escalation handlers
   */
  private cleanupHandlers(approvalId: string): void {
    const timeoutHandler = this.timeoutHandlers.get(approvalId);
    if (timeoutHandler) {
      clearTimeout(timeoutHandler);
      this.timeoutHandlers.delete(approvalId);
    }

    const escalationHandler = this.escalationHandlers.get(approvalId);
    if (escalationHandler) {
      clearTimeout(escalationHandler);
      this.escalationHandlers.delete(approvalId);
    }

    this.notifications.delete(approvalId);
  }

  /**
   * Send notification via configured channel
   */
  private async sendNotification(
    request: ApprovalRequest,
    notification: ApprovalNotification
  ): Promise<void> {
    try {
      if (notification.type === 'webhook' && notification.webhook) {
        await this.sendWebhookNotification(request, notification.webhook);
      } else if (notification.type === 'callback' && notification.callback) {
        await notification.callback(request);
      } else if (notification.type === 'event') {
        // Event already emitted in requestApproval
      }
    } catch (error) {
      console.error(`Failed to send notification for approval ${request.id}:`, error);
      // Non-fatal - approval still created
    }
  }

  /**
   * Send webhook notification with retries
   */
  private async sendWebhookNotification(
    request: ApprovalRequest,
    webhook: NonNullable<ApprovalNotification['webhook']>
  ): Promise<void> {
    const maxRetries = webhook.retries || 3;
    const method = webhook.method || 'POST';

    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        const response = await fetch(webhook.url, {
          method,
          headers: {
            'Content-Type': 'application/json',
            ...webhook.headers,
          },
          body: JSON.stringify({
            approval_id: request.id,
            task_id: request.taskId,
            agent_id: request.agentId,
            reason: request.reason,
            sensitivity: request.sensitivity,
            task_context: request.taskContext,
            requested_at: request.requestedAt,
            policy: request.policy,
          }),
        });

        if (response.ok) {
          return;
        }

        console.warn(
          `Webhook notification attempt ${attempt + 1} failed with status ${response.status}`
        );
      } catch (error) {
        console.warn(`Webhook notification attempt ${attempt + 1} failed:`, error);
      }

      // Wait before retry (exponential backoff)
      if (attempt < maxRetries - 1) {
        await new Promise((resolve) => setTimeout(resolve, Math.pow(2, attempt) * 1000));
      }
    }

    throw new Error('Failed to send webhook notification after retries');
  }

  /**
   * Build complete policy with defaults
   */
  private buildPolicy(partial?: Partial<ApprovalPolicy>): ApprovalPolicy {
    return {
      requiredApprovers: partial?.requiredApprovers || 1,
      allowedApprovers: partial?.allowedApprovers || [],
      timeoutMs: partial?.timeoutMs || 60000,
      timeoutAction: partial?.timeoutAction || 'deny',
      escalate: partial?.escalate || false,
      escalateAfterMs: partial?.escalateAfterMs,
      escalateTo: partial?.escalateTo || [],
      escalateOnDeny: partial?.escalateOnDeny || false,
    };
  }

  /**
   * Map database row to ApprovalRequest
   */
  private mapRowToApprovalRequest(row: any): ApprovalRequest {
    return {
      id: row.id,
      taskId: row.task_id,
      agentId: row.agent_id,
      reason: row.reason,
      sensitivity: row.sensitivity,
      taskContext: row.task_context,
      status: row.status,
      requestedAt: new Date(row.requested_at),
      respondedAt: row.responded_at ? new Date(row.responded_at) : undefined,
      approverId: row.approver_id,
      approvers: row.approvers || [],
      policy: row.policy,
      metadata: row.metadata || {},
    };
  }

  /**
   * Clean up all pending handlers on shutdown
   */
  async shutdown(): Promise<void> {
    const approvalIds = Array.from(this.timeoutHandlers.keys());
    for (const approvalId of approvalIds) {
      this.cleanupHandlers(approvalId);
    }
    console.log('ApprovalManager shut down');
  }
}
