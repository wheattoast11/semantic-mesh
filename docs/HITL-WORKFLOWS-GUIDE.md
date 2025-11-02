# Human-in-the-Loop (HITL) Workflows Guide

## Overview

The HITL approval system provides production-safe controls for agent operations requiring human oversight. This is a critical safety feature for enterprise AI deployments, enabling teams to govern sensitive operations while maintaining agent autonomy for routine tasks.

## Architecture

### Core Components

1. **ApprovalManager** - Manages approval lifecycle (request → response → timeout/escalation)
2. **Agent Integration** - Built-in methods for requesting approval within agent execution
3. **Database Layer** - PostgreSQL-backed approval tracking with full audit trail
4. **Notification System** - Multi-channel notifications (webhook, event, callback)
5. **Policy Engine** - Configurable approval policies with timeout and escalation rules

### Key Features

- **Atomic Operations** - Approval requests are transactional and race-condition safe
- **Multi-Approver Support** - Require N of M approvers for critical operations
- **Timeout Handling** - Configurable actions on timeout (deny, allow, escalate)
- **Escalation Workflows** - Auto-escalate based on time, denials, or conditions
- **Rate Limiting** - Prevent approval spam with per-agent limits
- **Audit Logging** - Complete audit trail for compliance
- **Webhook Integration** - Push notifications to external systems

## Quick Start

### 1. Basic Approval Flow

```typescript
import { Mesh, Agent, ApprovalManager } from '@terminals-tech/semantic-mesh';

// Initialize mesh and agent
const mesh = new Mesh();
await mesh.initialize();

const agent = new Agent(mesh, ['data-processor']);
await agent.register();

// Create task requiring approval
const task = await mesh.emit({
  type: 'task_pending',
  payload: {
    description: 'Delete customer data',
    requiresApproval: true,
    sensitivity: 'high',
  },
});

// Agent requests approval
const approval = await agent.requestApproval(task, {
  reason: 'Deleting 1000 customer records',
  sensitivity: 'high',
  policy: {
    timeoutMs: 120000, // 2 minutes
    timeoutAction: 'deny',
  },
});

// Wait for approval decision
const decision = await agent.waitForApproval(approval.id);

if (decision.approved) {
  console.log(`Approved by ${decision.approverId}, proceeding...`);
  // Execute operation
} else {
  console.log('Approval denied or timed out');
  await agent.fail(task.id, 'Approval required but not granted');
}
```

### 2. Using Built-in Helper Methods

```typescript
// Agent has convenience methods for approval
const task = await agent.claim(taskId);

if (agent.requiresApproval(task)) {
  const decision = await agent.requireApproval(task, {
    reason: 'High-value financial transaction',
    sensitivity: agent.getApprovalSensitivity(task), // Reads from task metadata
  });

  if (!decision.approved) {
    await agent.fail(task.id, 'Approval denied');
    return;
  }
}

// Execute task...
```

### 3. Execute with Automatic Approval Check

```typescript
// executeWithApproval handles approval logic automatically
const result = await agent.executeWithApproval(
  task,
  async (task) => {
    // Your task execution logic
    return { success: true, data: processedData };
  },
  {
    // Optional approval options (if not in task metadata)
    reason: 'Processing sensitive data',
    sensitivity: 'high',
  }
);
```

## Approval Policies

### Pre-configured Policies

The system provides common policy templates:

```typescript
import { ApprovalPolicies } from '@terminals-tech/semantic-mesh';

// Low-risk: auto-approve after 30 seconds
const lowRisk = ApprovalPolicies.lowRisk();

// Standard: single approver, deny on timeout
const standard = ApprovalPolicies.standard();

// High-risk: escalate on timeout or deny
const highRisk = ApprovalPolicies.highRisk(['admin@company.com']);

// Critical: require 2 approvers
const critical = ApprovalPolicies.critical(['ceo@company.com', 'cto@company.com']);

// Financial: 2 approvers, long timeout
const financial = ApprovalPolicies.financial();

// Data deletion: escalate on deny
const dataDeletion = ApprovalPolicies.dataDeletion(['compliance@company.com']);

// External API: standard with optional escalation
const externalApi = ApprovalPolicies.externalApi(['team-lead@company.com']);
```

### Custom Policies

```typescript
import type { ApprovalPolicy } from '@terminals-tech/semantic-mesh';

const customPolicy: ApprovalPolicy = {
  requiredApprovers: 2, // Need 2 approvers
  allowedApprovers: ['alice@company.com', 'bob@company.com'], // Only these can approve
  timeoutMs: 300000, // 5 minutes
  timeoutAction: 'escalate', // Escalate on timeout
  escalate: true,
  escalateAfterMs: 180000, // Auto-escalate after 3 minutes
  escalateTo: ['manager@company.com'],
  escalateOnDeny: true, // Escalate if denied
};
```

## Approval Workflows

### Simple Approval

```typescript
import { ApprovalWorkflows } from '@terminals-tech/semantic-mesh';

const decision = await ApprovalWorkflows.simple(
  approvalManager,
  taskId,
  agentId,
  'Need approval to proceed',
  { timeoutMs: 60000 }
);
```

### Multi-Approver

```typescript
// Require 2 of 3 specific approvers
const decision = await ApprovalWorkflows.multiApprover(
  approvalManager,
  taskId,
  agentId,
  'Critical operation requires multiple approvals',
  2, // Required approvers
  ['alice@company.com', 'bob@company.com', 'charlie@company.com'] // Allowed
);
```

### Escalation

```typescript
// Escalate to managers if denied or timeout
const decision = await ApprovalWorkflows.withEscalation(
  approvalManager,
  taskId,
  agentId,
  'Sensitive data access',
  ['manager@company.com', 'director@company.com']
);
```

### Conditional Approval

```typescript
// Only require approval if certain conditions met
const amount = task.payload.amount;
const needsApproval = amount > 10000;

const decision = await ApprovalWorkflows.conditional(
  approvalManager,
  taskId,
  agentId,
  `Transaction of $${amount}`,
  needsApproval,
  { timeoutMs: 120000 }
);

if (decision && !decision.approved) {
  throw new Error('Approval required but denied');
}
```

### Async Approval (Webhook)

```typescript
// Request approval but don't block - notify via webhook
const approvalRequest = await ApprovalWorkflows.async(
  approvalManager,
  taskId,
  agentId,
  'Batch processing task',
  'https://company.com/webhooks/approvals',
  { timeoutMs: 600000 } // 10 minutes
);

// Task can continue or be queued
// Approver receives webhook notification
// Separate process handles approval responses
```

### Time-Based Approval

```typescript
// Auto-approve during business hours, require approval otherwise
const decision = await ApprovalWorkflows.timeBased(
  approvalManager,
  taskId,
  agentId,
  'Automated report generation',
  true // businessHoursOnly
);

if (decision && !decision.approved) {
  console.log('Outside business hours - approval required but denied');
}
```

### Batch Approvals

```typescript
// Request multiple approvals at once
const requests = [
  { taskId: task1.id, agentId, reason: 'Task 1' },
  { taskId: task2.id, agentId, reason: 'Task 2' },
  { taskId: task3.id, agentId, reason: 'Task 3' },
];

const approvals = await ApprovalWorkflows.batch(approvalManager, requests);

// Wait for all decisions
const decisions = await Promise.all(
  approvals.map((req) => approvalManager.waitForApproval(req.id))
);
```

## Approval Guards

Automatic sensitivity detection based on task content:

```typescript
import { ApprovalGuards } from '@terminals-tech/semantic-mesh';

const taskContext = {
  description: 'Delete user payment records',
  external: false,
};

// Automatic detection
const isFinancial = ApprovalGuards.isFinancialOperation(taskContext); // true
const isDataDeletion = ApprovalGuards.isDataDeletion(taskContext); // true
const sensitivity = ApprovalGuards.determineSensitivity(taskContext); // 'critical'

// Get recommended policy
const policy = ApprovalGuards.getRecommendedPolicy(
  sensitivity,
  ['compliance@company.com']
);
```

## Approver Side

### Get Pending Approvals

```typescript
// Get all pending approvals
const pending = await approvalManager.getPendingApprovals();

// Filter by approver
const myApprovals = await approvalManager.getPendingApprovals({
  approverId: 'alice@company.com',
});

// Filter by sensitivity
const critical = await approvalManager.getPendingApprovals({
  sensitivity: 'critical',
});

// Limit results
const recent = await approvalManager.getPendingApprovals({
  limit: 10,
});
```

### Approve Request

```typescript
const decision = await approvalManager.approve(
  approvalId,
  'alice@company.com',
  'Looks good, approved', // Optional comment
  { reviewedBy: 'security-team' } // Optional metadata
);

console.log(`Approval ${decision.approved ? 'granted' : 'pending'}`);
```

### Deny Request

```typescript
const decision = await approvalManager.deny(
  approvalId,
  'bob@company.com',
  'Insufficient justification',
  { reviewedBy: 'compliance-team' }
);

// If escalateOnDeny is true, this will trigger escalation
```

### Get Approval Details

```typescript
const approval = await approvalManager.getApprovalRequest(approvalId);

console.log(`
  Task: ${approval.taskId}
  Agent: ${approval.agentId}
  Reason: ${approval.reason}
  Sensitivity: ${approval.sensitivity}
  Status: ${approval.status}
  Requested: ${approval.requestedAt}
  Timeout: ${approval.policy.timeoutMs}ms
  Required Approvers: ${approval.policy.requiredApprovers}
`);
```

## Webhooks

### Webhook Configuration

```typescript
const approval = await approvalManager.requestApproval(taskId, agentId, {
  reason: 'External API call',
  sensitivity: 'medium',
  notification: {
    type: 'webhook',
    webhook: {
      url: 'https://company.com/api/approvals',
      method: 'POST',
      headers: {
        'Authorization': 'Bearer token123',
        'X-Custom-Header': 'value',
      },
      retries: 3,
    },
  },
});
```

### Webhook Payload

The webhook receives:

```json
{
  "approval_id": "uuid",
  "task_id": "uuid",
  "agent_id": "uuid",
  "reason": "Description of operation",
  "sensitivity": "high",
  "task_context": {
    "task_type": "task_pending",
    "description": "Delete customer data",
    "priority": 10
  },
  "requested_at": "2025-10-30T12:00:00Z",
  "policy": {
    "timeoutMs": 120000,
    "timeoutAction": "deny",
    "requiredApprovers": 1
  }
}
```

### Responding to Webhooks

Your webhook endpoint should call back to approve/deny:

```typescript
// In your webhook handler
app.post('/api/approvals', async (req, res) => {
  const { approval_id, reason, task_context } = req.body;

  // Show to human approver
  // After human decision:

  if (approved) {
    await approvalManager.approve(approval_id, approverId, 'Approved via webhook');
  } else {
    await approvalManager.deny(approval_id, approverId, 'Denied via webhook');
  }

  res.status(200).send('OK');
});
```

## Rate Limiting

Prevent approval spam:

```typescript
import { ApprovalRateLimiter } from '@terminals-tech/semantic-mesh';

const rateLimiter = new ApprovalRateLimiter(
  10, // Max 10 requests per hour
  50  // Max 50 requests per day
);

// Before requesting approval
const { allowed, reason } = rateLimiter.canRequest(agentId);
if (!allowed) {
  console.error(`Rate limit exceeded: ${reason}`);
  throw new Error(reason);
}

// Record the request
rateLimiter.recordRequest(agentId);

// Request approval
const approval = await agent.requestApproval(task, options);
```

## Audit Logging

Track all approval events:

```typescript
import { ApprovalAuditLogger } from '@terminals-tech/semantic-mesh';

const auditLogger = new ApprovalAuditLogger();

// Log events
auditLogger.log('approval_requested', approvalId, { taskId, agentId });
auditLogger.log('approval_granted', approvalId, { approverId, comment });
auditLogger.log('approval_denied', approvalId, { approverId, reason });
auditLogger.log('approval_timeout', approvalId, { timeoutAction });
auditLogger.log('approval_escalated', approvalId, { escalateTo });

// Get audit trail for specific approval
const trail = auditLogger.getAuditLog(approvalId);

// Export all logs
const json = auditLogger.export();
fs.writeFileSync('approval-audit.json', json);
```

## Metrics and Monitoring

```typescript
// Get approval metrics
const metrics = await approvalManager.getMetrics();

console.log(`
  Total Requests: ${metrics.total_requests}
  Pending: ${metrics.pending_requests}
  Approved: ${metrics.approved_requests}
  Denied: ${metrics.denied_requests}
  Timed Out: ${metrics.timeout_requests}
  Escalated: ${metrics.escalated_requests}
  Avg Response Time: ${metrics.avg_response_time_ms}ms
  Approval Rate: ${(metrics.approval_rate * 100).toFixed(1)}%
`);
```

## Database Schema

The approval system uses the `approval_requests` table:

```sql
CREATE TABLE approval_requests (
  id UUID PRIMARY KEY,
  task_id UUID REFERENCES events(id),
  agent_id UUID REFERENCES agents(id),

  -- Context
  reason TEXT NOT NULL,
  sensitivity TEXT NOT NULL, -- 'low', 'medium', 'high', 'critical'
  task_context JSONB NOT NULL,

  -- Status
  status TEXT NOT NULL, -- 'pending', 'approved', 'denied', 'timeout', 'escalated'
  requested_at TIMESTAMPTZ NOT NULL,
  responded_at TIMESTAMPTZ,

  -- Approvers
  approver_id TEXT,
  approvers JSONB, -- Multi-approver support

  -- Policy
  policy JSONB NOT NULL,
  timeout_at TIMESTAMPTZ,
  escalate_at TIMESTAMPTZ,

  -- Metadata
  metadata JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

## Event Types

The approval system emits these events:

- `approval_requested` - New approval request created
- `approval_granted` - Approval granted by approver
- `approval_denied` - Approval denied by approver
- `approval_timeout` - Approval timed out
- `approval_escalated` - Approval escalated to higher authority

Subscribe to these events for real-time notifications:

```typescript
// Subscribe to approval events
const subscription = await mesh.subscribe({
  types: ['approval_requested', 'approval_granted', 'approval_denied'],
});

for await (const event of subscription) {
  console.log(`Approval event: ${event.type}`, event.payload);
}
```

## Security Best Practices

1. **Validate Approver Identity** - Always verify approver credentials before granting approval
2. **Use Allowed Approvers Lists** - Restrict who can approve sensitive operations
3. **Enable Rate Limiting** - Prevent abuse with per-agent limits
4. **Audit Everything** - Log all approval decisions for compliance
5. **Use Escalation** - Configure escalation for critical operations
6. **Set Appropriate Timeouts** - Balance responsiveness with safety
7. **Require Multi-Approval for Critical Ops** - Use N-of-M for high-stakes decisions
8. **Monitor Metrics** - Track approval rates and response times

## Common Patterns

### Pattern 1: Financial Transaction Approval

```typescript
const decision = await agent.executeWithApproval(
  task,
  async (task) => {
    const amount = task.payload.amount;
    // Process payment
    return { transactionId: 'txn_123', amount };
  },
  {
    reason: `Process payment of $${task.payload.amount}`,
    sensitivity: 'critical',
    policy: ApprovalPolicies.financial(),
  }
);
```

### Pattern 2: Data Deletion with Escalation

```typescript
const approval = await agent.requestApproval(task, {
  reason: `Delete ${recordCount} customer records`,
  sensitivity: 'high',
  policy: ApprovalPolicies.dataDeletion(['compliance@company.com']),
});

const decision = await agent.waitForApproval(approval.id);

if (!decision.approved) {
  await agent.fail(task.id, 'Data deletion denied or escalated');
  return;
}

// Proceed with deletion
```

### Pattern 3: Conditional Approval Based on Value

```typescript
const amount = task.payload.amount;
let decision: ApprovalDecision | null = null;

if (amount > 10000) {
  decision = await agent.requireApproval(task, {
    reason: `High-value transaction: $${amount}`,
    sensitivity: 'high',
    policy: ApprovalPolicies.highRisk(['finance-team@company.com']),
  });

  if (!decision.approved) {
    throw new Error('Approval required but denied');
  }
}

// Process transaction
```

### Pattern 4: External API with Notification

```typescript
const approval = await approvalManager.requestApproval(taskId, agentId, {
  reason: 'Call external payment API',
  sensitivity: 'high',
  taskContext: {
    api: 'stripe.com',
    endpoint: '/v1/charges',
    amount: 5000,
  },
  notification: {
    type: 'webhook',
    webhook: {
      url: 'https://company.com/slack-webhooks/approvals',
      method: 'POST',
    },
  },
});

// Don't block - continue with other work
// Approval response will come via webhook
```

## Troubleshooting

### Approval Request Stuck in Pending

Check timeout configuration:
```typescript
const approval = await approvalManager.getApprovalRequest(approvalId);
console.log(`Timeout at: ${approval.policy.timeoutMs}ms`);
console.log(`Timeout action: ${approval.policy.timeoutAction}`);
```

### Rate Limit Errors

Reset rate limits:
```typescript
rateLimiter.reset(agentId);
```

### Missing Notifications

Verify webhook configuration and check logs:
```typescript
console.log('Notification config:', approval.notification);
// Check webhook endpoint is accessible
```

### Approval Never Resolves

Check for orphaned requests:
```typescript
const pending = await approvalManager.getPendingApprovals();
const stale = pending.filter(
  (req) => Date.now() - req.requestedAt.getTime() > 3600000
);
console.log(`Stale approvals: ${stale.length}`);

// Cancel stale approvals
for (const req of stale) {
  await approvalManager.cancelApproval(req.id, 'Stale request cleanup');
}
```

## Integration Examples

See `/examples/approval-workflow.ts` for complete working examples of all approval patterns.

## API Reference

### ApprovalManager

- `requestApproval(taskId, agentId, options)` - Create approval request
- `waitForApproval(approvalId, timeoutMs?)` - Wait for decision
- `approve(approvalId, approverId, comment?, metadata?)` - Approve request
- `deny(approvalId, approverId, comment?, metadata?)` - Deny request
- `getPendingApprovals(options?)` - Get pending approvals
- `getApprovalRequest(approvalId)` - Get approval details
- `getMetrics()` - Get approval metrics
- `cancelApproval(approvalId, reason)` - Cancel pending approval
- `shutdown()` - Clean up resources

### Agent Methods

- `requestApproval(task, options)` - Request approval for task
- `waitForApproval(approvalId, timeoutMs?)` - Wait for decision
- `requireApproval(task, options)` - Request and wait (combined)
- `requiresApproval(task)` - Check if task requires approval
- `getApprovalSensitivity(task)` - Get sensitivity from task
- `executeWithApproval(task, executor, approvalOptions?)` - Execute with auto-approval

## Conclusion

The HITL approval system provides enterprise-grade controls for production AI agents. Use approval workflows to govern sensitive operations, maintain audit trails, and ensure human oversight where needed while maximizing agent autonomy for routine tasks.

For questions or feature requests, see the main repository documentation.
