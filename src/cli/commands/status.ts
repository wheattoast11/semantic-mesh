import { Logger } from '../components/logger.js';
import { createSpinner } from '../components/spinner.js';
import { InitializationError } from '../utils/errors.js';
import { ConfigManager } from '../utils/config.js';
import { Mesh } from '../../core/mesh.js';
import { PGliteStorage } from '../../storage/pglite.js';
import { LocalEmbeddings } from '../../embeddings/local.js';
import { join } from 'path';
import chalk from 'chalk';

export interface StatusOptions {
  dataDir?: string;
  watch?: boolean;
  refresh?: string | number;
  verbose?: boolean;
  quiet?: boolean;
  json?: boolean;
  noColor?: boolean;
}

export async function statusCommand(options: StatusOptions, logger: Logger): Promise<void> {
  const dataDir = options.dataDir || '.mesh';
  const refreshInterval = typeof options.refresh === 'string'
    ? parseInt(options.refresh, 10) * 1000
    : (typeof options.refresh === 'number' ? options.refresh * 1000 : 5000);

  const initSpinner = createSpinner({
    text: 'Connecting to mesh',
    silent: options.quiet || options.json
  }).start();

  let mesh: Mesh;

  try {
    const configPath = join(dataDir, 'config.json');
    const configManager = new ConfigManager(configPath);
    await configManager.load();

    const dbPath = join(dataDir, 'data', 'mesh.db');
    const storage = new PGliteStorage(dbPath);
    const embeddings = new LocalEmbeddings();

    mesh = new Mesh(storage, embeddings, { dataDir: dbPath });
    await mesh.initialize();
    initSpinner.succeed('Connected to mesh');
  } catch (error) {
    initSpinner.fail('Failed to connect to mesh');
    throw new InitializationError(
      'Could not connect to mesh',
      [
        'Ensure mesh is initialized with "mesh init"',
        'Check that data directory exists',
        'Verify file permissions'
      ]
    );
  }

  async function displayStatus(): Promise<void> {
    try {
      const state = await mesh.getSystemState();
      const potential = await mesh.getSystemPotential();

      if (options.json) {
        console.log(JSON.stringify({
          state,
          potential,
          timestamp: new Date().toISOString()
        }, null, 2));
        return;
      }

      if (!options.quiet) {
        console.clear();
        logger.gradient(`
╔═══════════════════════════════════════════╗
║   Semantic Mesh Status                    ║
╚═══════════════════════════════════════════╝
        `);
      }

      logger.newline();
      logger.info(chalk.bold('System State'));
      logger.table([
        {
          metric: 'Active Agents',
          value: state.active_agents,
          status: state.active_agents > 0 ? chalk.green('●') : chalk.red('●')
        },
        {
          metric: 'Pending Tasks',
          value: state.unclaimed_tasks,
          status: state.unclaimed_tasks === 0 ? chalk.green('●') : chalk.yellow('●')
        },
        {
          metric: 'In Progress Tasks',
          value: state.in_progress_tasks,
          status: chalk.yellow('●')
        },
        {
          metric: 'Completed Tasks',
          value: state.completed_tasks,
          status: chalk.green('●')
        },
        {
          metric: 'Failed Tasks',
          value: state.failed_tasks,
          status: state.failed_tasks > 0 ? chalk.red('●') : chalk.green('●')
        }
      ], ['status', 'metric', 'value']);

      logger.newline();
      logger.info(chalk.bold('System Potential'));
      logger.table([
        {
          metric: 'Unclaimed Tasks',
          value: potential.unclaimed_tasks,
          unit: 'tasks'
        },
        {
          metric: 'Stale Tasks',
          value: potential.stale_tasks,
          unit: 'tasks'
        },
        {
          metric: 'Age Pressure',
          value: potential.age_pressure.toFixed(2),
          unit: ''
        },
        {
          metric: 'Health Score',
          value: potential.health_score.toFixed(2),
          unit: ''
        },
        {
          metric: 'Avg Completion Time',
          value: state.avg_completion_time ? `${state.avg_completion_time.toFixed(2)}s` : 'N/A',
          unit: ''
        }
      ], ['metric', 'value', 'unit']);

      if (options.verbose) {
        try {
          const eventsResult = await mesh.query(`
            SELECT created_at, type, claimed_by, id
            FROM events
            ORDER BY created_at DESC
            LIMIT 10
          `);

          if (eventsResult.rows.length > 0) {
            logger.newline();
            logger.info(chalk.bold('Recent Events'));
            logger.table(
              eventsResult.rows.map((event: any) => ({
                time: new Date(event.created_at).toLocaleTimeString(),
                type: event.type,
                agent: event.claimed_by?.substring(0, 8) || 'N/A',
                id: event.id.substring(0, 8)
              })),
              ['time', 'type', 'agent', 'id']
            );
          }
        } catch (error) {
          // Ignore errors in verbose section
        }
      }

      const healthStatus = state.active_agents > 0 ? 'HEALTHY' : 'NO AGENTS';
      const healthColor = state.active_agents > 0 ? chalk.green : chalk.red;
      logger.newline();
      logger.info(`Health: ${healthColor(healthStatus)}`);

      if (options.watch) {
        logger.newline();
        logger.info(chalk.gray(`Refreshing every ${refreshInterval / 1000}s... (Press Ctrl+C to stop)`));
      }
    } catch (error) {
      logger.error('Failed to retrieve status', error);
      if (options.watch) {
        logger.info('Will retry...');
      }
    }
  }

  await displayStatus();

  if (options.watch) {
    const interval = setInterval(async () => {
      await displayStatus();
    }, refreshInterval);

    process.on('SIGINT', () => {
      clearInterval(interval);
      logger.newline();
      logger.info('Stopped monitoring');
      process.exit(0);
    });

    await new Promise(() => {});
  }
}
