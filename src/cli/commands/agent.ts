import { Logger } from '../components/logger.js';
import { createSpinner } from '../components/spinner.js';
import { AgentError, ValidationError } from '../utils/errors.js';
import { ConfigManager } from '../utils/config.js';
import { Mesh } from '../../core/mesh.js';
import { Agent } from '../../core/agent.js';
import { PGliteStorage } from '../../storage/pglite.js';
import { LocalEmbeddings } from '../../embeddings/local.js';
import { join } from 'path';
import { v4 as uuidv4 } from 'uuid';

export interface AgentOptions {
  name?: string;
  dataDir?: string;
  timeout?: string | number;
  verbose?: boolean;
  quiet?: boolean;
  json?: boolean;
  noColor?: boolean;
}

export async function agentCommand(
  capabilities: string,
  options: AgentOptions,
  logger: Logger
): Promise<void> {
  if (!capabilities || capabilities.trim().length === 0) {
    throw new ValidationError('Capabilities cannot be empty', [
      'Provide comma-separated capabilities',
      'Example: mesh agent "translate,summarize,analyze"'
    ]);
  }

  const capabilityList = capabilities.split(',').map(c => c.trim()).filter(Boolean);
  if (capabilityList.length === 0) {
    throw new ValidationError('No valid capabilities provided', [
      'Ensure capabilities are comma-separated',
      'Example: mesh agent "translate,summarize,analyze"'
    ]);
  }

  const dataDir = options.dataDir || '.mesh';
  const agentName = options.name || `agent-${uuidv4().substring(0, 8)}`;
  const timeout = typeof options.timeout === 'string'
    ? parseInt(options.timeout, 10)
    : (options.timeout || 30000);

  const initSpinner = createSpinner({
    text: 'Initializing mesh connection',
    silent: options.quiet || options.json
  }).start();

  let mesh: Mesh;
  let agent: Agent;

  try {
    const configPath = join(dataDir, 'config.json');
    const configManager = new ConfigManager(configPath);
    const config = await configManager.load();

    const dbPath = join(dataDir, 'data', 'mesh.db');
    const storage = new PGliteStorage(dbPath);
    const embeddings = new LocalEmbeddings();

    mesh = new Mesh(storage, embeddings, {
      dataDir: dbPath,
      embeddingDimensions: config.embeddings?.dimensions
    });

    await mesh.initialize();
    initSpinner.succeed('Connected to mesh');
  } catch (error) {
    initSpinner.fail('Failed to connect to mesh');
    throw new AgentError(
      'Could not connect to mesh',
      [
        'Ensure mesh is initialized with "mesh init"',
        'Check that mesh is running with "mesh start"',
        'Verify data directory path is correct'
      ]
    );
  }

  const registerSpinner = createSpinner({
    text: `Registering agent: ${agentName}`,
    silent: options.quiet || options.json
  }).start();

  try {
    agent = new Agent(mesh, capabilityList);
    await agent.register();
    registerSpinner.succeed(`Agent registered: ${agentName}`);
  } catch (error) {
    registerSpinner.fail('Failed to register agent');
    throw new AgentError(
      'Could not register agent',
      [
        'Check mesh connectivity',
        'Verify capabilities are valid',
        'Ensure database is accessible',
        ...(options.verbose ? [] : ['Run with --verbose for more details'])
      ]
    );
  }

  logger.newline();
  logger.box(
    `Agent registered successfully!

ID: ${agent.id}
Name: ${agentName}
Capabilities: ${capabilityList.join(', ')}
Timeout: ${timeout}ms

The agent is now ready to receive tasks that match its capabilities.
Tasks will be matched using semantic similarity.`,
    { title: 'Agent Ready', type: 'success' }
  );

  if (options.json) {
    console.log(JSON.stringify({
      success: true,
      agent: {
        id: agent.id,
        name: agentName,
        capabilities: capabilityList,
        timeout
      },
      timestamp: new Date().toISOString()
    }, null, 2));
  }

  logger.info('Agent is listening for matching tasks...');
  logger.info('Press Ctrl+C to stop');

  const subscription = await agent.subscribe({
    semantic: {
      threshold: 0.15
    }
  });

  let taskCount = 0;

  for await (const task of subscription) {
    taskCount++;
    logger.newline();
    logger.info(`Task received: ${task.id}`);
    logger.info(`Description: ${task.payload?.description || task.description || 'N/A'}`);
    logger.info(`Priority: ${task.payload?.priority || task.priority || 5}`);

    const claimSpinner = createSpinner({
      text: 'Claiming task',
      silent: options.quiet || options.json
    }).start();

    try {
      await agent.claim(task.id);
      claimSpinner.succeed('Task claimed');

      logger.info('Processing task...');
      await new Promise(resolve => setTimeout(resolve, 2000));

      await agent.complete(task.id, {
        result: 'Task completed successfully',
        processedBy: agentName
      });

      logger.success(`Task completed: ${task.id}`);
      logger.info(`Total tasks processed: ${taskCount}`);
    } catch (error) {
      claimSpinner.fail('Failed to claim task');
      logger.warn('Task may have been claimed by another agent');
    }
  }

  process.on('SIGINT', async () => {
    logger.newline();
    logger.info('Shutting down agent...');
    logger.info(`Total tasks processed: ${taskCount}`);
    process.exit(0);
  });
}
