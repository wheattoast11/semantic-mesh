// Cost tracking and budget management example
import {
  Mesh,
  Agent,
  MeshBuilder,
  TokenTracker,
  BudgetManager,
  MultiBudgetManager,
  RateLimiter,
  CostCalculator,
  TokenCounter,
  AnthropicAdapter,
  OpenAIAdapter,
} from '../src/index.js';

async function main() {
  console.log('=== Cost Tracking and Budget Management Example ===\n');

  // Initialize mesh
  const mesh = await new MeshBuilder()
    .withMemoryStorage()
    .withLocalEmbeddings()
    .build();

  await mesh.initialize();

  // 1. Setup token tracking
  console.log('1. Setting up token tracking...');
  const tokenTracker = new TokenTracker();

  // Subscribe to all token usage events
  tokenTracker.subscribe((usage) => {
    console.log(`Token usage: ${usage.tokens_input} in + ${usage.tokens_output} out = $${usage.estimated_cost.toFixed(6)} (${usage.model})`);
  });

  // 2. Setup budget management
  console.log('\n2. Setting up budget management...');
  const budgetManager = new MultiBudgetManager(
    {
      maxCost: 10.0, // $10 default budget
      maxTokens: 1000000, // 1M tokens
      warningThresholds: [0.5, 0.8, 0.9],
      resetPeriod: 'daily',
    },
    tokenTracker
  );

  // Subscribe to budget alerts
  budgetManager.onAlert((alert) => {
    console.log(`BUDGET ALERT [${alert.level}]: ${alert.message}`);
    console.log(`  Current cost: $${alert.current_cost.toFixed(4)}`);
    if (alert.budget_cost) {
      console.log(`  Budget: $${alert.budget_cost.toFixed(2)}`);
    }
  });

  // 3. Setup rate limiting
  console.log('\n3. Setting up rate limiting...');
  const rateLimiter = new RateLimiter({
    tokensPerMinute: 10000,
    requestsPerMinute: 10,
    tokensPerHour: 100000,
    requestsPerHour: 100,
  });

  // 4. Create agents with budgets
  console.log('\n4. Creating agents with individual budgets...');

  const agent1 = new Agent(mesh, ['data analysis', 'statistics']);
  await agent1.register();

  // Set budget for agent1: $5 max
  const agent1Budget = budgetManager.setBudget(agent1.id, 'agent', {
    maxCost: 5.0,
    maxTokens: 500000,
    warningThresholds: [0.8, 0.9, 0.95],
  });

  const agent2 = new Agent(mesh, ['writing', 'summarization']);
  await agent2.register();

  // Set budget for agent2: $2 max
  const agent2Budget = budgetManager.setBudget(agent2.id, 'agent', {
    maxCost: 2.0,
    maxTokens: 200000,
    warningThresholds: [0.8, 0.9, 0.95],
  });

  // 5. Setup LLM adapters with token tracking
  console.log('\n5. Setting up LLM adapters with token tracking...');

  // Note: In production, use real API keys
  const anthropicAdapter = new AnthropicAdapter(
    process.env.ANTHROPIC_API_KEY || 'test-key',
    'claude-sonnet-4-20250514'
  );

  // Set token usage callback
  anthropicAdapter.setTokenUsageCallback((usage) => {
    const record = tokenTracker.record(usage);
    console.log(`Tracked: ${usage.model} - ${usage.tokens_input}+${usage.tokens_output} tokens = $${record.estimated_cost.toFixed(6)}`);
  });

  // 6. Simulate LLM calls with cost tracking
  console.log('\n6. Simulating LLM operations...\n');

  // Simulate a task for agent1
  const task1 = await mesh.emit({
    type: 'task_pending',
    payload: {
      description: 'Analyze customer sentiment from reviews',
      priority: 1,
    },
  });

  console.log('Task created:', task1.id);

  // Check if agent can afford the request
  const estimatedInputText = 'System prompt + user prompt for sentiment analysis task';
  const estimatedOutputTokens = 1000;
  const estimatedCost = CostCalculator.estimateRequestCost(
    'claude-sonnet-4-20250514',
    estimatedInputText,
    estimatedOutputTokens
  );

  console.log(`Estimated cost: $${estimatedCost.toFixed(6)}`);
  console.log(`Estimated input tokens: ${TokenCounter.estimateTokens(estimatedInputText, 'claude-sonnet-4-20250514')}`);

  // Check budget before request
  if (agent1Budget.canAfford(estimatedOutputTokens, estimatedCost)) {
    console.log('Agent1 can afford this request');

    // Simulate LLM call
    tokenTracker.record({
      entity_type: 'agent',
      entity_id: agent1.id,
      model: 'claude-sonnet-4-20250514',
      tokens_input: TokenCounter.estimateTokens(estimatedInputText, 'claude-sonnet-4-20250514'),
      tokens_output: 850, // Actual response was slightly less
      metadata: {
        task_id: task1.id,
      },
    });
  } else {
    console.log('Agent1 cannot afford this request - budget exceeded');
  }

  // 7. Check rate limits
  console.log('\n7. Checking rate limits...');
  const rateLimitStatus = rateLimiter.check(1000);
  console.log('Rate limit status:', JSON.stringify(rateLimitStatus, null, 2));

  // Acquire rate limit permission
  try {
    await rateLimiter.acquire(1000, 5000); // 5 second timeout
    console.log('Rate limit acquired');
  } catch (error) {
    console.error('Rate limit exceeded:', error);
  }

  // 8. Generate more usage to trigger warnings
  console.log('\n8. Generating more usage to trigger budget warnings...\n');

  for (let i = 0; i < 5; i++) {
    tokenTracker.record({
      entity_type: 'agent',
      entity_id: agent1.id,
      model: 'claude-sonnet-4-20250514',
      tokens_input: 500,
      tokens_output: 1000,
    });

    await new Promise(resolve => setTimeout(resolve, 100));
  }

  // 9. Get metrics
  console.log('\n9. Getting metrics...\n');

  const allMetrics = tokenTracker.getMetrics();
  console.log('System-wide metrics:');
  console.log(`  Total tokens: ${allMetrics.total_tokens.toLocaleString()}`);
  console.log(`  Total cost: $${allMetrics.total_cost.toFixed(4)}`);
  console.log(`  Requests: ${allMetrics.request_count}`);

  const agent1Metrics = tokenTracker.getMetrics({ entity_id: agent1.id });
  console.log(`\nAgent1 metrics:`);
  console.log(`  Total tokens: ${agent1Metrics.total_tokens.toLocaleString()}`);
  console.log(`  Total cost: $${agent1Metrics.total_cost.toFixed(4)}`);
  console.log(`  Requests: ${agent1Metrics.request_count}`);

  // 10. Get budget status
  console.log('\n10. Budget status for all agents:\n');

  const allBudgets = budgetManager.getAllStatuses();
  for (const [entityId, status] of Object.entries(allBudgets)) {
    console.log(`Entity: ${entityId}`);
    console.log(`  Cost: $${status.current_cost.toFixed(4)} / $${status.budget_cost?.toFixed(2) || 'unlimited'} (${(status.cost_percentage * 100).toFixed(1)}%)`);
    console.log(`  Tokens: ${status.current_tokens.toLocaleString()} / ${status.budget_tokens?.toLocaleString() || 'unlimited'} (${(status.token_percentage * 100).toFixed(1)}%)`);
    console.log(`  Status: ${status.exceeded ? 'EXCEEDED' : 'OK'}`);
    if (status.warnings.length > 0) {
      console.log(`  Warnings: ${status.warnings.join(', ')}`);
    }
    console.log();
  }

  // 11. Test budget enforcement
  console.log('11. Testing budget enforcement...\n');

  try {
    // Try to acquire more budget
    await agent1Budget.acquire(50000, 1.5);
    console.log('Budget acquired successfully');
  } catch (error: any) {
    console.error('Budget enforcement triggered:', error.message);
    const status = agent1Budget.getStatus();
    console.log(`Current usage: $${status.current_cost.toFixed(4)} of $${status.budget_cost?.toFixed(2)}`);
  }

  // 12. Cost calculation examples
  console.log('\n12. Cost calculation examples:\n');

  const models = [
    { name: 'gpt-4-turbo', input: 1000, output: 2000 },
    { name: 'claude-sonnet-4-20250514', input: 1000, output: 2000 },
    { name: 'gpt-3.5-turbo', input: 1000, output: 2000 },
    { name: 'claude-3-haiku-20240307', input: 1000, output: 2000 },
  ];

  console.log('Cost comparison for 1K input + 2K output tokens:\n');
  for (const model of models) {
    const cost = CostCalculator.calculateCost(model.name, model.input, model.output);
    console.log(`${model.name}: $${cost.toFixed(6)}`);
  }

  // 13. Cleanup
  console.log('\n13. Cleaning up...');

  await agent1.destroy();
  await agent2.destroy();
  await mesh.close();

  console.log('\n=== Example Complete ===');
}

// Run example
main().catch(console.error);
