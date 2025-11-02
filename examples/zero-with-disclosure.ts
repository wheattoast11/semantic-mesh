#!/usr/bin/env node
/**
 * Example: Using Progressive Disclosure in Zero Operations
 *
 * This shows how the progressive disclosure integrates with
 * actual zero server operations.
 */

import { ProgressiveDisclosure } from '../dist/cli/progressive-disclosure.js';
import chalk from 'chalk';

async function simulateZeroOperation(level: number) {
  const disclosure = new ProgressiveDisclosure({
    thinking: level >= 1,
    verbose: level >= 2,
    debug: level >= 3
  });

  console.log(chalk.bold.cyan(`\n${'─'.repeat(70)}`));
  console.log(chalk.bold.cyan(`LEVEL ${level}: ${getLevelName(level)}`));
  console.log(chalk.bold.cyan(`${'─'.repeat(70)}\n`));

  // Simulate: zero "add error handling to fetchUser function"
  const task = "add error handling to fetchUser function";

  disclosure.compact(chalk.cyan('⦿') + ` Task: ${task}\n`);

  // Connection phase
  disclosure.thinking('Initializing connection to zero server');
  const connSpinner = disclosure.spinner('Connecting to zero...');
  connSpinner.start();
  await sleep(300);

  disclosure.thinking('Testing server connection');
  disclosure.debug('Connection', {
    url: 'ws://localhost:7331',
    protocol: 'WebSocket',
    timeout: 5000
  });
  await sleep(200);

  connSpinner.succeed('Connected to zero');
  disclosure.timing('Connection', 523);

  // Task analysis
  disclosure.thinking('Analyzing task semantics');
  const opType = inferOperationType(task);
  disclosure.verbose('Operation type', opType);

  disclosure.thinking('Building context vector from task description');
  disclosure.debug('Operation', {
    type: opType,
    target: process.cwd(),
    context: task,
    priority: 0.5,
    embedding_model: 'gte-small'
  });

  const opSpinner = disclosure.spinner(`🔍 Analyzing: ${chalk.cyan(task)}`);
  opSpinner.start();
  await sleep(800);

  // Semantic search
  disclosure.thinking('Querying semantic field for similar tasks');
  disclosure.verbose('Vector search params', {
    threshold: 0.3,
    limit: 10,
    index_type: 'HNSW'
  });

  disclosure.debug('HNSW Query', {
    ef_search: 40,
    m: 16,
    estimated_comparisons: 1840
  });

  await sleep(500);

  disclosure.thinking('Found 5 semantically similar tasks');
  disclosure.verbose('Top matches', [
    { task: 'add try-catch to API call', similarity: 0.91 },
    { task: 'error handling in async functions', similarity: 0.87 },
    { task: 'handle network errors', similarity: 0.82 }
  ]);

  // Context building
  disclosure.thinking('Building execution context');
  disclosure.debug('Context retrieval SQL', `
    SELECT e.payload, e.embedding <-> $1 as distance
    FROM events e
    WHERE e.type IN ('task_completed', 'code_generated')
      AND e.embedding <-> $1 < 0.3
    ORDER BY e.embedding <-> $1
    LIMIT 5
  `.trim());

  await sleep(400);
  opSpinner.succeed('Analysis complete');

  disclosure.verbose('Context stats', {
    similar_tasks: 5,
    code_examples: 3,
    total_tokens: 2847
  });

  disclosure.timing('Operation execution', 1523);

  // Results
  console.log();
  disclosure.success('Task completed', {
    files_modified: 1,
    lines_added: 12,
    confidence: 0.94
  });

  disclosure.timing('Total time', 2046);

  // Final compact output
  console.log();
  if (level === 0) {
    disclosure.compact(chalk.green('✓') + ' Modified fetchUser (+12 lines)');
  }

  console.log();
}

function getLevelName(level: number): string {
  switch (level) {
    case 0: return 'Compact';
    case 1: return 'Thinking';
    case 2: return 'Verbose';
    case 3: return 'Debug';
    default: return 'Unknown';
  }
}

function inferOperationType(task: string): string {
  const lower = task.toLowerCase();
  if (lower.includes('fix') || lower.includes('error') || lower.includes('bug')) {
    return 'edit';
  }
  if (lower.includes('add') || lower.includes('create')) {
    return 'write';
  }
  if (lower.includes('remove') || lower.includes('delete')) {
    return 'delete';
  }
  if (lower.includes('refactor') || lower.includes('improve')) {
    return 'refactor';
  }
  return 'analyze';
}

async function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function main() {
  console.log(chalk.bold.white('\n🚀 Zero with Progressive Disclosure\n'));
  console.log(chalk.dim('Demonstrating how zero operations adapt to each display level\n'));

  for (let level = 0; level <= 3; level++) {
    await simulateZeroOperation(level);
    if (level < 3) {
      await sleep(1000);
    }
  }

  console.log(chalk.cyan.bold('\n' + '═'.repeat(70)));
  console.log(chalk.cyan.bold('HOW TO USE'));
  console.log(chalk.cyan.bold('═'.repeat(70) + '\n'));

  console.log(chalk.white('Run zero with different levels:\n'));
  console.log(chalk.gray('  zero "your task"                    ') + chalk.dim('# Level 0 (compact)'));
  console.log(chalk.gray('  zero --thinking "your task"         ') + chalk.dim('# Level 1 (thinking)'));
  console.log(chalk.gray('  zero --verbose "your task"          ') + chalk.dim('# Level 2 (verbose)'));
  console.log(chalk.gray('  zero --debug "your task"            ') + chalk.dim('# Level 3 (debug)'));
  console.log();
  console.log(chalk.cyan('💡 Interactive toggle:'));
  console.log(chalk.gray('  zero "your task"                    ') + chalk.dim('# Then press Ctrl+O'));
  console.log();
}

main().catch(console.error);
