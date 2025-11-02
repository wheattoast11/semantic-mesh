/**
 * Prompt Manager Usage Example
 *
 * Demonstrates how to use the centralized prompt registry for:
 * - Loading and rendering templates
 * - Tracking usage statistics
 * - Monitoring success rates
 * - Evolution integration
 */

import { PromptManager, getPromptManager } from '../src/prompts/prompt-manager.js';

async function main() {
  console.log('=== Prompt Manager Usage Example ===\n');

  // Get global prompt manager (singleton)
  const manager = await getPromptManager();

  // List all available prompts
  console.log('Available prompts:');
  const prompts = manager.listPrompts();
  prompts.forEach(p => console.log(`  - ${p}`));
  console.log();

  // Example 1: Render task complexity estimator
  console.log('Example 1: Task Complexity Estimation');
  const complexityPrompt = manager.render('system/task-complexity-estimator', {
    task: 'Design a distributed microservices architecture with event sourcing',
    hardware: {
      platform: 'darwin',
      cpu: { vendor: 'Apple' },
      gpu: { vendor: 'Apple', compute: 'M3 Max' },
      memory: { total: 64 },
    },
  });
  console.log('Rendered prompt:');
  console.log(complexityPrompt.rendered);
  console.log(`Estimated tokens: ${complexityPrompt.tokensEstimate}`);
  console.log();

  // Record successful outcome
  manager.recordOutcome('system/task-complexity-estimator', true, 150);

  // Example 2: Render agent system prompt
  console.log('Example 2: Agent System Prompt');
  const agentPrompt = manager.render('agents/anthropic-system', {
    agent_id: 'agent-001',
    timestamp: new Date().toISOString(),
    capabilities_description: 'code analysis, refactoring, testing',
    system_state: {
      unclaimed_tasks: 5,
      in_progress_tasks: 3,
      completed_tasks: 42,
      active_agents: 2,
    },
  });
  console.log('Rendered prompt:');
  console.log(agentPrompt.rendered.substring(0, 200) + '...');
  console.log();

  // Example 3: Code analysis prompt
  console.log('Example 3: Code Analysis');
  const analysisPrompt = manager.render('skills/code-analysis', {
    code: `function calculateTotal(items) {
  return items.reduce((sum, item) => sum + item.price, 0);
}`,
    language: 'javascript',
    focus_areas: ['performance', 'error handling', 'type safety'],
  });
  console.log('Rendered prompt:');
  console.log(analysisPrompt.rendered.substring(0, 300) + '...');
  console.log();

  // Example 4: Multiple renders with tracking
  console.log('Example 4: Usage Tracking');
  for (let i = 0; i < 5; i++) {
    manager.render('ui/task-claimed', {
      task_id: `task-${i}`,
      agent_id: 'agent-001',
      task_description: `Task number ${i}`,
    });
    manager.recordOutcome('ui/task-claimed', i % 3 !== 0, 50); // Simulate 66% success rate
  }

  // Get statistics
  const stats = manager.getStats('ui/task-claimed');
  console.log('Statistics for ui/task-claimed:');
  console.log(`  Usage count: ${stats?.usageCount}`);
  console.log(`  Success rate: ${(stats?.successRate || 0) * 100}%`);
  console.log(`  Avg input tokens: ${stats?.avgTokensInput.toFixed(0)}`);
  console.log(`  Avg output tokens: ${stats?.avgTokensOutput.toFixed(0)}`);
  console.log();

  // Example 5: Get top performers and needs optimization
  console.log('Example 5: Performance Analysis');

  // Simulate more usage
  for (let i = 0; i < 10; i++) {
    manager.render('system/task-complexity-estimator', { task: `task ${i}` });
    manager.recordOutcome('system/task-complexity-estimator', true, 120);
  }

  const topPerformers = manager.getTopPerformers(5);
  console.log('Top performing prompts:');
  topPerformers.forEach(s => {
    console.log(`  ${s.promptId}: ${(s.successRate * 100).toFixed(1)}% (${s.usageCount} uses)`);
  });
  console.log();

  const needsOptimization = manager.getNeedsOptimization(0.8);
  if (needsOptimization.length > 0) {
    console.log('Prompts needing optimization (<80% success):');
    needsOptimization.forEach(s => {
      console.log(`  ${s.promptId}: ${(s.successRate * 100).toFixed(1)}% (${s.usageCount} uses)`);
    });
  } else {
    console.log('All prompts performing well!');
  }
  console.log();

  // Example 6: Export statistics for analysis
  console.log('Example 6: Export Statistics');
  const exportedStats = manager.exportStats();
  console.log('Summary:');
  console.log(`  Total prompts: ${exportedStats.summary.totalPrompts}`);
  console.log(`  Total usage: ${exportedStats.summary.totalUsage}`);
  console.log(`  Avg success rate: ${(exportedStats.summary.avgSuccessRate * 100).toFixed(1)}%`);
  console.log(`  Needs optimization: ${exportedStats.summary.needsOptimization}`);
  console.log();

  // Example 7: Conditional rendering
  console.log('Example 7: Conditional Rendering');
  const alertPrompt = manager.render('system/convergence-alert', {
    alert_type: 'High task backlog',
    severity: 'high',
    metrics: {
      unclaimed_tasks: 25,
      in_progress_tasks: 5,
      failed_tasks: 3,
      active_agents: 2,
      avg_completion_time: 120,
    },
    threshold_violations: [
      { metric: 'unclaimed_tasks', current: 25, threshold: 10 },
      { metric: 'avg_completion_time', current: 120, threshold: 60 },
    ],
  });
  console.log('Convergence alert:');
  console.log(alertPrompt.rendered);
  console.log();

  console.log('=== Example Complete ===');
}

main().catch(console.error);
