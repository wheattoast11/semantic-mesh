/**
 * Semantic Scheduler Usage Example
 *
 * Demonstrates how to use the SemanticScheduler with AgentLifecycleManager
 * for intelligent, relevance-based task scheduling.
 */

import { Mesh, Agent } from '@terminals-tech/semantic-mesh';
import { PGliteStorage } from '@terminals-tech/semantic-mesh/storage';
import { LocalEmbeddings } from '@terminals-tech/semantic-mesh/embeddings';
import { AgentLifecycleManager } from '@terminals-tech/semantic-mesh/runtime';
import { SemanticScheduler } from '@terminals-tech/semantic-mesh/runtime/semantic-scheduler';

async function main() {
  console.log('=== Semantic Scheduler Usage Example ===\n');

  // 1. Initialize Mesh
  const storage = new PGliteStorage('memory://');
  const embeddings = new LocalEmbeddings();
  const mesh = new Mesh(storage, embeddings);
  await mesh.initialize();

  console.log('Mesh initialized\n');

  // 2. Initialize Lifecycle Manager with Semantic Scheduling
  const manager = new AgentLifecycleManager(mesh, {
    enableSemanticScheduling: true, // Enable scheduler
    autoRegister: true,
    enableHeartbeat: true,
  });
  await manager.initialize();

  console.log('Lifecycle manager with semantic scheduling initialized\n');

  // 3. Access Scheduler
  const scheduler = manager.getScheduler();
  if (!scheduler) {
    throw new Error('Scheduler not initialized');
  }

  // 4. Create Tasks with Different Priorities and Content
  console.log('Creating diverse tasks...\n');

  // Math-related tasks
  const mathTask1Id = await mesh.emit({
    type: 'task_pending',
    payload: {
      description: 'Solve complex mathematical equation',
      priority: 0.7,
    },
  });

  const mathTask2Id = await mesh.emit({
    type: 'task_pending',
    payload: {
      description: 'Calculate statistical regression',
      priority: 0.6,
    },
  });

  // Data processing tasks
  const dataTask1Id = await mesh.emit({
    type: 'task_pending',
    payload: {
      description: 'Process large dataset with ETL pipeline',
      priority: 0.8,
    },
  });

  const dataTask2Id = await mesh.emit({
    type: 'task_pending',
    payload: {
      description: 'Clean and normalize CSV data',
      priority: 0.5,
    },
  });

  // Low priority background tasks
  const backgroundTaskId = await mesh.emit({
    type: 'task_pending',
    payload: {
      description: 'Archive old log files',
      priority: 0.2,
    },
  });

  // Critical high-priority task
  const criticalTaskId = await mesh.emit({
    type: 'task_pending',
    payload: {
      description: 'Handle urgent security alert',
      priority: 1.0,
    },
  });

  // 5. Schedule Tasks in Scheduler
  console.log('Scheduling tasks with metadata...\n');

  const tasks = [
    { id: mathTask1Id, description: 'Solve complex mathematical equation', priority: 0.7 },
    { id: mathTask2Id, description: 'Calculate statistical regression', priority: 0.6 },
    { id: dataTask1Id, description: 'Process large dataset with ETL pipeline', priority: 0.8 },
    { id: dataTask2Id, description: 'Clean and normalize CSV data', priority: 0.5 },
    { id: backgroundTaskId, description: 'Archive old log files', priority: 0.2 },
    { id: criticalTaskId, description: 'Handle urgent security alert', priority: 1.0 },
  ];

  for (const task of tasks) {
    const embedding = await mesh.getEmbedding(task.description);
    await scheduler.schedule({
      id: task.id,
      embedding,
      priority: task.priority,
      submitted_at: new Date(),
      hardware_needs: {
        min_vram: 0,
        requires_gpu: false,
      },
    });
    console.log(`  Scheduled: ${task.description} (priority: ${task.priority})`);
  }

  console.log('\n');

  // 6. Spawn Agent with Math Capabilities
  console.log('Spawning math-focused agent...\n');

  const mathAgent = await manager.spawnTaskAgent({
    name: 'math-agent',
    capabilities: ['mathematics', 'algebra', 'statistics', 'calculus'],
    onTask: async (agent, task) => {
      console.log(`[Math Agent] Processing: ${task.payload?.description}`);

      // Simulate work
      await new Promise((resolve) => setTimeout(resolve, 1000));

      // Complete task
      await agent.complete(task.id, {
        status: 'success',
        result: 'Task completed successfully',
      });

      console.log(`[Math Agent] Completed: ${task.payload?.description}\n`);
    },
  });

  console.log(`Math agent spawned: ${mathAgent.agent.id}\n`);

  // 7. Demonstrate Semantic Scheduling
  console.log('Getting next task with math context...\n');

  const mathContext = await mesh.getEmbedding('mathematics algebra solving equations');
  const nextTask1 = await scheduler.getNext(mathContext, mathAgent.agent.id);

  if (nextTask1) {
    console.log(`Next task (with math context): ${nextTask1.payload?.description}`);
    console.log(`  Expected: Math-related task due to semantic similarity\n`);
  }

  // 8. Show Task Scores
  console.log('Task scores (showing semantic relevance):\n');
  const scores = scheduler.getTaskScores();
  for (const score of scores) {
    const task = tasks.find((t) => t.id === score.task_id);
    if (task) {
      console.log(`  ${task.description}:`);
      console.log(`    Total Score: ${score.total_score.toFixed(3)}`);
      console.log(`    Breakdown: ${score.breakdown}\n`);
    }
  }

  // 9. Get Scheduler Statistics
  console.log('Scheduler Statistics:\n');
  const stats = scheduler.getStats();
  console.log(`  Total Scheduled: ${stats.total_scheduled}`);
  console.log(`  Total Completed: ${stats.total_completed}`);
  console.log(`  Average Wait Time: ${(stats.average_wait_time_ms / 1000).toFixed(2)}s`);
  console.log(`  Average Relevance Score: ${(stats.average_relevance_score * 100).toFixed(1)}%`);
  console.log(`  Starvation Count: ${stats.starvation_count}`);
  console.log(`  Preemption Count: ${stats.preemption_count}`);
  console.log(`  Preemption Rate: ${(stats.preemption_rate * 100).toFixed(1)}%\n`);

  console.log('Priority Distribution:');
  console.log(`  Critical: ${stats.tasks_by_priority.critical}`);
  console.log(`  High: ${stats.tasks_by_priority.high}`);
  console.log(`  Normal: ${stats.tasks_by_priority.normal}`);
  console.log(`  Low: ${stats.tasks_by_priority.low}\n`);

  // 10. Demonstrate Priority Override
  console.log('Demonstrating priority-based scheduling...\n');

  const criticalContext = await mesh.getEmbedding('urgent critical security');
  const nextTask2 = await scheduler.getNext(criticalContext);

  if (nextTask2) {
    console.log(`Next task (critical priority): ${nextTask2.payload?.description}`);
    console.log(`  Priority overrides semantic similarity for critical tasks\n`);
  }

  // 11. Show Hardware Awareness
  console.log('GPU Resource Status:\n');
  const gpuResources = scheduler.getGPUResources();
  for (const gpu of gpuResources) {
    console.log(`  GPU ${gpu.gpu_index}:`);
    console.log(`    Total VRAM: ${gpu.total_vram_mb}MB`);
    console.log(`    Available VRAM: ${gpu.available_vram_mb}MB`);
    console.log(`    Active Tasks: ${gpu.current_tasks.length}\n`);
  }

  // 12. Demonstrate Preemption
  console.log('Demonstrating preemption...\n');

  const lowPriorityTask = tasks.find((t) => t.priority === 0.2);
  if (lowPriorityTask) {
    const preempted = await scheduler.preempt(lowPriorityTask.id);
    console.log(`  Preempted low priority task: ${preempted}`);
    console.log(`  Task can now be paused for higher priority work\n`);
  }

  // 13. Wait for agent to process some tasks
  console.log('Waiting for agent to process tasks (5 seconds)...\n');
  await new Promise((resolve) => setTimeout(resolve, 5000));

  // 14. Show Updated Stats
  const finalStats = scheduler.getStats();
  console.log('Final Statistics:');
  console.log(`  Total Completed: ${finalStats.total_completed}`);
  console.log(`  Average Wait Time: ${(finalStats.average_wait_time_ms / 1000).toFixed(2)}s`);
  console.log(`  Average Relevance Score: ${(finalStats.average_relevance_score * 100).toFixed(1)}%\n`);

  // 15. Show Integration with Lifecycle Manager
  const managerStats = manager.getStats();
  console.log('Lifecycle Manager Stats:');
  console.log(`  Task Agents: ${managerStats.task.totalAgents}`);
  console.log(`  Running Agents: ${managerStats.task.runningAgents}\n`);

  if (managerStats.scheduler) {
    console.log('Scheduler Stats from Manager:');
    console.log(`  Total Scheduled: ${managerStats.scheduler.total_scheduled}`);
    console.log(`  Total Completed: ${managerStats.scheduler.total_completed}\n`);
  }

  // Cleanup
  console.log('Cleaning up...');
  await manager.shutdown();
  await mesh.close();

  console.log('\n=== Example Complete ===');
}

// Run example
main().catch(console.error);
