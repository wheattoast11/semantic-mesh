// Approval workflow utilities and helper functions
import type {
  ApprovalPolicy,
  ApprovalSensitivity,
  ApprovalRequest,
  ApprovalDecision,
} from '../core/types.js';
import { ApprovalManager } from './approval-manager.js';

/**
 * Pre-configured approval policies for common scenarios
 */
export const ApprovalPolicies = {
  /**
   * Low-risk operations: auto-approve after 30 seconds
   */
  lowRisk: (): ApprovalPolicy => ({
    requiredApprovers: 1,
    timeoutMs: 30000,
    timeoutAction: 'allow',
    escalate: false,
  }),

  /**
   * Standard operations: single approver, deny on timeout
   */
  standard: (): ApprovalPolicy => ({
    requiredApprovers: 1,
    timeoutMs: 60000,
    timeoutAction: 'deny',
    escalate: false,
  }),

  /**
   * High-risk operations: single approver, escalate on timeout
   */
  highRisk: (escalateTo: string[]): ApprovalPolicy => ({
    requiredApprovers: 1,
    timeoutMs: 120000,
    timeoutAction: 'escalate',
    escalate: true,
    escalateAfterMs: 120000,
    escalateTo,
    escalateOnDeny: true,
  }),

  /**
   * Critical operations: require 2 approvers, escalate on timeout
   */
  critical: (escalateTo: string[]): ApprovalPolicy => ({
    requiredApprovers: 2,
    timeoutMs: 300000,
    timeoutAction: 'escalate',
    escalate: true,
    escalateAfterMs: 180000,
    escalateTo,
    escalateOnDeny: true,
  }),

  /**
   * Financial operations: require 2 approvers, deny on timeout, no auto-escalation
   */
  financial: (): ApprovalPolicy => ({
    requiredApprovers: 2,
    allowedApprovers: [], // Specify allowed approvers when using
    timeoutMs: 600000, // 10 minutes
    timeoutAction: 'deny',
    escalate: false,
  }),

  /**
   * Data deletion: require approval, escalate on deny
   */
  dataDeletion: (escalateTo: string[]): ApprovalPolicy => ({
    requiredApprovers: 1,
    timeoutMs: 180000, // 3 minutes
    timeoutAction: 'deny',
    escalate: true,
    escalateOnDeny: true,
    escalateTo,
  }),

  /**
   * External API calls: standard approval with escalation option
   */
  externalApi: (escalateTo?: string[]): ApprovalPolicy => ({
    requiredApprovers: 1,
    timeoutMs: 90000,
    timeoutAction: 'deny',
    escalate: escalateTo ? true : false,
    escalateTo: escalateTo || [],
  }),
};

/**
 * Approval guards - validation functions for sensitive operations
 */
export class ApprovalGuards {
  /**
   * Check if operation involves financial transactions
   */
  static isFinancialOperation(taskContext: Record<string, any>): boolean {
    const financialKeywords = ['payment', 'transfer', 'withdraw', 'charge', 'refund', 'invoice'];
    const description = (taskContext.description || '').toLowerCase();
    return financialKeywords.some((keyword) => description.includes(keyword));
  }

  /**
   * Check if operation involves data deletion
   */
  static isDataDeletion(taskContext: Record<string, any>): boolean {
    const deletionKeywords = ['delete', 'remove', 'drop', 'truncate', 'destroy'];
    const description = (taskContext.description || '').toLowerCase();
    return deletionKeywords.some((keyword) => description.includes(keyword));
  }

  /**
   * Check if operation involves external API calls
   */
  static isExternalApi(taskContext: Record<string, any>): boolean {
    return (
      taskContext.external === true ||
      taskContext.api_call === true ||
      taskContext.webhook === true
    );
  }

  /**
   * Check if operation involves sensitive data
   */
  static isSensitiveData(taskContext: Record<string, any>): boolean {
    const sensitiveKeywords = ['password', 'token', 'secret', 'key', 'credential', 'private'];
    const description = (taskContext.description || '').toLowerCase();
    return sensitiveKeywords.some((keyword) => description.includes(keyword));
  }

  /**
   * Determine sensitivity level based on task context
   */
  static determineSensitivity(taskContext: Record<string, any>): ApprovalSensitivity {
    if (this.isFinancialOperation(taskContext)) {
      return 'critical';
    }
    if (this.isDataDeletion(taskContext) || this.isSensitiveData(taskContext)) {
      return 'high';
    }
    if (this.isExternalApi(taskContext)) {
      return 'medium';
    }
    return 'low';
  }

  /**
   * Get recommended policy based on sensitivity
   */
  static getRecommendedPolicy(
    sensitivity: ApprovalSensitivity,
    escalateTo?: string[]
  ): ApprovalPolicy {
    switch (sensitivity) {
      case 'critical':
        return ApprovalPolicies.critical(escalateTo || []);
      case 'high':
        return ApprovalPolicies.highRisk(escalateTo || []);
      case 'medium':
        return ApprovalPolicies.standard();
      case 'low':
        return ApprovalPolicies.lowRisk();
    }
  }
}

/**
 * Approval workflow patterns
 */
export class ApprovalWorkflows {
  /**
   * Simple approval workflow: request and wait
   */
  static async simple(
    manager: ApprovalManager,
    taskId: string,
    agentId: string,
    reason: string,
    policy?: Partial<ApprovalPolicy>
  ): Promise<ApprovalDecision> {
    const request = await manager.requestApproval(taskId, agentId, {
      reason,
      sensitivity: 'medium',
      policy,
    });

    return manager.waitForApproval(request.id);
  }

  /**
   * Multi-approver workflow: require N approvers
   */
  static async multiApprover(
    manager: ApprovalManager,
    taskId: string,
    agentId: string,
    reason: string,
    requiredApprovers: number,
    allowedApprovers?: string[]
  ): Promise<ApprovalDecision> {
    const request = await manager.requestApproval(taskId, agentId, {
      reason,
      sensitivity: 'high',
      policy: {
        requiredApprovers,
        allowedApprovers,
        timeoutMs: 300000, // 5 minutes
        timeoutAction: 'deny',
      },
    });

    return manager.waitForApproval(request.id);
  }

  /**
   * Escalation workflow: escalate on deny or timeout
   */
  static async withEscalation(
    manager: ApprovalManager,
    taskId: string,
    agentId: string,
    reason: string,
    escalateTo: string[]
  ): Promise<ApprovalDecision> {
    const request = await manager.requestApproval(taskId, agentId, {
      reason,
      sensitivity: 'high',
      policy: {
        requiredApprovers: 1,
        timeoutMs: 120000,
        timeoutAction: 'escalate',
        escalate: true,
        escalateAfterMs: 120000,
        escalateTo,
        escalateOnDeny: true,
      },
    });

    return manager.waitForApproval(request.id);
  }

  /**
   * Conditional approval: only require approval if condition met
   */
  static async conditional(
    manager: ApprovalManager,
    taskId: string,
    agentId: string,
    reason: string,
    condition: boolean,
    policy?: Partial<ApprovalPolicy>
  ): Promise<ApprovalDecision | null> {
    if (!condition) {
      return null; // No approval needed
    }

    const request = await manager.requestApproval(taskId, agentId, {
      reason,
      sensitivity: 'medium',
      policy,
    });

    return manager.waitForApproval(request.id);
  }

  /**
   * Async approval: request approval but don't wait (webhook-based)
   */
  static async async(
    manager: ApprovalManager,
    taskId: string,
    agentId: string,
    reason: string,
    webhookUrl: string,
    policy?: Partial<ApprovalPolicy>
  ): Promise<ApprovalRequest> {
    return manager.requestApproval(taskId, agentId, {
      reason,
      sensitivity: 'medium',
      policy,
      notification: {
        type: 'webhook',
        webhook: {
          url: webhookUrl,
          method: 'POST',
          retries: 3,
        },
      },
    });
  }

  /**
   * Batch approval: request multiple approvals
   */
  static async batch(
    manager: ApprovalManager,
    requests: Array<{
      taskId: string;
      agentId: string;
      reason: string;
      policy?: Partial<ApprovalPolicy>;
    }>
  ): Promise<ApprovalRequest[]> {
    return Promise.all(
      requests.map((req) =>
        manager.requestApproval(req.taskId, req.agentId, {
          reason: req.reason,
          sensitivity: 'medium',
          policy: req.policy,
        })
      )
    );
  }

  /**
   * Time-based approval: auto-approve during business hours, require approval otherwise
   */
  static async timeBased(
    manager: ApprovalManager,
    taskId: string,
    agentId: string,
    reason: string,
    businessHoursOnly: boolean = true
  ): Promise<ApprovalDecision | null> {
    const now = new Date();
    const hour = now.getHours();
    const day = now.getDay();

    const isBusinessHours = day >= 1 && day <= 5 && hour >= 9 && hour < 17;

    if (businessHoursOnly && !isBusinessHours) {
      // Outside business hours - require approval
      const request = await manager.requestApproval(taskId, agentId, {
        reason: `${reason} (outside business hours)`,
        sensitivity: 'high',
        policy: {
          timeoutMs: 180000,
          timeoutAction: 'deny',
        },
      });

      return manager.waitForApproval(request.id);
    }

    // During business hours - auto-approve
    return null;
  }
}

/**
 * Approval rate limiter - prevent approval spam
 */
export class ApprovalRateLimiter {
  private requestCounts: Map<string, { count: number; resetAt: Date }> = new Map();

  constructor(
    private maxRequestsPerHour: number = 10,
    private maxRequestsPerDay: number = 50
  ) {}

  /**
   * Check if agent can make approval request
   */
  canRequest(agentId: string): { allowed: boolean; reason?: string } {
    const now = new Date();
    const hourKey = `${agentId}:hour:${now.getHours()}`;
    const dayKey = `${agentId}:day:${now.getDate()}`;

    const hourData = this.requestCounts.get(hourKey);
    const dayData = this.requestCounts.get(dayKey);

    // Check hourly limit
    if (hourData && hourData.count >= this.maxRequestsPerHour) {
      return {
        allowed: false,
        reason: `Hourly limit exceeded (${this.maxRequestsPerHour} requests/hour)`,
      };
    }

    // Check daily limit
    if (dayData && dayData.count >= this.maxRequestsPerDay) {
      return {
        allowed: false,
        reason: `Daily limit exceeded (${this.maxRequestsPerDay} requests/day)`,
      };
    }

    return { allowed: true };
  }

  /**
   * Record approval request
   */
  recordRequest(agentId: string): void {
    const now = new Date();
    const hourKey = `${agentId}:hour:${now.getHours()}`;
    const dayKey = `${agentId}:day:${now.getDate()}`;

    // Update hourly count
    const hourData = this.requestCounts.get(hourKey) || {
      count: 0,
      resetAt: new Date(now.getTime() + 3600000),
    };
    hourData.count++;
    this.requestCounts.set(hourKey, hourData);

    // Update daily count
    const dayData = this.requestCounts.get(dayKey) || {
      count: 0,
      resetAt: new Date(now.getTime() + 86400000),
    };
    dayData.count++;
    this.requestCounts.set(dayKey, dayData);

    // Clean up expired entries
    this.cleanup();
  }

  /**
   * Clean up expired rate limit entries
   */
  private cleanup(): void {
    const now = new Date();
    const entries = Array.from(this.requestCounts.entries());
    for (const [key, data] of entries) {
      if (data.resetAt < now) {
        this.requestCounts.delete(key);
      }
    }
  }

  /**
   * Reset rate limits for agent
   */
  reset(agentId: string): void {
    const keys = Array.from(this.requestCounts.keys());
    for (const key of keys) {
      if (key.startsWith(agentId)) {
        this.requestCounts.delete(key);
      }
    }
  }
}

/**
 * Approval audit logger
 */
export class ApprovalAuditLogger {
  private logs: Array<{
    timestamp: Date;
    event: string;
    approvalId: string;
    details: any;
  }> = [];

  /**
   * Log approval event
   */
  log(event: string, approvalId: string, details?: any): void {
    this.logs.push({
      timestamp: new Date(),
      event,
      approvalId,
      details,
    });

    console.log(`[APPROVAL AUDIT] ${event} - ${approvalId}`, details || '');
  }

  /**
   * Get audit log for approval
   */
  getAuditLog(approvalId: string): Array<any> {
    return this.logs.filter((log) => log.approvalId === approvalId);
  }

  /**
   * Get all audit logs
   */
  getAllLogs(): Array<any> {
    return [...this.logs];
  }

  /**
   * Export audit logs as JSON
   */
  export(): string {
    return JSON.stringify(this.logs, null, 2);
  }

  /**
   * Clear audit logs
   */
  clear(): void {
    this.logs = [];
  }
}
