# Cost Tracking and Budget Management Guide

This guide covers the comprehensive cost tracking and budget management system for production LLM operations in semantic-mesh.

## Table of Contents

- [Overview](#overview)
- [Token Counting](#token-counting)
- [Cost Calculation](#cost-calculation)
- [Budget Management](#budget-management)
- [Rate Limiting](#rate-limiting)
- [Integration with Agents](#integration-with-agents)
- [Observability](#observability)
- [Production Best Practices](#production-best-practices)

## Overview

The cost tracking system provides:

- **Accurate token counting** for all LLM operations
- **Real-time cost estimation** based on model pricing
- **Budget enforcement** at agent, task, and system levels
- **Rate limiting** to prevent API quota exhaustion
- **Comprehensive metrics** for cost analysis and optimization

## Token Counting

### Basic Token Counting

```typescript
import { TokenCounter } from '@terminals-tech/semantic-mesh';

// Estimate tokens for text
const text = "Hello, world!";
const tokens = TokenCounter.estimateTokens(text, 'gpt-4-turbo');
console.log(`Tokens: ${tokens}`); // ~4 tokens

// Estimate tokens for structured data
const data = { user: "John", action: "login" };
const structuredTokens = TokenCounter.estimateStructuredTokens(data, 'claude-sonnet-4-20250514');

// Estimate tokens for chat messages
const messages = [
  { role: 'system', content: 'You are a helpful assistant.' },
  { role: 'user', content: 'What is the capital of France?' }
];
const messageTokens = TokenCounter.estimateMessageTokens(messages, 'gpt-4-turbo');
```

### Estimation Accuracy

Token counting uses character-based heuristics:
- GPT models: ~4 characters per token
- Claude models: ~3.8 characters per token
- Default: ~4 characters per token

For production accuracy, the system uses actual token counts from API responses when available.

## Cost Calculation

### Model Pricing

Current pricing (as of January 2025):

```typescript
import { MODEL_PRICING } from '@terminals-tech/semantic-mesh';

// GPT-4 Turbo
// Input: $0.01 per 1K tokens
// Output: $0.03 per 1K tokens

// Claude Sonnet 4
// Input: $0.003 per 1K tokens
// Output: $0.015 per 1K tokens

// Access pricing programmatically
const pricing = MODEL_PRICING['gpt-4-turbo'];
console.log(`Input: $${pricing.inputCostPer1K}/1K`);
console.log(`Output: $${pricing.outputCostPer1K}/1K`);
console.log(`Context window: ${pricing.contextWindow} tokens`);
```

### Cost Estimation

```typescript
import { CostCalculator } from '@terminals-tech/semantic-mesh';

// Calculate cost for known token counts
const cost = CostCalculator.calculateCost(
  'claude-sonnet-4-20250514',
  1000, // input tokens
  2000  // output tokens
);
console.log(`Cost: $${cost.toFixed(6)}`); // $0.033000

// Estimate cost before making a request
const estimatedCost = CostCalculator.estimateRequestCost(
  'gpt-4-turbo',
  'Your input text here',
  1000 // estimated output tokens
);

// Check if request fits in context window
const fits = CostCalculator.fitsInContext(
  'gpt-4-turbo',
  50000, // input tokens
  4096   // max output tokens
);
```

## Budget Management

### Setting Up Budgets

```typescript
import { TokenTracker, BudgetManager, MultiBudgetManager } from '@terminals-tech/semantic-mesh';

// Create token tracker
const tokenTracker = new TokenTracker();

// Subscribe to token usage events
tokenTracker.subscribe((usage) => {
  console.log(`Used ${usage.tokens_input + usage.tokens_output} tokens for $${usage.estimated_cost}`);
});

// Create multi-entity budget manager
const budgetManager = new MultiBudgetManager(
  {
    maxCost: 100.0,           // $100 default budget
    maxTokens: 10000000,      // 10M tokens
    warningThresholds: [0.8, 0.9, 0.95], // Warn at 80%, 90%, 95%
    resetPeriod: 'daily',     // Reset budgets daily
  },
  tokenTracker
);

// Subscribe to budget alerts
budgetManager.onAlert((alert) => {
  if (alert.level === 'exceeded') {
    console.error(`BUDGET EXCEEDED: ${alert.message}`);
    // Send notification, pause operations, etc.
  } else if (alert.level === 'critical') {
    console.warn(`CRITICAL: ${alert.message}`);
  }
});
```

### Per-Agent Budgets

```typescript
// Set individual budget for an agent
const agentBudget = budgetManager.setBudget(
  agent.id,
  'agent',
  {
    maxCost: 10.0,           // $10 for this agent
    maxTokens: 1000000,      // 1M tokens
    warningThresholds: [0.8, 0.9, 0.95],
    resetPeriod: 'weekly',
    rateLimits: {
      tokensPerMinute: 5000,
      requestsPerMinute: 10,
    }
  }
);

// Check if agent can afford a request
const canAfford = agentBudget.canAfford(
  1000,  // estimated tokens
  0.05   // estimated cost
);

if (!canAfford) {
  console.log('Agent budget insufficient');
  return;
}

// Acquire budget (throws error if exceeded)
try {
  await agentBudget.acquire(1000, 0.05);
  // Proceed with LLM call
} catch (error) {
  console.error('Budget exceeded:', error);
}
```

### Budget Status

```typescript
// Get status for one agent
const status = agentBudget.getStatus();
console.log({
  currentCost: status.current_cost,
  budgetCost: status.budget_cost,
  percentage: status.cost_percentage * 100,
  exceeded: status.exceeded,
  warnings: status.warnings,
  resetAt: status.reset_at
});

// Get all budget statuses
const allStatuses = budgetManager.getAllStatuses();

// Get entities exceeding budget
const exceeded = budgetManager.getExceeded();

// Get entities with warnings
const warnings = budgetManager.getWarnings();
```

## Rate Limiting

### Basic Rate Limiting

```typescript
import { RateLimiter } from '@terminals-tech/semantic-mesh';

const rateLimiter = new RateLimiter({
  tokensPerMinute: 10000,
  requestsPerMinute: 60,
  tokensPerHour: 100000,
  requestsPerHour: 600,
  tokensPerDay: 1000000,
  requestsPerDay: 10000,
});

// Check if request is allowed
const status = rateLimiter.check(1000); // 1000 tokens
if (status.allowed) {
  // Make request
} else {
  console.log(`Rate limited: ${status.reason}`);
}

// Acquire permission (queues if rate limited)
await rateLimiter.acquire(1000, 60000); // 60 second timeout

// Get current status
const currentStatus = rateLimiter.getStatus();
console.log({
  tokensThisMinute: currentStatus.current.tokens_per_minute,
  requestsThisMinute: currentStatus.current.requests_per_minute,
  resetAt: currentStatus.resetAt.minute
});
```

### Multi-Entity Rate Limiting

```typescript
import { MultiEntityRateLimiter } from '@terminals-tech/semantic-mesh';

const multiLimiter = new MultiEntityRateLimiter({
  tokensPerMinute: 5000,
  requestsPerMinute: 10,
});

// Set custom limits for specific entity
multiLimiter.setEntityConfig(agent.id, {
  tokensPerMinute: 10000,
  requestsPerMinute: 20,
});

// Acquire for entity
await multiLimiter.acquire(agent.id, 1000);

// Get all entity statuses
const allLimits = multiLimiter.getAllStatuses();
```

## Integration with Agents

### Automatic Token Tracking

LLM adapters automatically track token usage:

```typescript
import { AnthropicAdapter, TokenTracker } from '@terminals-tech/semantic-mesh';

const tokenTracker = new TokenTracker();
const adapter = new AnthropicAdapter(
  process.env.ANTHROPIC_API_KEY!,
  'claude-sonnet-4-20250514'
);

// Set up automatic tracking
adapter.setTokenUsageCallback((usage) => {
  tokenTracker.record(usage);
});

// Now all LLM calls are tracked
const response = await adapter.complete(context);
// Token usage automatically recorded
```

### Budget-Aware Agent Pattern

```typescript
import { Agent, BudgetManager, BudgetExceededError } from '@terminals-tech/semantic-mesh';

class BudgetAwareAgent extends Agent {
  constructor(
    mesh: Mesh,
    capabilities: string[],
    private budgetManager: BudgetManager
  ) {
    super(mesh, capabilities);
  }

  async processTask(task: Task, llmAdapter: LLMAdapter) {
    // Estimate cost before processing
    const estimatedTokens = 2000;
    const estimatedCost = 0.05;

    // Check budget
    try {
      await this.budgetManager.acquire(estimatedTokens, estimatedCost);
    } catch (error) {
      if (error instanceof BudgetExceededError) {
        console.error('Budget exceeded, skipping task');
        await this.fail(task.id, error);
        return;
      }
      throw error;
    }

    // Proceed with task processing
    try {
      const context = await this.buildContext(task);
      const result = await llmAdapter.complete(context);
      await this.complete(task.id, result);
    } catch (error) {
      await this.fail(task.id, error);
    }
  }
}
```

## Observability

### Database Metrics

All token usage is stored in the `usage_metrics` table:

```sql
CREATE TABLE usage_metrics (
  id UUID PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  model TEXT NOT NULL,
  tokens_input INTEGER NOT NULL,
  tokens_output INTEGER NOT NULL,
  estimated_cost NUMERIC(10, 6) NOT NULL,
  compute_time_ms INTEGER,
  metadata JSONB
);
```

### Using MeshObserver

```typescript
import { MeshObserver } from '@terminals-tech/semantic-mesh';

const observer = new MeshObserver(mesh);

// Get system-wide cost metrics
const metrics = await observer.getCostMetrics();
console.log({
  totalCost: metrics.total_cost,
  totalTokens: metrics.total_tokens,
  requests: metrics.request_count,
  byModel: metrics.by_model,
  byEntity: metrics.by_entity
});

// Get metrics for specific entity
const agentMetrics = await observer.getCostMetrics({
  entity_type: 'agent',
  entity_id: agent.id,
  since: new Date(Date.now() - 86400000) // Last 24 hours
});

// Get usage by entity
const agentUsage = await observer.getUsageByEntity('agent');
for (const usage of agentUsage) {
  console.log(`Agent ${usage.entity_id}: $${usage.total_cost.toFixed(4)}`);
}

// Get time series data
const timeSeries = await observer.getUsageTimeSeries('hour', 24);
for (const point of timeSeries) {
  console.log(`${point.time_bucket}: ${point.total_tokens} tokens, $${point.total_cost.toFixed(4)}`);
}
```

### Custom Dashboards

Query the database directly for custom analytics:

```typescript
const result = await mesh.query(`
  SELECT
    DATE(created_at) as date,
    entity_type,
    SUM(tokens_input + tokens_output) as total_tokens,
    SUM(estimated_cost) as total_cost
  FROM usage_metrics
  WHERE created_at >= NOW() - INTERVAL '30 days'
  GROUP BY date, entity_type
  ORDER BY date DESC
`);
```

## Production Best Practices

### 1. Set Appropriate Budgets

```typescript
// Development environment
const devBudget = {
  maxCost: 5.0,
  maxTokens: 500000,
  resetPeriod: 'daily' as const,
};

// Production environment
const prodBudget = {
  maxCost: 100.0,
  maxTokens: 10000000,
  resetPeriod: 'monthly' as const,
  rateLimits: {
    tokensPerMinute: 50000,
    requestsPerMinute: 100,
  }
};
```

### 2. Monitor Budget Alerts

```typescript
budgetManager.onAlert((alert) => {
  // Log to monitoring system
  logger.warn('Budget alert', {
    level: alert.level,
    entityId: alert.entity_id,
    currentCost: alert.current_cost,
    budgetCost: alert.budget_cost,
  });

  // Send notifications for critical alerts
  if (alert.level === 'exceeded' || alert.level === 'critical') {
    sendSlackAlert(`Budget ${alert.level}: ${alert.message}`);
  }

  // Auto-pause agents at 95%
  if (alert.level === 'critical') {
    pauseAgent(alert.entity_id);
  }
});
```

### 3. Track Metrics Over Time

```typescript
// Export metrics daily
setInterval(async () => {
  const metrics = await observer.getCostMetrics({
    since: new Date(Date.now() - 86400000)
  });

  await exportToDataWarehouse({
    date: new Date().toISOString().split('T')[0],
    ...metrics
  });
}, 86400000); // Every 24 hours
```

### 4. Optimize for Cost

```typescript
// Choose cost-effective models
const taskComplexity = analyzeTask(task);

let model: string;
if (taskComplexity === 'simple') {
  model = 'claude-3-haiku-20240307'; // $0.00025/1K in
} else if (taskComplexity === 'medium') {
  model = 'gpt-3.5-turbo'; // $0.0005/1K in
} else {
  model = 'claude-sonnet-4-20250514'; // $0.003/1K in
}

// Cache expensive operations
const cache = new SemanticCache(mesh);
const result = await cache.get(prompt, async () => {
  return await llmAdapter.complete(context);
});
```

### 5. Implement Circuit Breakers

```typescript
import { CircuitBreaker } from '@terminals-tech/semantic-mesh';

const llmCircuit = new CircuitBreaker({
  failureThreshold: 5,
  resetTimeout: 60000,
  onOpen: () => {
    console.error('LLM circuit opened - too many failures');
    sendAlert('LLM service circuit breaker triggered');
  }
});

// Wrap LLM calls
const result = await llmCircuit.execute(async () => {
  await budgetManager.acquire(estimatedTokens, estimatedCost);
  return await llmAdapter.complete(context);
});
```

### 6. Regular Audits

```typescript
// Weekly cost audit
async function auditCosts() {
  const metrics = await observer.getCostMetrics({
    since: new Date(Date.now() - 7 * 86400000)
  });

  console.log('Weekly Cost Report');
  console.log(`Total: $${metrics.total_cost.toFixed(2)}`);
  console.log(`Tokens: ${metrics.total_tokens.toLocaleString()}`);
  console.log(`Requests: ${metrics.request_count}`);

  // By model
  for (const [model, stats] of Object.entries(metrics.by_model)) {
    console.log(`${model}: $${stats.cost.toFixed(4)} (${stats.tokens} tokens, ${stats.requests} requests)`);
  }

  // By agent
  const agentUsage = await observer.getUsageByEntity('agent');
  const topAgents = agentUsage.slice(0, 10);
  console.log('\nTop 10 Agents by Cost:');
  for (const agent of topAgents) {
    console.log(`${agent.entity_id}: $${agent.total_cost.toFixed(4)}`);
  }
}
```

## Advanced Features

### Dynamic Budget Adjustment

```typescript
// Adjust budgets based on usage patterns
async function adjustBudgets() {
  const allBudgets = budgetManager.getAllStatuses();

  for (const [entityId, status] of Object.entries(allBudgets)) {
    // If consistently under 50%, reduce budget
    if (status.cost_percentage < 0.5) {
      const newBudget = (status.budget_cost || 0) * 0.8;
      budgetManager.setBudget(entityId, status.entity_type, {
        maxCost: newBudget,
      });
      console.log(`Reduced budget for ${entityId} to $${newBudget.toFixed(2)}`);
    }

    // If frequently hitting limits, increase with approval
    if (status.warnings.length > 0) {
      console.log(`Agent ${entityId} needs more budget - review required`);
    }
  }
}
```

### Cost Prediction

```typescript
// Predict monthly costs based on current usage
async function predictMonthlyCost() {
  const weekMetrics = await observer.getCostMetrics({
    since: new Date(Date.now() - 7 * 86400000)
  });

  const dailyAverage = weekMetrics.total_cost / 7;
  const monthlyPrediction = dailyAverage * 30;

  console.log(`Predicted monthly cost: $${monthlyPrediction.toFixed(2)}`);

  if (monthlyPrediction > 1000) {
    sendAlert(`Projected monthly cost exceeds $1000: $${monthlyPrediction.toFixed(2)}`);
  }
}
```

## API Reference

See the main documentation for complete API details:

- [TokenCounter](../src/observability/token-tracking.ts)
- [CostCalculator](../src/observability/token-tracking.ts)
- [BudgetManager](../src/observability/budget.ts)
- [RateLimiter](../src/observability/rate-limiter.ts)
- [MeshObserver](../src/core/observer.ts)
