import { Logger } from '../components/logger.js';
import { createSpinner } from '../components/spinner.js';
import { InitializationError } from '../utils/errors.js';
import { ConfigManager } from '../utils/config.js';
import { Mesh } from '../../core/mesh.js';
import { PGliteStorage } from '../../storage/pglite.js';
import { LocalEmbeddings } from '../../embeddings/local.js';
import { join } from 'path';
import chalk from 'chalk';
import boxen from 'boxen';

export interface MonitorOptions {
  dataDir?: string;
  refresh?: string | number;
  verbose?: boolean;
  quiet?: boolean;
  json?: boolean;
  noColor?: boolean;
}

interface MonitorData {
  activeAgents: number;
  pendingTasks: number;
  inProgressTasks: number;
  completedTasks: number;
  failedTasks: number;
  healthScore: number;
  avgCompletionTime: number | null;
  recentActivity: Array<{ type: string; count: number; }>;
}

export async function monitorCommand(options: MonitorOptions, logger: Logger): Promise<void> {
  const dataDir = options.dataDir || '.mesh';
  const refreshInterval = typeof options.refresh === 'string'
    ? parseInt(options.refresh, 10) * 1000
    : (typeof options.refresh === 'number' ? options.refresh * 1000 : 2000);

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
        'Check that mesh is running',
        'Verify data directory path'
      ]
    );
  }

  async function getMonitorData(): Promise<MonitorData> {
    const state = await mesh.getSystemState();
    const potential = await mesh.getSystemPotential();

    const activityResult = await mesh.query(`
      SELECT type, COUNT(*) as count
      FROM events
      WHERE created_at > NOW() - INTERVAL '1 hour'
      GROUP BY type
      ORDER BY count DESC
      LIMIT 5
    `);

    return {
      activeAgents: state.active_agents,
      pendingTasks: state.unclaimed_tasks,
      inProgressTasks: state.in_progress_tasks,
      completedTasks: state.completed_tasks,
      failedTasks: state.failed_tasks,
      healthScore: potential.health_score,
      avgCompletionTime: state.avg_completion_time,
      recentActivity: activityResult.rows.map((row: any) => ({
        type: row.type,
        count: parseInt(row.count, 10)
      }))
    };
  }

  function createDashboard(data: MonitorData): string {
    const healthStatus = data.activeAgents > 0 ? chalk.green('● HEALTHY') : chalk.red('● NO AGENTS');
    const healthColor = data.healthScore > 0.8 ? chalk.green :
                        data.healthScore > 0.5 ? chalk.yellow :
                        chalk.red;

    const dashboard = `
${chalk.bold.cyan('SEMANTIC MESH - LIVE DASHBOARD')}
${chalk.gray('─'.repeat(60))}

${chalk.bold('System Health:')} ${healthStatus}
${chalk.bold('Uptime:')} ${chalk.gray(process.uptime().toFixed(0))}s

${chalk.gray('─'.repeat(60))}

${chalk.bold('Active Metrics')}
  ${chalk.cyan('●')} Active Agents:     ${chalk.bold.white(data.activeAgents)}
  ${chalk.yellow('●')} Pending Tasks:     ${chalk.bold.white(data.pendingTasks)}
  ${chalk.yellow('●')} In Progress:       ${chalk.bold.white(data.inProgressTasks)}
  ${chalk.green('●')} Completed:         ${chalk.bold.white(data.completedTasks)}
  ${data.failedTasks > 0 ? chalk.red('●') : chalk.green('●')} Failed:            ${chalk.bold.white(data.failedTasks)}

${chalk.gray('─'.repeat(60))}

${chalk.bold('Performance')}
  Health Score:      ${healthColor(data.healthScore.toFixed(2))}
  Avg Completion:    ${data.avgCompletionTime ? chalk.white(data.avgCompletionTime.toFixed(2) + 's') : chalk.gray('N/A')}

${chalk.gray('─'.repeat(60))}

${chalk.bold('Recent Activity (Last Hour)')}
${data.recentActivity.length > 0
  ? data.recentActivity.map(a =>
      `  ${chalk.cyan('●')} ${a.type.padEnd(20)} ${chalk.white(a.count)}`
    ).join('\n')
  : chalk.gray('  No recent activity')
}

${chalk.gray('─'.repeat(60))}
${chalk.gray(`Updated: ${new Date().toLocaleTimeString()} | Refresh: ${refreshInterval / 1000}s`)}
${chalk.gray('Press Ctrl+C to exit')}
    `;

    return dashboard.trim();
  }

  if (options.json) {
    const interval = setInterval(async () => {
      try {
        const data = await getMonitorData();
        console.log(JSON.stringify({
          ...data,
          timestamp: new Date().toISOString()
        }, null, 2));
      } catch (error) {
        console.error(JSON.stringify({
          error: 'Failed to retrieve data',
          message: error instanceof Error ? error.message : 'Unknown error',
          timestamp: new Date().toISOString()
        }, null, 2));
      }
    }, refreshInterval);

    process.on('SIGINT', () => {
      clearInterval(interval);
      process.exit(0);
    });

    await new Promise(() => {});
  } else {
    console.clear();
    logger.gradient(`
╔═══════════════════════════════════════════╗
║   Starting Live Monitor                   ║
╚═══════════════════════════════════════════╝
    `);

    await new Promise(resolve => setTimeout(resolve, 1000));

    const interval = setInterval(async () => {
      try {
        const data = await getMonitorData();
        console.clear();
        console.log(createDashboard(data));
      } catch (error) {
        console.clear();
        logger.error('Failed to retrieve monitoring data');
        logger.info('Will retry...');
      }
    }, refreshInterval);

    const data = await getMonitorData();
    console.clear();
    console.log(createDashboard(data));

    process.on('SIGINT', () => {
      clearInterval(interval);
      console.clear();
      logger.success('Monitor stopped');
      process.exit(0);
    });

    await new Promise(() => {});
  }
}
