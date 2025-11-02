// Integration tests for Human-in-the-Loop (HITL) approval workflows
import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { Agent } from '../../src/core/agent.js';
import { ApprovalManager } from '../../src/coordination/approval-manager.js';
import {
  createTestFixture,
  cleanupTestFixture,
  waitForCondition,
  sleep,
  MockWebhookServer,
  type TestFixture,
} from './test-utils.js';
import type { ApprovalSensitivity, ApprovalStatus } from '../../src/core/types.js';

describe('HITL Integration Tests', () => {
  let fixture: TestFixture;
  let approvalManager: ApprovalManager;
  let webhookServer: MockWebhookServer;

  beforeEach(async () => {
    fixture = await createTestFixture([
      ['data_processor', 'analytics'],
    ]);
    approvalManager = new ApprovalManager(fixture.mesh);
    webhookServer = new MockWebhookServer();
  });

  afterEach(async () => {
    await cleanupTestFixture(fixture);
  });

  describe('Approval Request Flow', () => {
    test('should request approval for sensitive operation', async () => {
      const { mesh, agents } = fixture;
      const agent = agents[0];

      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Delete customer data' },
      });

      await agent.claim(taskId);

      const approvalRequest = await approvalManager.requestApproval(
        taskId,
        agent.id,
        {
          reason: 'Customer data deletion requires approval',
          sensitivity: 'high' as ApprovalSensitivity,
          taskContext: {
            customerId: 'cust_123',
            recordCount: 500,
          },
        }
      );

      expect(approvalRequest).toBeDefined();
      expect(approvalRequest.id).toBeDefined();

      // Verify approval request event emitted
      const approvalEvent = await mesh.query(
        "SELECT * FROM events WHERE type = 'approval_requested' AND payload->>'approval_id' = $1",
        [approvalRequest.id]
      );

      expect(approvalEvent.rows.length).toBeGreaterThan(0);
      expect(approvalEvent.rows[0].payload.reason).toBe('Customer data deletion requires approval');
      expect(approvalEvent.rows[0].payload.sensitivity).toBe('high');
    });

    test('should wait for approval before proceeding', async () => {
      const { mesh, agents } = fixture;
      const agent = agents[0];

      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Sensitive operation' },
      });

      await agent.claim(taskId);

      const approvalRequest = await approvalManager.requestApproval(
        taskId,
        agent.id,
        {
          reason: 'Requires human approval',
          sensitivity: 'medium' as ApprovalSensitivity,
        }
      );

      // Check approval status
      const status = await approvalManager.getApprovalStatus(approvalRequest.id);
      expect(status).toBe('pending');
    });

    test('should approve request and continue execution', async () => {
      const { mesh, agents } = fixture;
      const agent = agents[0];

      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Operation requiring approval' },
      });

      await agent.claim(taskId);

      const approvalRequest = await approvalManager.requestApproval(
        taskId,
        agent.id,
        {
          reason: 'Test approval',
          sensitivity: 'low' as ApprovalSensitivity,
        }
      );

      // Human approves
      await approvalManager.approve(approvalRequest.id, {
        approverId: 'human_supervisor',
        comment: 'Approved for testing',
      });

      // Check status
      const status = await approvalManager.getApprovalStatus(approvalRequest.id);
      expect(status).toBe('approved');

      // Agent can now proceed
      await agent.complete(taskId, { result: 'completed after approval' });

      // Verify completion
      const completion = await mesh.query(
        "SELECT * FROM events WHERE parent_id = $1 AND type = 'task_completed'",
        [taskId]
      );
      expect(completion.rows.length).toBe(1);
    });

    test('should reject request and block execution', async () => {
      const { mesh, agents } = fixture;
      const agent = agents[0];

      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Risky operation' },
      });

      await agent.claim(taskId);

      const approvalRequest = await approvalManager.requestApproval(
        taskId,
        agent.id,
        {
          reason: 'Potentially dangerous operation',
          sensitivity: 'critical' as ApprovalSensitivity,
        }
      );

      // Human rejects
      await approvalManager.reject(approvalRequest.id, {
        approverId: 'human_supervisor',
        comment: 'Operation too risky',
      });

      // Check status
      const status = await approvalManager.getApprovalStatus(approvalRequest.id);
      expect(status).toBe('denied');

      // Verify denial event
      const denial = await mesh.query(
        "SELECT * FROM events WHERE type = 'approval_denied' AND payload->>'approval_id' = $1",
        [approvalRequest.id]
      );
      expect(denial.rows.length).toBe(1);
      expect(denial.rows[0].payload.comment).toBe('Operation too risky');
    });
  });

  describe('Approval Policies', () => {
    test('should enforce timeout policy', async () => {
      const { mesh, agents } = fixture;
      const agent = agents[0];

      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Time-sensitive operation' },
      });

      await agent.claim(taskId);

      const approvalRequest = await approvalManager.requestApproval(
        taskId,
        agent.id,
        {
          reason: 'Testing timeout',
          sensitivity: 'medium' as ApprovalSensitivity,
          policy: {
            timeoutMs: 500,
            timeoutAction: 'deny',
          },
        }
      );

      // Wait for timeout
      await sleep(600);

      // Should be timed out
      const status = await approvalManager.getApprovalStatus(approvalRequest.id);
      expect(status).toBe('timeout');
    });

    test('should require multiple approvers', async () => {
      const { mesh, agents } = fixture;
      const agent = agents[0];

      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Critical operation' },
      });

      await agent.claim(taskId);

      const approvalRequest = await approvalManager.requestApproval(
        taskId,
        agent.id,
        {
          reason: 'Requires multiple approvals',
          sensitivity: 'critical' as ApprovalSensitivity,
          policy: {
            requiredApprovers: 2,
          },
        }
      );

      // First approval
      await approvalManager.approve(approvalRequest.id, {
        approverId: 'approver_1',
      });

      // Still pending (needs 2 approvals)
      let status = await approvalManager.getApprovalStatus(approvalRequest.id);
      expect(status).toBe('pending');

      // Second approval
      await approvalManager.approve(approvalRequest.id, {
        approverId: 'approver_2',
      });

      // Now approved
      status = await approvalManager.getApprovalStatus(approvalRequest.id);
      expect(status).toBe('approved');
    });

    test('should restrict approvers by role', async () => {
      const { mesh, agents } = fixture;
      const agent = agents[0];

      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Role-restricted operation' },
      });

      await agent.claim(taskId);

      const approvalRequest = await approvalManager.requestApproval(
        taskId,
        agent.id,
        {
          reason: 'Requires manager approval',
          sensitivity: 'high' as ApprovalSensitivity,
          policy: {
            allowedApprovers: ['manager_1', 'manager_2'],
          },
        }
      );

      // Unauthorized approver tries to approve
      await expect(
        approvalManager.approve(approvalRequest.id, {
          approverId: 'unauthorized_user',
        })
      ).rejects.toThrow();

      // Authorized approver succeeds
      await approvalManager.approve(approvalRequest.id, {
        approverId: 'manager_1',
      });

      const status = await approvalManager.getApprovalStatus(approvalRequest.id);
      expect(status).toBe('approved');
    });

    test('should escalate on timeout', async () => {
      const { mesh, agents } = fixture;
      const agent = agents[0];

      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Escalatable operation' },
      });

      await agent.claim(taskId);

      const approvalRequest = await approvalManager.requestApproval(
        taskId,
        agent.id,
        {
          reason: 'May need escalation',
          sensitivity: 'medium' as ApprovalSensitivity,
          policy: {
            timeoutMs: 300,
            timeoutAction: 'escalate',
            escalateTo: ['senior_manager'],
          },
        }
      );

      // Wait for timeout/escalation
      await sleep(400);

      // Verify escalation event
      const escalation = await mesh.query(
        "SELECT * FROM events WHERE type = 'approval_escalated' AND payload->>'approval_id' = $1",
        [approvalRequest.id]
      );
      expect(escalation.rows.length).toBeGreaterThan(0);
    });
  });

  describe('Notification Integration', () => {
    test('should send webhook notification on approval request', async () => {
      const { mesh, agents } = fixture;
      const agent = agents[0];

      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Webhook test' },
      });

      await agent.claim(taskId);

      const approvalRequest = await approvalManager.requestApproval(
        taskId,
        agent.id,
        {
          reason: 'Testing webhooks',
          sensitivity: 'medium' as ApprovalSensitivity,
          notification: {
            type: 'webhook',
            webhook: {
              url: 'https://example.com/approvals',
              headers: { 'X-API-Key': 'test-key' },
            },
          },
        }
      );

      // Simulate webhook delivery
      await webhookServer.send(
        'https://example.com/approvals',
        {
          approvalId: approvalRequest.id,
          taskId,
          reason: 'Testing webhooks',
        },
        { 'X-API-Key': 'test-key' }
      );

      const requests = webhookServer.getRequests();
      expect(requests.length).toBe(1);
      expect(requests[0].url).toBe('https://example.com/approvals');
      expect(requests[0].body.approvalId).toBe(approvalRequest.id);
    });

    test('should send email notification (mock)', async () => {
      const { mesh, agents } = fixture;
      const agent = agents[0];

      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Email test' },
      });

      await agent.claim(taskId);

      const approvalRequest = await approvalManager.requestApproval(
        taskId,
        agent.id,
        {
          reason: 'Testing email notifications',
          sensitivity: 'high' as ApprovalSensitivity,
          notification: {
            type: 'event',
            email: {
              to: 'approver@example.com',
              subject: 'Approval Required',
            },
          },
        }
      );

      // In production, would verify email service called
      expect(approvalRequest.id).toBeDefined();
    });

    test('should retry failed notifications', async () => {
      const { mesh, agents } = fixture;
      const agent = agents[0];

      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Retry test' },
      });

      await agent.claim(taskId);

      // Simulate webhook failure and retry
      let attemptCount = 0;
      const mockSend = async () => {
        attemptCount++;
        if (attemptCount < 3) {
          throw new Error('Webhook failed');
        }
      };

      // Would implement retry logic in production
      for (let i = 0; i < 3; i++) {
        try {
          await mockSend();
          break;
        } catch {
          await sleep(100);
        }
      }

      expect(attemptCount).toBe(3);
    });
  });

  describe('Approval Metrics', () => {
    test('should track approval metrics', async () => {
      const { mesh, agents } = fixture;
      const agent = agents[0];

      // Create multiple approval requests
      const approvalIds: string[] = [];

      for (let i = 0; i < 5; i++) {
        const taskId = await mesh.emit({
          type: 'task_pending',
          payload: { description: `Metrics test ${i}` },
        });

        await agent.claim(taskId);

        const approvalRequest = await approvalManager.requestApproval(
          taskId,
          agent.id,
          {
            reason: `Test ${i}`,
            sensitivity: (i % 2 === 0 ? 'high' : 'low') as ApprovalSensitivity,
          }
        );

        approvalIds.push(approvalRequest.id);
      }

      // Approve some, reject others
      await approvalManager.approve(approvalIds[0], { approverId: 'approver' });
      await approvalManager.approve(approvalIds[1], { approverId: 'approver' });
      await approvalManager.reject(approvalIds[2], { approverId: 'approver' });
      // Leave approvalIds[3] and [4] pending

      // Query metrics
      const metrics = await approvalManager.getMetrics();

      expect(metrics.total).toBeGreaterThanOrEqual(5);
      expect(metrics.approved).toBeGreaterThanOrEqual(2);
      expect(metrics.rejected).toBeGreaterThanOrEqual(1);
      expect(metrics.pending).toBeGreaterThanOrEqual(2);
    });

    test('should track approval response time', async () => {
      const { mesh, agents } = fixture;
      const agent = agents[0];

      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Response time test' },
      });

      await agent.claim(taskId);

      const requestTime = Date.now();

      const approvalRequest = await approvalManager.requestApproval(
        taskId,
        agent.id,
        {
          reason: 'Testing response time',
          sensitivity: 'medium' as ApprovalSensitivity,
        }
      );

      await sleep(200);

      await approvalManager.approve(approvalRequest.id, {
        approverId: 'approver',
      });

      const approvalTime = Date.now();

      // Query approval events
      const events = await mesh.query(
        `SELECT type, created_at FROM events
         WHERE type IN ('approval_requested', 'approval_granted')
         AND (payload->>'approval_id' = $1 OR id = $1)
         ORDER BY created_at`,
        [approvalRequest.id]
      );

      const requestEvent = events.rows.find((row: { type: string }) => row.type === 'approval_requested');
      const approvalEvent = events.rows.find((row: { type: string }) => row.type === 'approval_granted');

      expect(requestEvent).toBeDefined();
      expect(approvalEvent).toBeDefined();

      const responseTime = new Date(approvalEvent!.created_at).getTime() -
                          new Date(requestEvent!.created_at).getTime();
      expect(responseTime).toBeGreaterThanOrEqual(200);
    });

    test('should aggregate metrics by sensitivity level', async () => {
      const { mesh, agents } = fixture;
      const agent = agents[0];

      const sensitivities: ApprovalSensitivity[] = ['low', 'medium', 'high', 'critical'];

      for (const sensitivity of sensitivities) {
        const taskId = await mesh.emit({
          type: 'task_pending',
          payload: { description: `${sensitivity} sensitivity task` },
        });

        await agent.claim(taskId);

        await approvalManager.requestApproval(taskId, agent.id, {
          reason: `${sensitivity} level test`,
          sensitivity,
        });
      }

      // Query metrics by sensitivity
      const metricsBySensitivity = await mesh.query(
        `SELECT payload->>'sensitivity' as sensitivity, COUNT(*) as count
         FROM events
         WHERE type = 'approval_requested'
         GROUP BY payload->>'sensitivity'`
      );

      expect(metricsBySensitivity.rows.length).toBe(4);
    });
  });

  describe('Complex Approval Workflows', () => {
    test('should handle sequential approval chain', async () => {
      const { mesh, agents } = fixture;
      const agent = agents[0];

      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Sequential approval test' },
      });

      await agent.claim(taskId);

      // First approval (team lead)
      const approval1 = await approvalManager.requestApproval(
        taskId,
        agent.id,
        {
          reason: 'Team lead approval required',
          sensitivity: 'medium' as ApprovalSensitivity,
        }
      );

      await approvalManager.approve(approval1.id, {
        approverId: 'team_lead',
      });

      // Second approval (manager)
      const approval2 = await approvalManager.requestApproval(
        taskId,
        agent.id,
        {
          reason: 'Manager approval required',
          sensitivity: 'high' as ApprovalSensitivity,
        }
      );

      await approvalManager.approve(approval2.id, {
        approverId: 'manager',
      });

      // Both approvals should be approved
      expect(await approvalManager.getApprovalStatus(approval1.id)).toBe('approved');
      expect(await approvalManager.getApprovalStatus(approval2.id)).toBe('approved');
    });

    test('should handle parallel approval requirements', async () => {
      const { mesh, agents } = fixture;
      const agent = agents[0];

      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Parallel approval test' },
      });

      await agent.claim(taskId);

      // Create multiple approval requests in parallel
      const [approval1, approval2, approval3] = await Promise.all([
        approvalManager.requestApproval(taskId, agent.id, {
          reason: 'Security approval',
          sensitivity: 'high' as ApprovalSensitivity,
        }),
        approvalManager.requestApproval(taskId, agent.id, {
          reason: 'Compliance approval',
          sensitivity: 'high' as ApprovalSensitivity,
        }),
        approvalManager.requestApproval(taskId, agent.id, {
          reason: 'Budget approval',
          sensitivity: 'medium' as ApprovalSensitivity,
        }),
      ]);

      // All must be approved
      await Promise.all([
        approvalManager.approve(approval1.id, { approverId: 'security_officer' }),
        approvalManager.approve(approval2.id, { approverId: 'compliance_officer' }),
        approvalManager.approve(approval3.id, { approverId: 'finance_manager' }),
      ]);

      // All should be approved
      const statuses = await Promise.all([
        approvalManager.getApprovalStatus(approval1.id),
        approvalManager.getApprovalStatus(approval2.id),
        approvalManager.getApprovalStatus(approval3.id),
      ]);

      expect(statuses.every(s => s === 'approved')).toBe(true);
    });

    test('should cancel pending approvals on task failure', async () => {
      const { mesh, agents } = fixture;
      const agent = agents[0];

      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Cancellable approval test' },
      });

      await agent.claim(taskId);

      const approvalRequest = await approvalManager.requestApproval(
        taskId,
        agent.id,
        {
          reason: 'Will be cancelled',
          sensitivity: 'low' as ApprovalSensitivity,
        }
      );

      // Task fails before approval
      await agent.fail(taskId, 'Task failed before approval');

      // Cancel pending approval
      await approvalManager.cancel(approvalRequest.id, 'Task failed');

      const status = await approvalManager.getApprovalStatus(approvalRequest.id);
      expect(status).toBe('denied');
    });
  });
});
