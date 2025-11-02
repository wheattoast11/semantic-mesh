#!/usr/bin/env node
/**
 * Real-World Progressive Disclosure Example
 *
 * This demonstrates how progressive disclosure works in a real
 * task execution scenario, simulating semantic mesh operations.
 */

import { ProgressiveDisclosure, displayHeader } from '../dist/cli/progressive-disclosure.js';
import chalk from 'chalk';

async function simulateTaskExecution(level: 0 | 1 | 2 | 3) {
  const disclosure = new ProgressiveDisclosure({
    verbose: level >= 2,
    debug: level >= 3,
    thinking: level >= 1
  });

  console.log(chalk.bold.cyan(`\n${'='.repeat(60)}`));
  console.log(chalk.bold.cyan(`LEVEL ${level} DEMONSTRATION`));
  console.log(chalk.bold.cyan(`${'='.repeat(60)}\n`));

  displayHeader(disclosure, 'Zero - Autonomous Code Assistant');
  console.log();

  // Task: Add authentication middleware
  const task = "Add JWT authentication middleware to API routes";
  disclosure.compact(chalk.cyan('⦿') + ' ' + chalk.white(`Task: ${task}`));
  console.log();

  // Step 1: Semantic Analysis
  disclosure.thinking('Initializing semantic field query');
  disclosure.debug('Embedding Model', {
    model: 'gte-small',
    dimensions: 384,
    max_seq_length: 512
  });

  const spinner1 = disclosure.spinner('Analyzing semantic context...');
  spinner1.start();
  await sleep(800);

  disclosure.thinking('Embedding task description');
  disclosure.verbose('Input tokens', 23);
  disclosure.debug('Vector Embedding', {
    method: 'mean_pooling',
    norm: 'l2',
    time_ms: 142
  });

  await sleep(400);
  spinner1.succeed('Semantic context analyzed');

  // Step 2: Search for relevant patterns
  disclosure.thinking('Searching for relevant code patterns');
  disclosure.verbose('Search query', {
    type: 'vector_similarity',
    threshold: 0.3,
    limit: 10
  });

  const spinner2 = disclosure.spinner('Searching codebase...');
  spinner2.start();
  await sleep(600);

  disclosure.debug('SQL Query', `
SELECT
  e.id,
  e.type,
  e.payload,
  e.embedding <-> $1 AS distance
FROM events e
WHERE e.embedding <-> $1 < 0.3
  AND e.type IN ('task_completed', 'code_generated')
ORDER BY e.embedding <-> $1
LIMIT 10
  `.trim());

  disclosure.debug('HNSW Index Performance', {
    m: 16,
    ef_construction: 64,
    ef_search: 40,
    nodes_visited: 1847,
    comparisons: 3691,
    query_time_ms: 38
  });

  await sleep(500);
  spinner2.succeed('Found 7 relevant patterns');

  disclosure.thinking('Analyzing historical patterns', 'JWT auth, Express middleware, error handling');
  disclosure.verbose('Semantic similarity scores', [
    { file: 'src/auth/jwt-verify.ts', score: 0.87 },
    { file: 'src/middleware/auth.ts', score: 0.82 },
    { file: 'src/api/protected-routes.ts', score: 0.79 }
  ]);

  // Step 3: Generate code
  disclosure.thinking('Building context for LLM');
  disclosure.verbose('Context window', {
    relevant_files: 7,
    total_tokens: 4832,
    max_context: 128000
  });

  const spinner3 = disclosure.spinner('Generating code...');
  spinner3.start();
  await sleep(1200);

  disclosure.thinking('Calling Claude API');
  disclosure.debug('LLM Request', {
    model: 'claude-sonnet-4.5',
    max_tokens: 4096,
    temperature: 0.7,
    system_prompt_tokens: 892
  });

  await sleep(800);

  disclosure.verbose('LLM response', {
    input_tokens: 5724,
    output_tokens: 1247,
    total_tokens: 6971,
    latency_ms: 1831
  });

  disclosure.debug('Token Usage Breakdown', {
    system: 892,
    context: 4832,
    task: 23,
    response: 1247,
    estimated_cost: '$0.0139'
  });

  spinner3.succeed('Code generated');

  // Step 4: Validate and apply
  disclosure.thinking('Validating generated code');
  disclosure.thinking('Checking against constitution', 'Security patterns, error handling, type safety');

  const spinner4 = disclosure.spinner('Applying changes...');
  spinner4.start();
  await sleep(400);

  disclosure.verbose('File operations', {
    files_modified: 2,
    files_created: 1,
    total_changes: 3
  });

  disclosure.debug('File Changes', [
    { path: 'src/middleware/jwt-auth.ts', operation: 'create', lines: 47 },
    { path: 'src/api/routes.ts', operation: 'modify', lines_added: 12, lines_removed: 3 },
    { path: 'src/types/auth.ts', operation: 'modify', lines_added: 8, lines_removed: 0 }
  ]);

  await sleep(300);
  spinner4.succeed('Changes applied');

  // Step 5: Emit completion event
  disclosure.thinking('Recording task completion');
  disclosure.debug('Event Emission', {
    event_type: 'task_completed',
    parent_id: 'task_abc123',
    timestamp: new Date().toISOString(),
    metadata: {
      success: true,
      confidence: 0.94
    }
  });

  disclosure.verbose('Performance metrics', {
    total_time_ms: 2573,
    breakdown: {
      semantic_search: 142,
      llm_call: 1831,
      file_ops: 87,
      validation: 513
    }
  });

  console.log();
  disclosure.success('Task completed successfully', {
    files_modified: 2,
    files_created: 1,
    lines_added: 67,
    lines_removed: 3,
    estimated_cost: '$0.0139'
  });

  disclosure.timing('Total execution', 2573);

  console.log();

  // Summary at each level
  if (level === 0) {
    disclosure.compact(chalk.green('✓') + ' Created JWT auth middleware (3 files, +67 -3 lines)');
  } else if (level === 1) {
    disclosure.compact(chalk.green('✓') + ' Complete - JWT authentication added');
  } else {
    disclosure.compact(chalk.green('✓') + ' All operations complete');
  }

  console.log();
}

async function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function main() {
  console.log(chalk.bold.white('\n📊 Progressive Disclosure: Real-World Example\n'));
  console.log(chalk.dim('This simulates an actual task execution showing how each level'));
  console.log(chalk.dim('reveals progressively more detail about the system\'s operations.\n'));

  // Run all levels
  await simulateTaskExecution(0);
  await sleep(1000);

  await simulateTaskExecution(1);
  await sleep(1000);

  await simulateTaskExecution(2);
  await sleep(1000);

  await simulateTaskExecution(3);

  // Conclusion
  console.log(chalk.cyan.bold('\n' + '='.repeat(60)));
  console.log(chalk.cyan.bold('SUMMARY'));
  console.log(chalk.cyan.bold('='.repeat(60) + '\n'));

  console.log(chalk.white('Level 0 (Compact):'));
  console.log(chalk.gray('  Perfect for production - just the essential outcome\n'));

  console.log(chalk.white('Level 1 (Thinking):'));
  console.log(chalk.gray('  Great for learning - see the thought process\n'));

  console.log(chalk.white('Level 2 (Verbose):'));
  console.log(chalk.gray('  Ideal for optimization - metrics and performance data\n'));

  console.log(chalk.white('Level 3 (Debug):'));
  console.log(chalk.gray('  Essential for debugging - complete system internals\n'));

  console.log(chalk.cyan('💡 Pro Tip:'));
  console.log(chalk.dim('  Start with level 0, press Ctrl+O to toggle thinking on demand!\n'));
}

main().catch(console.error);
