import { mkdir, writeFile, access } from 'fs/promises';
import { join } from 'path';
import inquirer from 'inquirer';
import { Logger } from '../components/logger.js';
import { createSpinner } from '../components/spinner.js';
import { InitializationError } from '../utils/errors.js';
import { ConfigManager, MeshConfig } from '../utils/config.js';

export interface InitOptions {
  force?: boolean;
  dataDir?: string;
  port?: string | number;
  host?: string;
  verbose?: boolean;
  quiet?: boolean;
  json?: boolean;
  noColor?: boolean;
}

export async function initCommand(options: InitOptions, logger: Logger): Promise<void> {
  const dataDir = options.dataDir || '.mesh';
  const configPath = join(dataDir, 'config.json');

  logger.gradient(`
╔═══════════════════════════════════════════╗
║   Semantic Mesh Initialization            ║
║   Temporal Hypergraph Substrate           ║
╚═══════════════════════════════════════════╝
  `);

  try {
    await access(dataDir);
    const exists = true;

    if (exists && !options.force) {
      const { shouldContinue } = await inquirer.prompt([
        {
          type: 'confirm',
          name: 'shouldContinue',
          message: 'Mesh already exists. Reinitialize?',
          default: false
        }
      ]);

      if (!shouldContinue) {
        logger.info('Initialization cancelled');
        return;
      }
    }
  } catch {
    // Directory doesn't exist, continue
  }

  const spinner = createSpinner({
    text: 'Creating mesh directory structure',
    silent: options.quiet || options.json
  }).start();

  try {
    await mkdir(dataDir, { recursive: true });
    await mkdir(join(dataDir, 'data'), { recursive: true });
    await mkdir(join(dataDir, 'logs'), { recursive: true });
    spinner.succeed('Directory structure created');
  } catch (error) {
    spinner.fail('Failed to create directories');
    throw new InitializationError(
      'Could not create mesh directory structure',
      [
        'Check directory permissions',
        'Ensure you have write access to the current directory'
      ]
    );
  }

  const config: Partial<MeshConfig> = {
    dataDir,
    port: typeof options.port === 'string' ? parseInt(options.port, 10) : options.port,
    host: options.host
  };

  if (!options.quiet && !options.json) {
    const answers = await inquirer.prompt([
      {
        type: 'input',
        name: 'port',
        message: 'Server port:',
        default: config.port || 3000,
        validate: (input: string) => {
          const port = parseInt(input, 10);
          return (port > 0 && port < 65536) || 'Port must be between 1 and 65535';
        }
      },
      {
        type: 'input',
        name: 'host',
        message: 'Server host:',
        default: config.host || 'localhost'
      },
      {
        type: 'list',
        name: 'logLevel',
        message: 'Log level:',
        choices: ['debug', 'info', 'warn', 'error'],
        default: 'info'
      },
      {
        type: 'confirm',
        name: 'fallbackToHash',
        message: 'Enable hash-based embedding fallback?',
        default: true
      }
    ]);

    config.port = parseInt(answers.port, 10);
    config.host = answers.host;
    config.logLevel = answers.logLevel;
    if (!config.embeddings) config.embeddings = {};
    config.embeddings.fallbackToHash = answers.fallbackToHash;
  }

  const configSpinner = createSpinner({
    text: 'Writing configuration',
    silent: options.quiet || options.json
  }).start();

  try {
    const configManager = new ConfigManager(configPath);
    await configManager.save(config);
    configSpinner.succeed('Configuration saved');
  } catch (error) {
    configSpinner.fail('Failed to save configuration');
    throw new InitializationError(
      'Could not write configuration file',
      ['Check file permissions', 'Ensure disk space is available']
    );
  }

  const gitignoreSpinner = createSpinner({
    text: 'Creating .gitignore',
    silent: options.quiet || options.json
  }).start();

  try {
    const gitignoreContent = `# Semantic Mesh
.mesh/data/
.mesh/logs/
*.log
*.db
*.db-shm
*.db-wal
node_modules/
`;
    await writeFile(join(dataDir, '.gitignore'), gitignoreContent, 'utf-8');
    gitignoreSpinner.succeed('.gitignore created');
  } catch (error) {
    gitignoreSpinner.warn('.gitignore creation skipped');
  }

  logger.newline();
  logger.box(
    `Mesh initialized successfully!

Location: ${dataDir}
Port: ${config.port}
Host: ${config.host}

Next steps:
  mesh start     - Start the mesh server
  mesh agent     - Register an agent
  mesh task      - Submit a task
  mesh status    - View mesh status`,
    { title: 'Success', type: 'success' }
  );

  if (options.json) {
    console.log(JSON.stringify({
      success: true,
      dataDir,
      config,
      timestamp: new Date().toISOString()
    }, null, 2));
  }
}
