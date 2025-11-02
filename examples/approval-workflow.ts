// Approval Workflow Examples - Comprehensive HITL patterns
import {
  Mesh,
  Agent,
  ApprovalManager,
  ApprovalPolicies,
  ApprovalGuards,
  ApprovalWorkflows,
  ApprovalRateLimiter,
  ApprovalAuditLogger,
} from '../src/index.js';
import type { Task, ApprovalDecision } from '../src/index.js';

async function main() {
  console.log('=== Approval Workflow Examples ===\n');

  // Initialize mesh
  const mesh = new Mesh({ dataDir: './data/approval-demo' });
  await mesh.initialize();

  const approvalManager = new ApprovalManager(mesh);
  const auditLogger = new ApprovalAuditLogger();
  const rateLimiter = new ApprovalRateLimiter(10, 50);

  // Create agents
  const dataAgent = new Agent(mesh, ['data-processing', 'database-operations']);
  await dataAgent.register();

  const financialAgent = new Agent(mesh, ['payment-processing', 'financial-transactions']);
  await financialAgent.register();

  const apiAgent = new Agent(mesh, ['api-integration', 'external-services']);
  await apiAgent.register();

  console.log('Agents registered\n');

  // ========================================
  // Example 1: Simple Approval Workflow
  // ========================================
  console.log('--- Example 1: Simple Approval ---');

  const simpleTask = await mesh.emit({
    type: 'task_pending',
    payload: {
      description: 'Update user preferences',
      requiresApproval: true,
      sensitivity: 'low',
    },
  });

  const simpleApproval = await dataAgent.requestApproval(simpleTask, {
    reason: 'Updating 100 user preferences',
    sensitivity: 'low',
    policy: ApprovalPolicies.lowRisk(),
  });

  auditLogger.log('approval_requested', simpleApproval.id, {
    task: simpleTask.id,
    agent: dataAgent.id,
  });

  // Simulate approver granting approval
  console.log('Simulating approval grant...');
  setTimeout(async () => {
    const decision = await approvalManager.approve(
      simpleApproval.id,
      'manager@company.com',
      'Routine update, approved'
    );
    auditLogger.log('approval_granted', simpleApproval.id, {
      approver: decision.approverId,
    });
  }, 2000);

  const simpleDecision = await dataAgent.waitForApproval(simpleApproval.id, 10000);
  console.log(
    `Simple approval: ${simpleDecision.approved ? 'APPROVED' : 'DENIED'} by ${simpleDecision.approverId}\n`
  );

  // ========================================
  // Example 2: High-Risk Data Deletion
  // ========================================
  console.log('--- Example 2: Data Deletion with Escalation ---');

  const deletionTask = await mesh.emit({
    type: 'task_pending',
    payload: {
      description: 'Delete customer records',
      requiresApproval: true,
      sensitivity: 'high',
      recordCount: 1000,
    },
  });

  const deletionApproval = await dataAgent.requestApproval(deletionTask, {
    reason: 'Deleting 1000 customer records per GDPR request',
    sensitivity: 'high',
    policy: ApprovalPolicies.dataDeletion(['compliance@company.com']),
  });

  auditLogger.log('approval_requested', deletionApproval.id, {
    task: deletionTask.id,
    sensitivity: 'high',
    type: 'data_deletion',
  });

  // Simulate approval
  setTimeout(async () => {
    const decision = await approvalManager.approve(
      deletionApproval.id,
      'compliance@company.com',
      'GDPR compliance verified, approved'
    );
    auditLogger.log('approval_granted', deletionApproval.id, {
      approver: decision.approverId,
      reason: 'GDPR compliance',
    });
  }, 1500);

  const deletionDecision = await dataAgent.waitForApproval(deletionApproval.id, 30000);
  console.log(
    `Deletion approval: ${deletionDecision.approved ? 'APPROVED' : 'DENIED'} by ${deletionDecision.approverId}\n`
  );

  // ========================================
  // Example 3: Multi-Approver Financial Transaction
  // ========================================
  console.log('--- Example 3: Multi-Approver Financial Transaction ---');

  const financialTask = await mesh.emit({
    type: 'task_pending',
    payload: {
      description: 'Process large payment',
      requiresApproval: true,
      sensitivity: 'critical',
      amount: 50000,
      currency: 'USD',
    },
  });

  const financialApproval = await financialAgent.requestApproval(financialTask, {
    reason: 'Process payment of $50,000 to vendor',
    sensitivity: 'critical',
    policy: {
      requiredApprovers: 2,
      allowedApprovers: ['cfo@company.com', 'ceo@company.com', 'finance-director@company.com'],
      timeoutMs: 300000,
      timeoutAction: 'deny',
    },
  });

  auditLogger.log('approval_requested', financialApproval.id, {
    task: financialTask.id,
    amount: 50000,
    requiredApprovers: 2,
  });

  // Simulate two approvers
  setTimeout(async () => {
    await approvalManager.approve(
      financialApproval.id,
      'cfo@company.com',
      'Budget approved, first approval'
    );
    auditLogger.log('approval_partial', financialApproval.id, {
      approver: 'cfo@company.com',
      count: 1,
    });
    console.log('First approval received from CFO');
  }, 1000);

  setTimeout(async () => {
    const decision = await approvalManager.approve(
      financialApproval.id,
      'ceo@company.com',
      'Final approval granted'
    );
    auditLogger.log('approval_granted', financialApproval.id, {
      approver: 'ceo@company.com',
      count: 2,
    });
    console.log('Second approval received from CEO');
  }, 2500);

  const financialDecision = await financialAgent.waitForApproval(financialApproval.id, 30000);
  console.log(
    `Financial approval: ${financialDecision.approved ? 'APPROVED' : 'DENIED'} - Required 2 approvers\n`
  );

  // ========================================
  // Example 4: Conditional Approval with Guards
  // ========================================
  console.log('--- Example 4: Conditional Approval with Guards ---');

  const apiTask = await mesh.emit({
    type: 'task_pending',
    payload: {
      description: 'Call payment API to charge customer',
      requiresApproval: false, // Will be determined by guards
      api: 'stripe.com',
      amount: 1500,
    },
  });

  // Use guards to determine if approval needed
  const taskContext = {
    description: apiTask.payload.description,
    external: true,
    api_call: true,
  };

  const needsApproval =
    ApprovalGuards.isFinancialOperation(taskContext) ||
    ApprovalGuards.isExternalApi(taskContext);

  console.log(`Task requires approval: ${needsApproval}`);

  if (needsApproval) {
    const sensitivity = ApprovalGuards.determineSensitivity(taskContext);
    console.log(`Determined sensitivity: ${sensitivity}`);

    const policy = ApprovalGuards.getRecommendedPolicy(sensitivity, ['team-lead@company.com']);

    const apiApproval = await apiAgent.requestApproval(apiTask, {
      reason: 'External payment API call',
      sensitivity,
      policy,
    });

    // Simulate approval
    setTimeout(async () => {
      await approvalManager.approve(apiApproval.id, 'team-lead@company.com', 'API call approved');
    }, 1000);

    const apiDecision = await apiAgent.waitForApproval(apiApproval.id, 30000);
    console.log(
      `API approval: ${apiDecision.approved ? 'APPROVED' : 'DENIED'} by ${apiDecision.approverId}\n`
    );
  }

  // ========================================
  // Example 5: Execute with Approval (Helper Method)
  // ========================================
  console.log('--- Example 5: Execute with Approval Helper ---');

  const autoTask = await mesh.emit({
    type: 'task_pending',
    payload: {
      description: 'Automated backup deletion',
      requiresApproval: true,
      sensitivity: 'medium',
    },
  });

  const claimedTask = await dataAgent.claim(autoTask.id);

  // Simulate approval in background
  setTimeout(async () => {
    // Get pending approvals for this agent
    const pending = await approvalManager.getPendingApprovals();
    const taskApproval = pending.find((a) => a.taskId === autoTask.id);
    if (taskApproval) {
      await approvalManager.approve(
        taskApproval.id,
        'ops@company.com',
        'Backup cleanup approved'
      );
    }
  }, 1500);

  try {
    const result = await dataAgent.executeWithApproval(
      claimedTask,
      async (task) => {
        console.log('Executing task after approval...');
        return { success: true, deletedBackups: 5 };
      }
    );
    console.log(`Task executed: ${JSON.stringify(result)}\n`);
  } catch (error: any) {
    console.log(`Task execution failed: ${error.message}\n`);
  }

  // ========================================
  // Example 6: Workflow Patterns
  // ========================================
  console.log('--- Example 6: Workflow Patterns ---');

  // Simple workflow
  const workflow1Task = await mesh.emit({
    type: 'task_pending',
    payload: { description: 'Simple workflow task' },
  });

  setTimeout(async () => {
    const pending = await approvalManager.getPendingApprovals();
    const approval = pending.find((a) => a.taskId === workflow1Task.id);
    if (approval) {
      await approvalManager.approve(approval.id, 'approver@company.com');
    }
  }, 1000);

  const workflow1 = await ApprovalWorkflows.simple(
    approvalManager,
    workflow1Task.id,
    dataAgent.id,
    'Simple workflow test'
  );
  console.log(`Simple workflow: ${workflow1.approved ? 'APPROVED' : 'DENIED'}`);

  // Conditional workflow
  const workflow2Task = await mesh.emit({
    type: 'task_pending',
    payload: { description: 'Conditional workflow task', amount: 5000 },
  });

  const requiresHighValueApproval = workflow2Task.payload.amount > 10000;

  const workflow2 = await ApprovalWorkflows.conditional(
    approvalManager,
    workflow2Task.id,
    financialAgent.id,
    'High-value transaction check',
    requiresHighValueApproval
  );

  if (workflow2) {
    console.log(`Conditional workflow: ${workflow2.approved ? 'APPROVED' : 'DENIED'}`);
  } else {
    console.log('Conditional workflow: No approval required');
  }

  // ========================================
  // Example 7: Rate Limiting
  // ========================================
  console.log('\n--- Example 7: Rate Limiting ---');

  for (let i = 0; i < 12; i++) {
    const { allowed, reason } = rateLimiter.canRequest(dataAgent.id);

    if (!allowed) {
      console.log(`Request ${i + 1}: BLOCKED - ${reason}`);
      break;
    }

    console.log(`Request ${i + 1}: Allowed`);
    rateLimiter.recordRequest(dataAgent.id);
  }

  // Reset for cleanup
  rateLimiter.reset(dataAgent.id);

  // ========================================
  // Example 8: Approval Metrics
  // ========================================
  console.log('\n--- Example 8: Approval Metrics ---');

  const metrics = await approvalManager.getMetrics();
  console.log(`
Approval Metrics:
  Total Requests: ${metrics.total_requests}
  Pending: ${metrics.pending_requests}
  Approved: ${metrics.approved_requests}
  Denied: ${metrics.denied_requests}
  Timed Out: ${metrics.timeout_requests}
  Escalated: ${metrics.escalated_requests}
  Avg Response Time: ${metrics.avg_response_time_ms}ms
  Approval Rate: ${(metrics.approval_rate * 100).toFixed(1)}%
  `);

  // ========================================
  // Example 9: Audit Trail
  // ========================================
  console.log('--- Example 9: Audit Trail ---');

  const auditTrail = auditLogger.getAllLogs();
  console.log(`Total audit events: ${auditTrail.length}`);

  console.log('\nRecent audit events:');
  auditTrail.slice(-5).forEach((event) => {
    console.log(`  [${event.timestamp.toISOString()}] ${event.event} - ${event.approvalId}`);
  });

  // Export audit log
  const auditJson = auditLogger.export();
  console.log(`\nAudit log exported (${auditJson.length} bytes)`);

  // ========================================
  // Example 10: Pending Approvals Management
  // ========================================
  console.log('\n--- Example 10: Managing Pending Approvals ---');

  // Create a task that will timeout
  const timeoutTask = await mesh.emit({
    type: 'task_pending',
    payload: {
      description: 'Task that will timeout',
      requiresApproval: true,
    },
  });

  const timeoutApproval = await apiAgent.requestApproval(timeoutTask, {
    reason: 'Testing timeout behavior',
    sensitivity: 'medium',
    policy: {
      timeoutMs: 5000, // 5 seconds
      timeoutAction: 'deny',
    },
  });

  console.log('Waiting for timeout...');
  const timeoutDecision = await apiAgent.waitForApproval(timeoutApproval.id, 10000);
  console.log(`Timeout approval: ${timeoutDecision.approved ? 'APPROVED' : 'DENIED/TIMEOUT'}`);
  console.log(`Status: ${timeoutDecision.status}`);
  console.log(`Timed out: ${timeoutDecision.timedOut}`);

  // Get all pending approvals
  const allPending = await approvalManager.getPendingApprovals();
  console.log(`\nTotal pending approvals: ${allPending.length}`);

  // Filter by sensitivity
  const criticalPending = await approvalManager.getPendingApprovals({
    sensitivity: 'critical',
  });
  console.log(`Critical pending approvals: ${criticalPending.length}`);

  // ========================================
  // Cleanup
  // ========================================
  console.log('\n--- Cleanup ---');

  await dataAgent.destroy();
  await financialAgent.destroy();
  await apiAgent.destroy();
  await approvalManager.shutdown();

  console.log('All agents destroyed');
  console.log('\n=== Approval Workflow Examples Complete ===');
}

// Run examples
main().catch((error) => {
  console.error('Error running approval examples:', error);
  process.exit(1);
});
