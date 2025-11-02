#!/usr/bin/env node

import { Command } from 'commander';
import { createLogger, LoggerOptions } from './components/logger.js';
import { handleError } from './utils/errors.js';
import { initCommand } from './commands/init.js';
import { createCommand } from './commands/create.js';
import { startCommand } from './commands/start.js';
import { agentCommand } from './commands/agent.js';
import { taskCommand } from './commands/task.js';
import { statusCommand } from './commands/status.js';
import { monitorCommand } from './commands/monitor.js';
import { healthCommand } from './commands/health.js';

const VERSION = '0.1.0';

export async function main(): Promise<void> {
  const program = new Command();

  program
    .name('mesh')
    .description('Semantic Mesh - Temporal semantic hypergraph substrate for multi-agent coordination')
    .version(VERSION)
    .option('-v, --verbose', 'Enable verbose logging')
    .option('-q, --quiet', 'Suppress non-essential output')
    .option('--json', 'Output in JSON format')
    .option('--no-color', 'Disable color output');

  program
    .command('create [project-name]')
    .description('🪄 Create a new semantic mesh project with magic API')
    .option('-t, --template <name>', 'Template (basic, code-review, research-team, custom)')
    .action(async (projectName, options) => {
      const logger = createLogger(getLoggerOptions(program));
      try {
        await createCommand({ name: projectName, ...options, ...getLoggerOptions(program) }, logger);
      } catch (error) {
        handleError(error as Error, logger, program.opts().verbose);
      }
    });

  program
    .command('init')
    .description('Initialize a new semantic mesh')
    .option('-f, --force', 'Force reinitialization if mesh already exists')
    .option('-d, --data-dir <path>', 'Data directory path', '.mesh')
    .option('--port <number>', 'Server port', '3000')
    .option('--host <host>', 'Server host', 'localhost')
    .action(async (options) => {
      const logger = createLogger(getLoggerOptions(program));
      try {
        await initCommand({ ...options, ...getLoggerOptions(program) }, logger);
      } catch (error) {
        handleError(error as Error, logger, program.opts().verbose);
      }
    });

  program
    .command('start')
    .description('Start the mesh server')
    .option('-d, --data-dir <path>', 'Data directory path')
    .option('-p, --port <number>', 'Server port')
    .option('-h, --host <host>', 'Server host')
    .option('--daemon', 'Run as daemon process')
    .action(async (options) => {
      const logger = createLogger(getLoggerOptions(program));
      try {
        await startCommand({ ...options, ...getLoggerOptions(program) }, logger);
      } catch (error) {
        handleError(error as Error, logger, program.opts().verbose);
      }
    });

  program
    .command('agent')
    .description('Register a new agent with capabilities')
    .argument('<capabilities>', 'Agent capabilities (comma-separated)')
    .option('-n, --name <name>', 'Agent name')
    .option('-d, --data-dir <path>', 'Data directory path')
    .option('-t, --timeout <ms>', 'Task timeout in milliseconds', '30000')
    .action(async (capabilities, options) => {
      const logger = createLogger(getLoggerOptions(program));
      try {
        await agentCommand(capabilities, { ...options, ...getLoggerOptions(program) }, logger);
      } catch (error) {
        handleError(error as Error, logger, program.opts().verbose);
      }
    });

  program
    .command('task')
    .description('Submit a new task to the mesh')
    .argument('<description>', 'Task description')
    .option('-p, --priority <number>', 'Task priority', '5')
    .option('-d, --data-dir <path>', 'Data directory path')
    .option('-w, --wait', 'Wait for task completion')
    .option('--timeout <ms>', 'Wait timeout in milliseconds', '60000')
    .option('--parent <id>', 'Parent task ID for hierarchical tasks')
    .action(async (description, options) => {
      const logger = createLogger(getLoggerOptions(program));
      try {
        await taskCommand(description, { ...options, ...getLoggerOptions(program) }, logger);
      } catch (error) {
        handleError(error as Error, logger, program.opts().verbose);
      }
    });

  program
    .command('status')
    .description('Show current mesh status')
    .option('-d, --data-dir <path>', 'Data directory path')
    .option('-w, --watch', 'Watch for changes')
    .option('-r, --refresh <seconds>', 'Refresh interval in seconds', '5')
    .action(async (options) => {
      const logger = createLogger(getLoggerOptions(program));
      try {
        await statusCommand({ ...options, ...getLoggerOptions(program) }, logger);
      } catch (error) {
        handleError(error as Error, logger, program.opts().verbose);
      }
    });

  program
    .command('monitor')
    .description('Live monitoring dashboard')
    .option('-d, --data-dir <path>', 'Data directory path')
    .option('-r, --refresh <seconds>', 'Refresh interval in seconds', '2')
    .action(async (options) => {
      const logger = createLogger(getLoggerOptions(program));
      try {
        await monitorCommand({ ...options, ...getLoggerOptions(program) }, logger);
      } catch (error) {
        handleError(error as Error, logger, program.opts().verbose);
      }
    });

  program
    .command('health')
    .description('Check mesh health')
    .option('-d, --data-dir <path>', 'Data directory path')
    .option('--detailed', 'Show detailed health information')
    .action(async (options) => {
      const logger = createLogger(getLoggerOptions(program));
      try {
        await healthCommand({ ...options, ...getLoggerOptions(program) }, logger);
      } catch (error) {
        handleError(error as Error, logger, program.opts().verbose);
      }
    });

  await program.parseAsync(process.argv);
}

function getLoggerOptions(program: Command): LoggerOptions {
  const opts = program.opts();
  return {
    verbose: opts.verbose,
    quiet: opts.quiet,
    json: opts.json,
    noColor: opts.color === false
  };
}

// Run if invoked directly
const isMainModule = process.argv[1] && (
  process.argv[1].endsWith('/cli.js') ||
  process.argv[1].endsWith('/cli.ts') ||
  process.argv[1].includes('mesh')
);

if (isMainModule) {
  main().catch((error) => {
    console.error('Fatal error:', error);
    process.exit(1);
  });
}
