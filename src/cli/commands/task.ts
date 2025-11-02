import { Logger } from '../components/logger.js';
import { createSpinner } from '../components/spinner.js';
import { TaskError, ValidationError } from '../utils/errors.js';
import { ConfigManager } from '../utils/config.js';
import { Mesh } from '../../core/mesh.js';
import { PGliteStorage } from '../../storage/pglite.js';
import { LocalEmbeddings } from '../../embeddings/local.js';
import { join } from 'path';

export interface TaskOptions {
  priority?: string | number;
  dataDir?: string;
  wait?: boolean;
  timeout?: string | number;
  parent?: string;
  verbose?: boolean;
  quiet?: boolean;
  json?: boolean;
  noColor?: boolean;
}

export async function taskCommand(
  description: string,
  options: TaskOptions,
  logger: Logger
): Promise<void> {
  if (!description || description.trim().length === 0) {
    throw new ValidationError('Task description cannot be empty', [
      'Provide a meaningful task description',
      'Example: mesh task "Translate document to Spanish"'
    ]);
  }

  const dataDir = options.dataDir || '.mesh';
  const priority = typeof options.priority === 'string'
    ? parseInt(options.priority, 10)
    : (options.priority || 5);
  const timeout = typeof options.timeout === 'string'
    ? parseInt(options.timeout, 10)
    : (options.timeout || 60000);

  if (priority < 1 || priority > 10) {
    throw new ValidationError('Priority must be between 1 and 10', [
      'Use lower numbers for higher priority',
      'Default priority is 5'
    ]);
  }

  const initSpinner = createSpinner({
    text: 'Connecting to mesh',
    silent: options.quiet || options.json
  }).start();

  let mesh: Mesh;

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
    throw new TaskError(
      'Could not connect to mesh',
      [
        'Ensure mesh is initialized with "mesh init"',
        'Check that mesh is running with "mesh start"',
        'Verify data directory path is correct'
      ]
    );
  }

  const submitSpinner = createSpinner({
    text: 'Submitting task',
    silent: options.quiet || options.json
  }).start();

  let taskId: string;

  try {
    const event = await mesh.emit({
      type: 'task_pending',
      payload: {
        description,
        priority,
        submittedAt: new Date().toISOString(),
        source: 'cli'
      },
      parent_id: options.parent
    });

    taskId = event;
    submitSpinner.succeed(`Task submitted: ${taskId}`);
  } catch (error) {
    submitSpinner.fail('Failed to submit task');
    throw new TaskError(
      'Could not submit task to mesh',
      [
        'Check mesh connectivity',
        'Verify database is accessible',
        'Ensure mesh is running',
        ...(options.verbose ? [] : ['Run with --verbose for more details'])
      ]
    );
  }

  const matchSpinner = createSpinner({
    text: 'Finding matching agents',
    silent: options.quiet || options.json
  }).start();

  try {
    await new Promise(resolve => setTimeout(resolve, 500));

    const result = await mesh.query(`
      SELECT COUNT(*) as count
      FROM agents
      WHERE last_heartbeat > NOW() - INTERVAL '30 seconds'
    `);

    const agentCount = result.rows[0]?.count || 0;
    matchSpinner.succeed(`${agentCount} active agent(s) available`);
  } catch (error) {
    matchSpinner.warn('Could not query agents');
  }

  if (options.wait) {
    const waitSpinner = createSpinner({
      text: 'Waiting for agent to claim task',
      silent: options.quiet || options.json
    }).start();

    const startTime = Date.now();
    let claimed = false;
    let completed = false;

    try {
      while (Date.now() - startTime < timeout) {
        const result = await mesh.query(`
          SELECT type, claimed_by, payload
          FROM events
          WHERE id = $1
          ORDER BY created_at DESC
          LIMIT 1
        `, [taskId]);

        if (result.rows.length > 0) {
          const event = result.rows[0];

          if (event.type === 'task_claimed' && !claimed) {
            claimed = true;
            waitSpinner.updateText('Task claimed, processing');
            waitSpinner.updateColor('yellow');
          }

          if (event.type === 'task_completed') {
            completed = true;
            waitSpinner.succeed(`Task completed by ${event.claimed_by}`);
            logger.newline();
            logger.info('Result:');
            logger.info(JSON.stringify(event.payload, null, 2));
            break;
          }

          if (event.type === 'task_failed') {
            waitSpinner.fail('Task failed');
            logger.error('Error:', event.payload);
            throw new TaskError('Task execution failed', [
              'Check agent logs for details',
              'Verify task description is clear',
              'Ensure agents have required capabilities'
            ]);
          }
        }

        await new Promise(resolve => setTimeout(resolve, 500));
      }

      if (!completed) {
        waitSpinner.warn('Task timeout - still pending');
        logger.warn(`Task is still running after ${timeout}ms`);
        logger.info('Use "mesh status" to check task status');
      }
    } catch (error) {
      waitSpinner.fail('Error waiting for task completion');
      throw error;
    }
  }

  logger.newline();
  logger.box(
    `Task submitted successfully!

Task ID: ${taskId}
Description: ${description}
Priority: ${priority}

${options.wait ? 'Task execution completed' : 'Use "mesh status" to monitor progress'}`,
    { title: 'Task Submitted', type: 'success' }
  );

  if (options.json) {
    console.log(JSON.stringify({
      success: true,
      task: {
        id: taskId,
        description,
        priority,
        waited: options.wait
      },
      timestamp: new Date().toISOString()
    }, null, 2));
  }
}
