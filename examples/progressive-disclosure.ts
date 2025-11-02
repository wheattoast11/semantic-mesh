#!/usr/bin/env node
/**
 * Progressive Disclosure Example
 *
 * Demonstrates the 4 levels of output:
 * - Level 0 (default): Compact - just results
 * - Level 1 (--thinking or Ctrl+O): Thinking - show reasoning
 * - Level 2 (--verbose): Full details with metrics
 * - Level 3 (--debug): System internals
 */

import { ProgressiveDisclosure, displayHeader, renderSigil } from '../dist/cli/progressive-disclosure.js';
import chalk from 'chalk';

async function demoProgressiveDisclosure(level: 0 | 1 | 2 | 3) {
  const options = {
    verbose: level >= 2,
    debug: level >= 3,
    thinking: level >= 1
  };

  const disclosure = new ProgressiveDisclosure(options);

  // Don't setup keyboard handlers in demo (use level param instead)
  // disclosure.setupKeyboardHandlers();

  console.log(chalk.cyan.bold(`\n=== DEMO: Level ${level} ===\n`));
  displayHeader(disclosure, 'Zero CLI Progressive Disclosure Demo');
  console.log();

  // Simulate task execution
  disclosure.compact(chalk.cyan('⦿') + ' Task: Add error handling to auth.ts');

  // Level 1: Thinking process
  disclosure.thinking('Analyzing semantic field');
  disclosure.thinking('Scanning codebase for auth patterns', 'Found 3 matching files');
  disclosure.thinking('Building context from similar tasks');

  // Level 2: Verbose metrics
  disclosure.verbose('Semantic similarity scores', [0.87, 0.82, 0.79]);
  disclosure.verbose('Tokens', {
    input: 1247,
    output: 583,
    total: 1830,
    estimated_cost: '$0.0037'
  });
  disclosure.verbose('Files analyzed', [
    'src/auth/login.ts',
    'src/auth/register.ts',
    'src/middleware/auth.ts'
  ]);

  // Level 3: Debug internals
  disclosure.debug('SQL Query', `
    SELECT * FROM events
    WHERE embedding <-> $1 < 0.3
    ORDER BY embedding <-> $1
    LIMIT 10
  `.trim());

  disclosure.debug('HNSW Index Stats', {
    m: 16,
    ef_construction: 64,
    ef_search: 40,
    nodes_visited: 1840,
    distance_computations: 3721
  });

  disclosure.debug('Vector Distance Calculations', {
    query_vector_dim: 384,
    closest_match: 0.19,
    average_distance: 0.34,
    farthest_match: 0.72
  });

  // Simulate processing
  const spinner = disclosure.spinner('Processing task...');
  spinner.start();

  await new Promise(resolve => setTimeout(resolve, 1500));

  disclosure.thinking('Generating code modifications');
  disclosure.thinking('Validating changes against constitution');

  await new Promise(resolve => setTimeout(resolve, 1000));

  spinner.succeed('Processing complete');

  // Results
  disclosure.success('Task completed successfully', {
    files_modified: 1,
    lines_added: 24,
    lines_removed: 3
  });

  disclosure.timing('Total execution', 2573);
  disclosure.timing('Vector search', 142);
  disclosure.timing('LLM call', 1831);
  disclosure.timing('File operations', 87);

  console.log();

  // Final output
  if (level === 0) {
    disclosure.compact(chalk.green('✓') + ' File modified: auth.ts (+24 -3)');
  } else {
    disclosure.compact(chalk.green('✓') + ' Complete');
  }

  console.log();
}

async function main() {
  console.log(chalk.bold.cyan('\nProgressive Disclosure Demonstration\n'));
  console.log(chalk.dim('This demonstrates how output changes at each level:\n'));

  // Demo each level
  await demoProgressiveDisclosure(0);
  await new Promise(resolve => setTimeout(resolve, 1000));

  await demoProgressiveDisclosure(1);
  await new Promise(resolve => setTimeout(resolve, 1000));

  await demoProgressiveDisclosure(2);
  await new Promise(resolve => setTimeout(resolve, 1000));

  await demoProgressiveDisclosure(3);

  // Instructions
  console.log(chalk.cyan.bold('\n=== How to Use ===\n'));
  console.log(chalk.white('Level 0 (Compact):'));
  console.log(chalk.gray('  zero "your task"'));
  console.log();

  console.log(chalk.white('Level 1 (Thinking):'));
  console.log(chalk.gray('  zero --thinking "your task"'));
  console.log(chalk.gray('  OR press Ctrl+O while running'));
  console.log();

  console.log(chalk.white('Level 2 (Verbose):'));
  console.log(chalk.gray('  zero --verbose "your task"'));
  console.log();

  console.log(chalk.white('Level 3 (Debug):'));
  console.log(chalk.gray('  zero --debug "your task"'));
  console.log();

  console.log(chalk.cyan('Interactive mode:'));
  console.log(chalk.dim('  Start at any level, then press Ctrl+O to toggle thinking on/off'));
  console.log();
}

main().catch(console.error);
