import { Logger } from '../components/logger.js';
import { createSpinner } from '../components/spinner.js';
import { InitializationError } from '../utils/errors.js';
import { ConfigManager } from '../utils/config.js';
import { Mesh } from '../../core/mesh.js';
import { PGliteStorage } from '../../storage/pglite.js';
import { LocalEmbeddings } from '../../embeddings/local.js';
import { join } from 'path';

export interface StartOptions {
  dataDir?: string;
  port?: string | number;
  host?: string;
  daemon?: boolean;
  verbose?: boolean;
  quiet?: boolean;
  json?: boolean;
  noColor?: boolean;
}

export async function startCommand(options: StartOptions, logger: Logger): Promise<void> {
  const dataDir = options.dataDir || '.mesh';
  const configPath = join(dataDir, 'config.json');

  logger.gradient(`
╔═══════════════════════════════════════════╗
║   Starting Semantic Mesh                  ║
╚═══════════════════════════════════════════╝
  `);

  const configSpinner = createSpinner({
    text: 'Loading configuration',
    silent: options.quiet || options.json
  }).start();

  let config;
  try {
    const configManager = new ConfigManager(configPath);
    config = await configManager.load();

    if (options.port) {
      config.port = typeof options.port === 'string' ? parseInt(options.port, 10) : options.port;
    }
    if (options.host) {
      config.host = options.host;
    }

    configSpinner.succeed('Configuration loaded');
  } catch (error) {
    configSpinner.fail('Failed to load configuration');
    throw new InitializationError(
      'Could not load mesh configuration',
      [
        'Run "mesh init" first to initialize the mesh',
        'Check that .mesh/config.json exists',
        'Verify file permissions'
      ]
    );
  }

  const initSpinner = createSpinner({
    text: 'Initializing mesh substrate',
    silent: options.quiet || options.json
  }).start();

  let mesh: Mesh;
  try {
    const dbPath = join(dataDir, 'data', 'mesh.db');
    const storage = new PGliteStorage(dbPath);
    const embeddings = new LocalEmbeddings();

    mesh = new Mesh(storage, embeddings, {
      dataDir: dbPath,
      embeddingDimensions: config.embeddings?.dimensions,
      semanticThreshold: 0.15
    });

    await mesh.initialize();
    initSpinner.succeed('Mesh initialized');
  } catch (error) {
    initSpinner.fail('Failed to initialize mesh');
    throw new InitializationError(
      'Could not initialize mesh substrate',
      [
        'Check that PGlite dependencies are installed',
        'Verify database file permissions',
        'Try reinitializing with "mesh init --force"',
        ...(options.verbose ? [] : ['Run with --verbose for more details'])
      ]
    );
  }

  const healthSpinner = createSpinner({
    text: 'Checking system health',
    silent: options.quiet || options.json
  }).start();

  try {
    const state = await mesh.getSystemState();
    healthSpinner.succeed(`System healthy - ${state.active_agents} agents, ${state.unclaimed_tasks} pending tasks`);
  } catch (error) {
    healthSpinner.warn('Could not retrieve system state');
  }

  logger.newline();
  logger.box(
    `Mesh is running!

Status:
  Data Directory: ${dataDir}
  Host: ${config.host}:${config.port}
  Log Level: ${config.logLevel}

Commands:
  mesh agent <capabilities>  - Register agent
  mesh task <description>    - Submit task
  mesh status                - View status
  mesh monitor               - Live monitoring

Press Ctrl+C to stop`,
    { title: 'Mesh Server', type: 'success' }
  );

  if (options.json) {
    console.log(JSON.stringify({
      success: true,
      status: 'running',
      config,
      timestamp: new Date().toISOString()
    }, null, 2));
  }

  if (!options.daemon) {
    logger.info('Server running in foreground mode. Press Ctrl+C to stop.');

    process.on('SIGINT', async () => {
      logger.newline();
      logger.info('Shutting down mesh...');
      process.exit(0);
    });

    process.on('SIGTERM', async () => {
      logger.newline();
      logger.info('Shutting down mesh...');
      process.exit(0);
    });

    await new Promise(() => {});
  } else {
    logger.info('Server started in daemon mode');
  }
}
