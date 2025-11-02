/**
 * Lifecycle Management Example
 *
 * Demonstrates Erlang-style supervision trees with:
 * - Hierarchical supervision (Core, Task, Skill agents)
 * - Automatic restart on failure with exponential backoff
 * - Circuit breaker protection
 * - Agent health monitoring
 * - Crash recovery
 */

import { Mesh, PGliteStorage, LocalEmbeddings, AgentLifecycleManager, Agent } from '../dist/index.js';

async function main() {
  console.log('=== Lifecycle Management Example ===\n');

  // Initialize mesh
  const storage = new PGliteStorage(':memory:');
  const embeddings = new LocalEmbeddings();
  const mesh = new Mesh(storage, embeddings);
  await mesh.initialize();

  // Create lifecycle manager
  const lifecycleManager = new AgentLifecycleManager(mesh, {
    autoRegister: true,
    enableHeartbeat: true,
    heartbeatInterval: 5000,
    notifyOnCriticalFailure: true,
    notificationHandler: (message, level) => {
      console.log(`[${level.toUpperCase()}] ${message}`);
    },
  });

  await lifecycleManager.initialize();

  console.log('✓ Lifecycle manager initialized\n');

  // ============================================================================
  // 1. SPAWN CORE AGENTS (permanent restart strategy)
  // ============================================================================
  console.log('--- Spawning Core Agents ---');

  const modelRouterRef = await lifecycleManager.spawnCoreAgent({
    name: 'model-router',
    type: 'ModelRouter',
    factory: () => {
      console.log('  [Factory] Creating ModelRouter instance');
      return {
        route: async (task: any) => {
          console.log(`  [ModelRouter] Routing task: ${task.id}`);
          return 'claude-3-opus';
        },
      };
    },
    healthCheck: (instance) => {
      // Simple health check - verify instance has route method
      return typeof instance.route === 'function';
    },
  });

  console.log(`✓ Core agent spawned: ${modelRouterRef.name} (${modelRouterRef.id})`);

  const skillLoaderRef = await lifecycleManager.spawnCoreAgent({
    name: 'skill-loader',
    type: 'SkillLoader',
    factory: () => {
      console.log('  [Factory] Creating SkillLoader instance');
      return {
        loadSkill: async (path: string) => {
          console.log(`  [SkillLoader] Loading skill: ${path}`);
          return { execute: async () => 'result' };
        },
      };
    },
  });

  console.log(`✓ Core agent spawned: ${skillLoaderRef.name} (${skillLoaderRef.id})\n`);

  // ============================================================================
  // 2. SPAWN TASK AGENTS (transient restart strategy)
  // ============================================================================
  console.log('--- Spawning Task Agents ---');

  const { ref: taskAgentRef1, agent: taskAgent1 } = await lifecycleManager.spawnTaskAgent({
    name: 'data-processor-1',
    capabilities: ['data-processing', 'etl', 'transformation'],
    onTask: async (agent, task) => {
      console.log(`  [${agent.id}] Processing task: ${task.id}`);

      try {
        // Claim task
        const claimedTask = await agent.claim(task.id);
        console.log(`  [${agent.id}] Claimed task: ${claimedTask.id}`);

        // Simulate processing
        await new Promise((resolve) => setTimeout(resolve, 100));

        // Complete task
        await agent.complete(task.id, { status: 'success' });
        console.log(`  [${agent.id}] Completed task: ${task.id}`);
      } catch (error: any) {
        console.error(`  [${agent.id}] Failed to process task:`, error.message);
        await agent.fail(task.id, error);
      }
    },
  });

  console.log(`✓ Task agent spawned: ${taskAgentRef1.name} (${taskAgentRef1.id})`);

  const { ref: taskAgentRef2, agent: taskAgent2 } = await lifecycleManager.spawnTaskAgent({
    name: 'data-processor-2',
    capabilities: ['data-processing', 'analytics', 'aggregation'],
  });

  console.log(`✓ Task agent spawned: ${taskAgentRef2.name} (${taskAgentRef2.id})\n`);

  // ============================================================================
  // 3. EMIT TASKS AND OBSERVE PROCESSING
  // ============================================================================
  console.log('--- Emitting Tasks ---');

  await mesh.emit({
    type: 'task_pending',
    payload: {
      description: 'Process user data',
      priority: 'high',
      data: { userId: 123, action: 'transform' },
    },
  });

  console.log('✓ Task emitted: Process user data\n');

  // Wait for task processing
  await new Promise((resolve) => setTimeout(resolve, 500));

  // ============================================================================
  // 4. MONITOR AGENT STATES
  // ============================================================================
  console.log('--- Monitoring Agent States ---');

  const state1 = lifecycleManager.monitorAgent(modelRouterRef.id);
  console.log(`Agent: ${state1?.name}`);
  console.log(`  Status: ${state1?.status}`);
  console.log(`  Restarts: ${state1?.restartCount}`);
  console.log(`  Last Heartbeat: ${state1?.lastHeartbeat.toISOString()}`);

  const state2 = lifecycleManager.monitorAgent(taskAgentRef1.id);
  console.log(`\nAgent: ${state2?.name}`);
  console.log(`  Status: ${state2?.status}`);
  console.log(`  Restarts: ${state2?.restartCount}`);
  console.log(`  Last Heartbeat: ${state2?.lastHeartbeat.toISOString()}\n`);

  // ============================================================================
  // 5. GET SUPERVISION STATISTICS
  // ============================================================================
  console.log('--- Supervision Statistics ---');

  const stats = lifecycleManager.getStats();
  console.log('Total Statistics:');
  console.log(`  Total Agents: ${stats.total.totalAgents}`);
  console.log(`  Running: ${stats.total.runningAgents}`);
  console.log(`  Crashed: ${stats.total.crashedAgents}`);
  console.log(`  Failed: ${stats.total.failedAgents}`);
  console.log(`  Total Restarts: ${stats.total.totalRestarts}`);

  console.log('\nCore Agents:');
  console.log(`  Total: ${stats.core.totalAgents}`);
  console.log(`  Running: ${stats.core.runningAgents}`);

  console.log('\nTask Agents:');
  console.log(`  Total: ${stats.task.totalAgents}`);
  console.log(`  Running: ${stats.task.runningAgents}\n`);

  // ============================================================================
  // 6. DEMONSTRATE RESTART BEHAVIOR
  // ============================================================================
  console.log('--- Testing Restart Behavior ---');

  console.log('Manually restarting core agent...');
  await lifecycleManager.restartAgent(modelRouterRef.id);

  // Wait for restart to complete
  await new Promise((resolve) => setTimeout(resolve, 200));

  const restartedState = lifecycleManager.monitorAgent(modelRouterRef.id);
  console.log(`✓ Agent restarted: ${restartedState?.name}`);
  console.log(`  Restart Count: ${restartedState?.restartCount}`);
  console.log(`  Status: ${restartedState?.status}\n`);

  // ============================================================================
  // 7. DEMONSTRATE CRASH RECOVERY
  // ============================================================================
  console.log('--- Testing Crash Recovery ---');

  // Spawn an agent that will crash
  const { ref: crashingAgentRef } = await lifecycleManager.spawnTaskAgent({
    name: 'crashing-agent',
    capabilities: ['unstable-operation'],
  });

  console.log(`✓ Spawned agent that will crash: ${crashingAgentRef.name}`);

  // Simulate crash by terminating
  console.log('Simulating agent crash (termination)...');
  await lifecycleManager.terminateAgent(crashingAgentRef.id, false);

  console.log('✓ Agent terminated (simulating crash)\n');

  // ============================================================================
  // 8. CLEANUP
  // ============================================================================
  console.log('--- Cleanup ---');

  // Get final stats before shutdown
  const finalStats = lifecycleManager.getStats();
  console.log('Final Statistics:');
  console.log(`  Total Agents: ${finalStats.total.totalAgents}`);
  console.log(`  Total Restarts: ${finalStats.total.totalRestarts}\n`);

  // Shutdown lifecycle manager (gracefully terminates all agents)
  console.log('Shutting down lifecycle manager...');
  await lifecycleManager.shutdown();
  console.log('✓ Lifecycle manager shut down');

  // Shutdown mesh
  await mesh.close();
  await storage.close();

  console.log('\n=== Example Complete ===');
}

main().catch((error) => {
  console.error('Example failed:', error);
  process.exit(1);
});
