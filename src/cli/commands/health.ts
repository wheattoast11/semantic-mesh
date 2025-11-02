import { Logger } from '../components/logger.js';
import { createSpinner } from '../components/spinner.js';
import { InitializationError } from '../utils/errors.js';
import { ConfigManager } from '../utils/config.js';
import { Mesh } from '../../core/mesh.js';
import { PGliteStorage } from '../../storage/pglite.js';
import { LocalEmbeddings } from '../../embeddings/local.js';
import { join } from 'path';
import chalk from 'chalk';

export interface HealthOptions {
  dataDir?: string;
  detailed?: boolean;
  verbose?: boolean;
  quiet?: boolean;
  json?: boolean;
  noColor?: boolean;
}

interface HealthCheck {
  name: string;
  status: 'healthy' | 'degraded' | 'unhealthy';
  message: string;
  details?: any;
}

export async function healthCommand(options: HealthOptions, logger: Logger): Promise<void> {
  const dataDir = options.dataDir || '.mesh';
  const checks: HealthCheck[] = [];

  const initSpinner = createSpinner({
    text: 'Running health checks',
    silent: options.quiet || options.json
  }).start();

  let mesh: Mesh;
  let overallHealthy = true;

  try {
    const configPath = join(dataDir, 'config.json');
    const configManager = new ConfigManager(configPath);
    await configManager.load();

    checks.push({
      name: 'Configuration',
      status: 'healthy',
      message: 'Configuration file loaded successfully'
    });

    const dbPath = join(dataDir, 'data', 'mesh.db');
    const storage = new PGliteStorage(dbPath);
    const embeddings = new LocalEmbeddings();

    mesh = new Mesh(storage, embeddings, { dataDir: dbPath });
    await mesh.initialize();

    checks.push({
      name: 'Database',
      status: 'healthy',
      message: 'Database connection established'
    });
  } catch (error) {
    overallHealthy = false;
    checks.push({
      name: 'Initialization',
      status: 'unhealthy',
      message: error instanceof Error ? error.message : 'Failed to initialize',
      details: options.detailed ? error : undefined
    });
    initSpinner.fail('Health checks failed');

    if (options.json) {
      console.log(JSON.stringify({
        healthy: false,
        checks,
        timestamp: new Date().toISOString()
      }, null, 2));
      process.exit(1);
    }

    logger.error('Mesh is unhealthy');
    logger.table(checks.map(c => ({
      check: c.name,
      status: c.status,
      message: c.message
    })), ['check', 'status', 'message']);
    process.exit(1);
  }

  try {
    const state = await mesh.getSystemState();

    if (state.active_agents === 0) {
      checks.push({
        name: 'Agents',
        status: 'degraded',
        message: 'No active agents available',
        details: { activeAgents: 0 }
      });
      overallHealthy = false;
    } else {
      checks.push({
        name: 'Agents',
        status: 'healthy',
        message: `${state.active_agents} active agent(s)`,
        details: options.detailed ? { activeAgents: state.active_agents } : undefined
      });
    }

    if (state.failed_tasks > state.completed_tasks * 0.2 && state.completed_tasks > 0) {
      checks.push({
        name: 'Task Success Rate',
        status: 'degraded',
        message: `High failure rate: ${state.failed_tasks} failed / ${state.completed_tasks} completed`,
        details: options.detailed ? { failedTasks: state.failed_tasks, completedTasks: state.completed_tasks } : undefined
      });
      overallHealthy = false;
    } else {
      checks.push({
        name: 'Task Success Rate',
        status: 'healthy',
        message: 'Task success rate is acceptable',
        details: options.detailed ? { failedTasks: state.failed_tasks, completedTasks: state.completed_tasks } : undefined
      });
    }

    if (state.unclaimed_tasks > 100) {
      checks.push({
        name: 'Task Queue',
        status: 'degraded',
        message: `Large task backlog: ${state.unclaimed_tasks} pending`,
        details: options.detailed ? { pendingTasks: state.unclaimed_tasks } : undefined
      });
      overallHealthy = false;
    } else {
      checks.push({
        name: 'Task Queue',
        status: 'healthy',
        message: `${state.unclaimed_tasks} pending task(s)`,
        details: options.detailed ? { pendingTasks: state.unclaimed_tasks } : undefined
      });
    }

    const potential = await mesh.getSystemPotential();

    if (potential.health_score < 0.5) {
      checks.push({
        name: 'System Health',
        status: 'degraded',
        message: `Low health score: ${potential.health_score.toFixed(2)}`,
        details: options.detailed ? potential : undefined
      });
      overallHealthy = false;
    } else {
      checks.push({
        name: 'System Health',
        status: 'healthy',
        message: `Health score: ${potential.health_score.toFixed(2)}`,
        details: options.detailed ? potential : undefined
      });
    }

    const vectorResult = await mesh.query(`
      SELECT COUNT(*) as count
      FROM events
      WHERE embedding IS NOT NULL
    `);

    const vectorCount = parseInt(vectorResult.rows[0]?.count || '0', 10);

    if (vectorCount === 0) {
      checks.push({
        name: 'Embeddings',
        status: 'degraded',
        message: 'No embeddings found in database',
        details: { embeddingsCount: 0 }
      });
      overallHealthy = false;
    } else {
      checks.push({
        name: 'Embeddings',
        status: 'healthy',
        message: `${vectorCount} embedding(s) generated`,
        details: options.detailed ? { embeddingsCount: vectorCount } : undefined
      });
    }

    initSpinner.succeed('Health checks completed');
  } catch (error) {
    initSpinner.fail('Health checks failed');
    overallHealthy = false;
    checks.push({
      name: 'System State',
      status: 'unhealthy',
      message: 'Failed to retrieve system state',
      details: options.detailed ? error : undefined
    });
  }

  if (options.json) {
    console.log(JSON.stringify({
      healthy: overallHealthy,
      checks,
      timestamp: new Date().toISOString()
    }, null, 2));
    process.exit(overallHealthy ? 0 : 1);
  }

  logger.newline();

  const statusIcon = overallHealthy ? chalk.green('✔') : chalk.yellow('⚠');
  const statusText = overallHealthy ? chalk.green.bold('HEALTHY') : chalk.yellow.bold('DEGRADED');

  logger.box(
    `Overall Status: ${statusIcon} ${statusText}

${checks.map(c => {
  const icon = c.status === 'healthy' ? chalk.green('✔') :
               c.status === 'degraded' ? chalk.yellow('⚠') :
               chalk.red('✖');
  return `${icon} ${c.name}: ${c.message}`;
}).join('\n')}`,
    {
      title: 'Health Check Results',
      type: overallHealthy ? 'success' : 'warn'
    }
  );

  if (options.detailed) {
    logger.newline();
    logger.info(chalk.bold('Detailed Information'));
    for (const check of checks) {
      if (check.details) {
        logger.info(`\n${check.name}:`);
        logger.info(JSON.stringify(check.details, null, 2));
      }
    }
  }

  if (!overallHealthy) {
    logger.newline();
    logger.warn('Some health checks are not optimal');
    logger.info('Suggestions:');

    const degradedChecks = checks.filter(c => c.status !== 'healthy');
    for (const check of degradedChecks) {
      if (check.name === 'Agents') {
        logger.info('  - Start agents with: mesh agent <capabilities>');
      }
      if (check.name === 'Task Queue') {
        logger.info('  - Scale up agents to handle pending tasks');
      }
      if (check.name === 'System Capacity') {
        logger.info('  - Add more agents to increase capacity');
      }
      if (check.name === 'Embeddings') {
        logger.info('  - Check embedding service configuration');
      }
    }
  }

  process.exit(overallHealthy ? 0 : 1);
}
