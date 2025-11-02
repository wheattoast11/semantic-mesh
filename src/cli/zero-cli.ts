#!/usr/bin/env node
/**
 * Zero CLI - The Magical Interface
 *
 * Simple, elegant commands for autonomous coding
 * With Progressive Disclosure (Ctrl+O to toggle thinking)
 */

import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import boxen from 'boxen';
import { createZeroClient, ZeroClient } from './zero-client.js';
import { execSync } from 'child_process';
import { existsSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';
import { v4 as uuidv4 } from 'uuid';
import type { Operation } from '../zero/mesh-semantic-field.js';
import { ProgressiveDisclosure, displayHeader, type CLIOptions } from './progressive-disclosure.js';

const VERSION = '0.1.0';

// Global disclosure instance
let disclosure: ProgressiveDisclosure;

/**
 * Main CLI entry point
 */
export async function main(): Promise<void> {
  const program = new Command();

  program
    .name('zero')
    .description('🚀 Zero - Autonomous Coding Assistant')
    .version(VERSION)
    .option('-v, --verbose', 'Verbose output (level 2)')
    .option('-d, --debug', 'Debug output (level 3)')
    .option('-t, --thinking', 'Enable thinking mode (level 1)');

  // Simple operation command (the magic one)
  program
    .argument('[operation...]', 'What you want zero to do')
    .option('--server <url>', 'Zero server URL', 'ws://localhost:7331')
    .option('--no-stream', 'Disable streaming output')
    .action(async (operation: string[], options) => {
      // Initialize progressive disclosure with global options
      const globalOpts = program.opts();
      disclosure = new ProgressiveDisclosure({
        verbose: globalOpts.verbose,
        debug: globalOpts.debug,
        thinking: globalOpts.thinking,
        server: options.server
      });

      // Setup keyboard handlers (Ctrl+O)
      disclosure.setupKeyboardHandlers();

      // Handle graceful shutdown
      process.on('exit', () => disclosure.cleanup());
      process.on('SIGINT', () => {
        disclosure.cleanup();
        process.exit(0);
      });

      if (operation.length === 0) {
        displayHeader(disclosure, 'Zero - Autonomous Coding Assistant');
        program.help();
        return;
      }

      const task = operation.join(' ');
      await executeOperation(task, options);
    });

  // Start server command
  program
    .command('start')
    .description('Start zero server')
    .option('-d, --daemon', 'Run as background daemon')
    .option('-p, --port <port>', 'Server port', '7331')
    .action(async (options) => {
      await startServer(options);
    });

  // Stop server command
  program
    .command('stop')
    .description('Stop zero server')
    .action(async () => {
      await stopServer();
    });

  // Status command
  program
    .command('status')
    .description('Check zero server status')
    .option('--server <url>', 'Zero server URL', 'ws://localhost:7331')
    .action(async (options) => {
      const globalOpts = program.opts();
      disclosure = new ProgressiveDisclosure({
        verbose: globalOpts.verbose,
        debug: globalOpts.debug,
        thinking: globalOpts.thinking,
        server: options.server
      });
      disclosure.setupKeyboardHandlers();
      await checkStatus(options);
    });

  // Memory command (stats with --debug)
  program
    .command('memory')
    .description('View memory and learning stats')
    .option('--server <url>', 'Zero server URL', 'ws://localhost:7331')
    .option('--debug', 'Show detailed constitution patterns and A/B test results')
    .action(async (options) => {
      const globalOpts = program.opts();
      disclosure = new ProgressiveDisclosure({
        verbose: globalOpts.verbose,
        debug: globalOpts.debug || options.debug,
        thinking: globalOpts.thinking,
        server: options.server
      });
      disclosure.setupKeyboardHandlers();
      await showMemory(options);
    });

  // Alias: stats command
  program
    .command('stats')
    .description('View memory and learning stats (alias for memory)')
    .option('--server <url>', 'Zero server URL', 'ws://localhost:7331')
    .option('--debug', 'Show detailed constitution patterns and A/B test results')
    .action(async (options) => {
      await showMemory(options);
    });

  // Init command
  program
    .command('init')
    .description('Initialize zero configuration')
    .option('--server <url>', 'Zero server URL', 'ws://localhost:7331')
    .action(async (options) => {
      await initConfig(options);
    });

  await program.parseAsync(process.argv);
}

/**
 * Execute an operation (the magic happens here)
 */
async function executeOperation(task: string, options: any): Promise<void> {
  const startTime = Date.now();

  disclosure.thinking('Initializing connection to zero server');

  const spinner = disclosure.spinner('Connecting to zero...');
  spinner.start();

  try {
    const client = createZeroClient({ serverUrl: options.server });

    // Suppress unhandled error events
    client.on('error', () => {});

    disclosure.thinking('Testing server connection');

    // Auto-start server if not running
    if (!await client.testConnection()) {
      disclosure.thinking('Server not running, attempting auto-start');
      spinner.text = 'Server not running, starting it now...';

      try {
        await startServerQuiet();
        disclosure.thinking('Waiting for server to initialize', '2000ms grace period');
        await new Promise(resolve => setTimeout(resolve, 2000)); // Give it time to start

        if (!await client.testConnection()) {
          spinner.fail('Could not start server');
          disclosure.error('Server startup failed');
          console.log(chalk.yellow('\nTry running: zero start'));
          process.exit(1);
        }
      } catch (error) {
        spinner.fail('Could not start server');
        disclosure.error('Server startup error', error as Error);
        console.log(chalk.yellow('\nTry running: zero start'));
        process.exit(1);
      }
    }

    await client.connect();
    spinner.succeed('Connected to zero');
    disclosure.timing('Connection', Date.now() - startTime);

    // Execute the operation
    disclosure.thinking('Analyzing task semantics');
    const opType = inferOperationType(task);
    disclosure.verbose('Operation type', opType);

    const opSpinner = disclosure.spinner(`🔍 Analyzing: ${chalk.cyan(task)}`);
    opSpinner.start();

    disclosure.thinking('Building context vector from task description');
    disclosure.debug('Operation', {
      type: opType,
      target: process.cwd(),
      context: task,
      priority: 0.5
    });

    const operationStartTime = Date.now();

    const result = await client.executeOperation({
      id: uuidv4(),
      type: opType,
      target: process.cwd(),
      context: task,
      priority: 0.5
    });

    const operationTime = Date.now() - operationStartTime;
    opSpinner.succeed('Operation complete');
    disclosure.timing('Operation execution', operationTime);

    // Display results
    console.log();
    displayResults(result, task);

    disclosure.thinking('Cleaning up connection');
    client.disconnect();

    disclosure.timing('Total time', Date.now() - startTime);

  } catch (error: any) {
    spinner.fail('Operation failed');
    disclosure.error('Operation execution failed', error);

    if (error.message.includes('ECONNREFUSED')) {
      console.log(chalk.yellow('\nServer not running. Start it with: zero start'));
    }

    disclosure.debug('Error stack', error.stack);
    process.exit(1);
  }
}

/**
 * Infer operation type from task description
 */
function inferOperationType(task: string): Operation['type'] {
  const lower = task.toLowerCase();

  if (lower.includes('fix') || lower.includes('bug') || lower.includes('error')) {
    return 'edit';
  }
  if (lower.includes('add') || lower.includes('create') || lower.includes('new')) {
    return 'write';
  }
  if (lower.includes('remove') || lower.includes('delete')) {
    return 'delete';
  }
  if (lower.includes('refactor') || lower.includes('improve') || lower.includes('optimize')) {
    return 'refactor';
  }
  if (lower.includes('analyze') || lower.includes('review') || lower.includes('check')) {
    return 'analyze';
  }
  if (lower.includes('explain') || lower.includes('understand') || lower.includes('how')) {
    return 'read';
  }

  return 'analyze'; // Default
}

/**
 * Display operation results
 */
function displayResults(result: any, task: string): void {
  if (result.modified && result.modified.length > 0) {
    console.log(chalk.green(`✨ ${result.modified.length} files updated:`));
    result.modified.forEach((file: any) => {
      console.log(chalk.gray(`   ${file.path}`));
    });
  }

  if (result.added && result.added.length > 0) {
    console.log(chalk.blue(`📝 ${result.added.length} files created:`));
    result.added.forEach((file: any) => {
      console.log(chalk.gray(`   ${file.path}`));
    });
  }

  if (result.tokens_used) {
    const cost = estimateCost(result.tokens_used);
    console.log(chalk.dim(`\n💰 Cost: $${cost.toFixed(4)} (${result.tokens_used.toLocaleString()} tokens)`));
  }

  console.log();
}

/**
 * Estimate cost from tokens
 */
function estimateCost(tokens: number): number {
  // Rough estimate: $0.002 per 1k tokens
  return (tokens / 1000) * 0.002;
}

/**
 * Start zero server
 */
async function startServer(options: any): Promise<void> {
  const spinner = ora('Starting zero server...').start();

  try {
    const binPath = join(__dirname, '../../bin/zero-server');

    if (!existsSync(binPath)) {
      spinner.fail('zero-server not found');
      console.log(chalk.yellow('\nMake sure semantic-mesh is properly installed'));
      process.exit(1);
    }

    if (options.daemon) {
      // Start as daemon
      execSync(`${binPath} --daemon --port ${options.port} &`, {
        stdio: 'ignore'
      });

      // Wait for server to be ready
      await new Promise(resolve => setTimeout(resolve, 2000));

      spinner.succeed('Zero server started in background');
      console.log(chalk.gray(`\nServer running on ws://localhost:${options.port}`));
      console.log(chalk.gray('Use "zero stop" to stop the server\n'));
    } else {
      spinner.info('Starting server in foreground...');
      execSync(`${binPath} --port ${options.port}`, {
        stdio: 'inherit'
      });
    }
  } catch (error: any) {
    spinner.fail('Failed to start server');
    console.error(chalk.red(error.message));
    process.exit(1);
  }
}

/**
 * Start server quietly (for auto-start)
 */
async function startServerQuiet(): Promise<void> {
  const binPath = join(__dirname, '../../bin/zero-server');

  if (!existsSync(binPath)) {
    throw new Error('zero-server not found');
  }

  execSync(`${binPath} --daemon --port 7331 &`, {
    stdio: 'ignore'
  });
}

/**
 * Stop zero server
 */
async function stopServer(): Promise<void> {
  const spinner = ora('Stopping zero server...').start();

  try {
    const pidFile = join(homedir(), '.zero', 'server.pid');

    if (!existsSync(pidFile)) {
      spinner.info('Server not running');
      return;
    }

    execSync(`kill $(cat ${pidFile})`, {
      stdio: 'ignore'
    });

    spinner.succeed('Zero server stopped');
  } catch (error: any) {
    spinner.fail('Failed to stop server');
    console.error(chalk.red(error.message));
    process.exit(1);
  }
}

/**
 * Check server status
 */
async function checkStatus(options: any): Promise<void> {
  const spinner = ora('Checking status...').start();

  try {
    const client = createZeroClient({ serverUrl: options.server });

    // Suppress unhandled error events
    client.on('error', () => {});

    await client.connect();

    const status = await client.getStatus();

    spinner.succeed('Server is running');

    console.log();
    console.log(boxen(
      chalk.cyan('Zero Server Status\n\n') +
      `${chalk.gray('Uptime:')} ${formatUptime(status.uptime)}\n` +
      `${chalk.gray('Rooms:')} ${status.rooms?.active || 0} active\n` +
      `${chalk.gray('Operations:')} ${status.operations?.total || 0} total\n` +
      `${chalk.gray('Memory:')} ${formatMemory(status.memory?.heapUsed || 0)}`,
      {
        padding: 1,
        margin: 1,
        borderStyle: 'round',
        borderColor: 'cyan'
      }
    ));

    client.disconnect();

  } catch (error: any) {
    spinner.fail('Server not responding');
    console.log(chalk.yellow('\nServer may not be running. Start it with: zero start'));
    process.exit(1);
  }
}

/**
 * Show memory and learning stats
 */
async function showMemory(options: any): Promise<void> {
  const spinner = ora('Fetching memory stats...').start();

  try {
    const client = createZeroClient({ serverUrl: options.server });

    // Suppress unhandled error events
    client.on('error', () => {});

    await client.connect();

    // Query real stats from events
    const [completedTasks, failedTasks, trainingExamples, constitutionEvents] = await Promise.all([
      client.query({ sql: `SELECT COUNT(*) as count FROM events WHERE type = 'task_completed'` }),
      client.query({ sql: `SELECT COUNT(*) as count FROM events WHERE type = 'task_failed'` }),
      client.query({ sql: `SELECT COUNT(*) as count FROM events WHERE type = 'training_example'` }),
      client.query({ sql: `SELECT COUNT(*) as count FROM events WHERE type = 'consolidation_event'` })
    ]);

    const completed = parseInt(completedTasks.rows[0]?.count || '0');
    const failed = parseInt(failedTasks.rows[0]?.count || '0');
    const total = completed + failed;
    const successRate = total > 0 ? ((completed / total) * 100).toFixed(1) : '0.0';

    spinner.succeed('Memory stats retrieved');

    console.log();

    if (!options.debug) {
      // Simple stats (default)
      console.log(boxen(
        chalk.magenta('🧠 Memory & Learning\n\n') +
        `${chalk.gray('Tasks completed:')} ${completed}\n` +
        `${chalk.gray('Success rate:')} ${successRate}%\n` +
        `${chalk.gray('Training examples:')} ${trainingExamples.rows[0]?.count || 0}\n` +
        `${chalk.gray('Consolidations:')} ${constitutionEvents.rows[0]?.count || 0}\n\n` +
        chalk.dim('Use --debug for detailed pattern analysis'),
        {
          padding: 1,
          margin: 1,
          borderStyle: 'round',
          borderColor: 'magenta'
        }
      ));
    } else {
      // Debug mode: detailed constitution patterns
      console.log(boxen(
        chalk.magenta('🧠 Memory & Learning (Debug Mode)\n'),
        {
          padding: 1,
          margin: 1,
          borderStyle: 'round',
          borderColor: 'magenta'
        }
      ));

      console.log(chalk.cyan('\n📊 Task Statistics:'));
      console.log(`  ${chalk.gray('Completed:')} ${completed}`);
      console.log(`  ${chalk.gray('Failed:')} ${failed}`);
      console.log(`  ${chalk.gray('Success Rate:')} ${successRate}%`);
      console.log(`  ${chalk.gray('Training Examples:')} ${trainingExamples.rows[0]?.count || 0}`);
      console.log(`  ${chalk.gray('Consolidations:')} ${constitutionEvents.rows[0]?.count || 0}`);

      // Try to load constitution from filesystem
      const constitutionPath = join(homedir(), '.zero', 'constitutions', 'current.json');
      try {
        if (existsSync(constitutionPath)) {
          const { readFileSync } = await import('fs');
          const constitutionData = JSON.parse(readFileSync(constitutionPath, 'utf8'));

          console.log(chalk.cyan('\n🧬 Constitution Patterns:'));
          const patterns = constitutionData.patterns || {};
          const patternEntries = Object.entries(patterns).sort((a: any, b: any) => b[1] - a[1]);

          if (patternEntries.length > 0) {
            patternEntries.slice(0, 10).forEach(([pattern, score]: [string, any]) => {
              const bar = '█'.repeat(Math.round(score * 20));
              console.log(`  ${chalk.gray(pattern.padEnd(30))} ${chalk.green(bar)} ${(score * 100).toFixed(1)}%`);
            });
            if (patternEntries.length > 10) {
              console.log(chalk.dim(`  ... and ${patternEntries.length - 10} more patterns`));
            }
          } else {
            console.log(chalk.dim('  No patterns learned yet'));
          }

          console.log(chalk.cyan('\n📈 Performance Metrics:'));
          const metrics = constitutionData.performance_metrics || {};
          console.log(`  ${chalk.gray('Total Tasks:')} ${metrics.tasks_completed || 0}`);
          console.log(`  ${chalk.gray('Avg Confidence:')} ${((metrics.avg_confidence || 0) * 100).toFixed(1)}%`);
          console.log(`  ${chalk.gray('Total Tokens:')} ${(metrics.total_tokens_used || 0).toLocaleString()}`);
          console.log(`  ${chalk.gray('Version:')} ${constitutionData.version || 1}`);
        } else {
          console.log(chalk.dim('\n  Constitution not yet initialized'));
        }
      } catch (error) {
        console.log(chalk.dim('\n  Could not load constitution details'));
      }
    }

    client.disconnect();

  } catch (error: any) {
    spinner.fail('Could not retrieve memory stats');
    console.error(chalk.red(error.message));
    process.exit(1);
  }
}

/**
 * Initialize configuration
 */
async function initConfig(options: any): Promise<void> {
  const spinner = ora('Initializing zero configuration...').start();

  try {
    const client = createZeroClient({ serverUrl: options.server });

    // Suppress unhandled error events
    client.on('error', () => {});

    if (await client.testConnection()) {
      spinner.succeed('Connected to server');
    } else {
      spinner.warn('Server not reachable (will auto-start when needed)');
    }

    client.saveConfig();

    console.log();
    console.log(boxen(
      chalk.green('✓ Zero configured successfully!\n\n') +
      `${chalk.gray('Server:')} ${options.server}\n` +
      `${chalk.gray('Config:')} ~/.zero/config.json\n\n` +
      chalk.cyan('Try it out:\n') +
      chalk.white('  zero "add error handling to auth.ts"'),
      {
        padding: 1,
        margin: 1,
        borderStyle: 'round',
        borderColor: 'green'
      }
    ));

  } catch (error: any) {
    spinner.fail('Initialization failed');
    console.error(chalk.red(error.message));
    process.exit(1);
  }
}

/**
 * Format uptime
 */
function formatUptime(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes}m`;
}

/**
 * Format memory
 */
function formatMemory(bytes: number): string {
  const mb = bytes / 1024 / 1024;
  return `${mb.toFixed(1)} MB`;
}

// Run if called directly
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(error => {
    console.error(chalk.red('Fatal error:'), error.message);
    process.exit(1);
  });
}
