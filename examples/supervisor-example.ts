/**
 * Agent Supervisor Example - Erlang-style fault tolerance
 *
 * Demonstrates:
 * - Spawning supervised agents with different restart strategies
 * - Automatic crash detection and recovery
 * - Circuit breaker preventing cascade failures
 * - Monitoring and statistics
 */

import { AgentSupervisor, DEFAULT_STRATEGIES } from '../src/runtime/index.js';

// Mock ModelRouter for demonstration
class ModelRouter {
  private failureCount = 0;
  private maxFailures: number;

  constructor(maxFailures = 3) {
    this.maxFailures = maxFailures;
    console.log('[ModelRouter] Initialized');
  }

  async initialize(): Promise<void> {
    console.log('[ModelRouter] Initializing...');
    await this.sleep(100);
    console.log('[ModelRouter] Ready');
  }

  async route(task: any): Promise<any> {
    // Simulate occasional failures
    if (this.failureCount < this.maxFailures && Math.random() < 0.3) {
      this.failureCount++;
      throw new Error('Routing failed - network timeout');
    }
    return { model: 'gpt-4', response: 'Success' };
  }

  healthCheck(): boolean {
    // Fail if too many errors
    return this.failureCount < this.maxFailures;
  }

  async destroy(): Promise<void> {
    console.log('[ModelRouter] Shutting down');
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

// Mock SkillLoader for demonstration
class SkillLoader {
  private skills: Map<string, any> = new Map();

  constructor() {
    console.log('[SkillLoader] Initialized');
  }

  async loadSkill(name: string): Promise<void> {
    console.log(`[SkillLoader] Loading skill: ${name}`);
    this.skills.set(name, { name, loaded: true });
  }

  healthCheck(): boolean {
    return true; // Always healthy
  }

  async destroy(): Promise<void> {
    console.log('[SkillLoader] Cleaning up');
    this.skills.clear();
  }
}

// Mock Task Agent (one-time execution)
class TaskAgent {
  constructor(private taskId: string) {
    console.log(`[TaskAgent] Created for task ${taskId}`);
  }

  async execute(): Promise<void> {
    console.log(`[TaskAgent] Executing task ${this.taskId}`);
    await this.sleep(500);
    console.log(`[TaskAgent] Task ${this.taskId} completed`);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

async function main() {
  console.log('=== Agent Supervisor Example ===\n');

  const supervisor = new AgentSupervisor();

  try {
    // 1. Spawn permanent agent (ModelRouter)
    console.log('1. Spawning ModelRouter with permanent restart strategy...');
    const routerRef = await supervisor.spawn({
      name: 'model-router',
      type: 'ModelRouter',
      factory: () => new ModelRouter(2), // Will fail after 2 errors
      strategy: {
        ...DEFAULT_STRATEGIES.ModelRouter,
        heartbeatInterval: 2000, // Check every 2s
        restartDelayMs: 1000,
      },
      onInit: async (router) => {
        await router.initialize();
      },
      healthCheck: (router) => router.healthCheck(),
    });

    console.log(`✓ ModelRouter spawned (ID: ${routerRef.id})\n`);

    // 2. Spawn permanent agent (SkillLoader)
    console.log('2. Spawning SkillLoader with permanent restart strategy...');
    const loaderRef = await supervisor.spawn({
      name: 'skill-loader',
      type: 'SkillLoader',
      factory: () => new SkillLoader(),
      strategy: {
        ...DEFAULT_STRATEGIES.SkillLoader,
        heartbeatInterval: 3000,
      },
      onInit: async (loader) => {
        await loader.loadSkill('code-generation');
        await loader.loadSkill('data-analysis');
      },
      healthCheck: (loader) => loader.healthCheck(),
    });

    console.log(`✓ SkillLoader spawned (ID: ${loaderRef.id})\n`);

    // 3. Spawn temporary agent (TaskAgent)
    console.log('3. Spawning TaskAgent with temporary restart strategy...');
    const taskRef = await supervisor.spawn({
      name: 'task-agent-001',
      type: 'TaskAgent',
      factory: () => new TaskAgent('task-001'),
      strategy: DEFAULT_STRATEGIES.TaskAgent, // Temporary - never restarts
    });

    console.log(`✓ TaskAgent spawned (ID: ${taskRef.id})\n`);

    // 4. Show initial stats
    console.log('4. Initial supervisor stats:');
    printStats(supervisor);

    // 5. Simulate some work
    console.log('\n5. Simulating work...');
    await taskRef.instance.execute();

    // Trigger some routing calls (may cause failures)
    for (let i = 0; i < 5; i++) {
      try {
        await routerRef.instance.route({ query: `Request ${i}` });
        console.log(`✓ Routing request ${i} succeeded`);
      } catch (error: any) {
        console.log(`✗ Routing request ${i} failed: ${error.message}`);
      }
      await sleep(500);
    }

    // 6. Wait for potential crashes and restarts
    console.log('\n6. Monitoring for crashes (10 seconds)...');
    for (let i = 0; i < 5; i++) {
      await sleep(2000);
      console.log(`\nStats after ${(i + 1) * 2}s:`);
      printStats(supervisor);
    }

    // 7. Manual restart
    console.log('\n7. Manually restarting ModelRouter...');
    await supervisor.restart(routerRef.id);
    await sleep(1000);
    printStats(supervisor);

    // 8. Terminate task agent
    console.log('\n8. Terminating TaskAgent...');
    await supervisor.terminate(taskRef.id);
    printStats(supervisor);

    // 9. Show crash history
    console.log('\n9. Crash history:');
    const routerState = supervisor.monitor(routerRef.id);
    if (routerState && routerState.crashHistory.length > 0) {
      console.log(`ModelRouter crashes: ${routerState.crashHistory.length}`);
      routerState.crashHistory.forEach((crash, i) => {
        console.log(
          `  ${i + 1}. ${crash.timestamp.toISOString()} - ${crash.error.message} (restart #${crash.restartNumber})`
        );
      });
    } else {
      console.log('No crashes recorded');
    }

    // 10. Graceful shutdown
    console.log('\n10. Shutting down supervisor...');
    await supervisor.shutdown();

    console.log('\n=== Example Complete ===');
  } catch (error) {
    console.error('Error:', error);
    await supervisor.shutdown();
    process.exit(1);
  }
}

function printStats(supervisor: AgentSupervisor): void {
  const stats = supervisor.getStats();
  console.log(`  Total agents: ${stats.totalAgents}`);
  console.log(`  Running: ${stats.runningAgents}`);
  console.log(`  Crashed: ${stats.crashedAgents}`);
  console.log(`  Failed: ${stats.failedAgents}`);
  console.log(`  Total restarts: ${stats.totalRestarts}`);

  if (stats.agentStats.size > 0) {
    console.log('  Agent details:');
    for (const state of stats.agentStats.values()) {
      const uptime = ((Date.now() - state.startTime.getTime()) / 1000).toFixed(1);
      console.log(
        `    - ${state.name} (${state.type}): ${state.status}, restarts: ${state.restartCount}, uptime: ${uptime}s`
      );
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Run example
main().catch(console.error);
