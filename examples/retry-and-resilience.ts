// Example: Retry logic and circuit breaker patterns for production reliability
// Demonstrates exponential backoff, circuit breakers, and fallback chains

import {
  Mesh,
  RetryableAgent,
  PGliteStorage,
  LocalEmbeddings,
  OpenAIEmbeddings,
  withRetry,
  CircuitBreaker,
  CircuitBreakerRegistry,
  AGGRESSIVE_RETRY_POLICY,
  DEFAULT_AGENT_CONFIG,
  type AgentConfig,
} from '../src/index.js';

async function main() {
  console.log('=== Retry Logic and Circuit Breaker Demo ===\n');

  // Initialize mesh with local embeddings (has fallback to hash)
  const storage = new PGliteStorage();
  const embeddings = new LocalEmbeddings();
  const mesh = new Mesh(storage, embeddings);

  await mesh.initialize();
  console.log('Mesh initialized\n');

  // Example 1: RetryableAgent with automatic retry
  console.log('Example 1: RetryableAgent with automatic retry');
  console.log('----------------------------------------------');

  const agentConfig: AgentConfig = {
    ...DEFAULT_AGENT_CONFIG,
    taskClaimRetryPolicy: {
      maxRetries: 5,
      initialBackoffMs: 10,
      maxBackoffMs: 500,
      backoffMultiplier: 1.5,
      jitterFactor: 0.2,
      retryableErrors: (error: Error) => {
        return error.message.includes('already claimed') ||
               error.message.includes('deadlock');
      },
      onRetry: (error, attempt, delayMs) => {
        console.log(`  Retry attempt ${attempt}: waiting ${Math.round(delayMs)}ms after "${error.message}"`);
      },
    },
  };

  const agent1 = new RetryableAgent(
    mesh,
    ['data-processing', 'analytics'],
    undefined,
    agentConfig
  );

  await agent1.register();
  console.log(`Agent ${agent1.id} registered with automatic retry\n`);

  // Example 2: Concurrent task claiming with retry
  console.log('Example 2: Concurrent task claiming with retry');
  console.log('----------------------------------------------');

  // Create a task
  await mesh.emit({
    type: 'task_pending',
    payload: {
      description: 'Process analytics data',
      priority: 'high',
    },
  });

  console.log('Task created, spawning 3 agents to compete for it...\n');

  // Create 3 agents that will compete for the same task
  const competingAgents = await Promise.all([
    new RetryableAgent(mesh, ['analytics'], undefined, agentConfig).register().then(a => a),
    new RetryableAgent(mesh, ['analytics'], undefined, agentConfig).register().then(a => a),
    new RetryableAgent(mesh, ['analytics'], undefined, agentConfig).register().then(a => a),
  ].map(async (agentPromise) => {
    const agent = await agentPromise;
    return agent;
  }));

  // Get the task ID
  const tasks = await mesh.query('SELECT id FROM events WHERE type = $1 LIMIT 1', ['task_pending']);
  const taskId = tasks.rows[0].id;

  // All agents try to claim simultaneously
  const claimResults = await Promise.allSettled(
    competingAgents.map(agent => agent.claim(taskId))
  );

  const successful = claimResults.filter(r => r.status === 'fulfilled').length;
  const failed = claimResults.filter(r => r.status === 'rejected').length;

  console.log(`Results: ${successful} succeeded, ${failed} failed (as expected)`);
  console.log('Retry logic handled claim conflicts automatically\n');

  // Example 3: Circuit breaker for external API calls
  console.log('Example 3: Circuit breaker for external API calls');
  console.log('----------------------------------------------');

  const registry = new CircuitBreakerRegistry();
  const externalApiBreaker = registry.getOrCreate('external-api', {
    failureThreshold: 3,
    successThreshold: 2,
    timeoutMs: 5000,
    onStateChange: (oldState, newState) => {
      console.log(`  Circuit breaker: ${oldState} -> ${newState}`);
    },
    onMetrics: (metrics) => {
      console.log(`  Metrics: ${metrics.failureCount} failures, ${metrics.successCount} successes`);
    },
  });

  // Simulate failing API calls
  console.log('Simulating 3 consecutive API failures...\n');

  const failingApiCall = async () => {
    throw new Error('External API timeout');
  };

  for (let i = 0; i < 3; i++) {
    try {
      await externalApiBreaker.execute(failingApiCall);
    } catch (error) {
      console.log(`  Call ${i + 1} failed: ${error instanceof Error ? error.message : error}`);
    }
  }

  console.log('\nCircuit breaker should now be OPEN\n');

  // Try another call - should be rejected immediately
  try {
    await externalApiBreaker.execute(failingApiCall);
  } catch (error) {
    console.log(`Call rejected by circuit breaker: ${error instanceof Error ? error.message : error}\n`);
  }

  // Example 4: withRetry utility for custom operations
  console.log('Example 4: withRetry utility for custom operations');
  console.log('----------------------------------------------');

  let attemptCount = 0;
  const unreliableOperation = async () => {
    attemptCount++;
    if (attemptCount < 3) {
      throw new Error('Transient failure');
    }
    return 'Success!';
  };

  const result = await withRetry(unreliableOperation, {
    ...AGGRESSIVE_RETRY_POLICY,
    onRetry: (error, attempt, delayMs) => {
      console.log(`  Attempt ${attempt} failed, retrying in ${Math.round(delayMs)}ms...`);
    },
  });

  console.log(`  Final result: ${result}\n`);

  // Example 5: Embedding provider with circuit breaker and fallback
  console.log('Example 5: Embedding provider with circuit breaker and fallback');
  console.log('----------------------------------------------');

  // LocalEmbeddings already has circuit breaker and fallback to hash
  const testText = 'This text will be embedded with automatic fallback';
  const embedding = await embeddings.embed(testText);

  console.log(`  Embedded text (${embedding.length} dimensions)`);
  console.log(`  Uses transformers.js with circuit breaker -> falls back to hash on failure\n`);

  // Example 6: OpenAI embeddings with retry (if API key provided)
  if (process.env.OPENAI_API_KEY) {
    console.log('Example 6: OpenAI embeddings with retry and circuit breaker');
    console.log('----------------------------------------------');

    const openaiEmbeddings = new OpenAIEmbeddings(process.env.OPENAI_API_KEY);
    await openaiEmbeddings.init();

    const openaiEmbedding = await openaiEmbeddings.embed('Test with OpenAI');
    console.log(`  OpenAI embedding generated (${openaiEmbedding.length} dimensions)`);
    console.log(`  Automatically retries on rate limits and transient failures\n`);
  } else {
    console.log('Example 6: Skipped (set OPENAI_API_KEY to test)\n');
  }

  // Example 7: Task execution with retry
  console.log('Example 7: Complete task execution flow with retry');
  console.log('----------------------------------------------');

  // Create another task
  const taskEvent = await mesh.emit({
    type: 'task_pending',
    payload: {
      description: 'Generate report',
    },
  });

  const newTaskId = taskEvent.id;
  console.log(`Created task: ${newTaskId}`);

  // Agent claims with retry
  const agent2 = new RetryableAgent(mesh, ['reporting']);
  await agent2.register();

  const claimedTask = await agent2.claim(newTaskId);
  console.log(`Agent claimed task: ${claimedTask.id}`);

  // Simulate task processing
  await new Promise(resolve => setTimeout(resolve, 100));

  // Complete with retry (handles transient database failures)
  await agent2.complete(newTaskId, { status: 'success', data: 'Report generated' });
  console.log(`Task completed successfully with automatic retry protection\n`);

  // Example 8: Circuit breaker metrics and monitoring
  console.log('Example 8: Circuit breaker metrics and monitoring');
  console.log('----------------------------------------------');

  const metrics = registry.getAllMetrics();
  console.log('All circuit breaker metrics:');
  for (const [name, metric] of metrics) {
    console.log(`  ${name}:`);
    console.log(`    State: ${metric.state}`);
    console.log(`    Failures: ${metric.failureCount}`);
    console.log(`    Successes: ${metric.successCount}`);
    console.log(`    Total requests: ${metric.totalRequests}`);
  }

  console.log('\n=== Demo Complete ===');
  console.log('\nKey Takeaways:');
  console.log('1. RetryableAgent automatically retries on transient failures');
  console.log('2. Circuit breakers prevent cascading failures');
  console.log('3. withRetry provides flexible retry logic for any async operation');
  console.log('4. Embedding providers have built-in fallback chains');
  console.log('5. Task claiming handles concurrent access with automatic retry');
  console.log('6. All operations are production-ready with proper error handling');
}

main().catch(console.error);
