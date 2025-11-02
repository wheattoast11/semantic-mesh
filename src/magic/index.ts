/**
 * 🪄 Magic API Layer - Noob-friendly decorators and utilities
 *
 * Makes semantic-mesh feel like Linear/Vercel - dead simple by default,
 * powerful when needed.
 *
 * Includes magic moments system for delightful user experiences:
 * - Auto-optimization notifications
 * - Proactive skill suggestions
 * - Performance insights
 * - Learning feedback
 * - Error recovery
 *
 * @example
 * ```typescript
 * import { agent, task, watch, mesh, magic } from '@terminals-tech/semantic-mesh/magic';
 *
 * // Initialize magic moments
 * magic.initialize();
 * magic.on('notification', (notification) => {
 *   console.log(notification.title, notification.message);
 * });
 *
 * @agent({ capabilities: ['coding', 'debugging'] })
 * async function codingAgent() {
 *   for await (const task of watch('code', 'bug', 'fix')) {
 *     console.log(`🔧 ${task.description}`);
 *     await task.complete({ fixed: true });
 *   }
 * }
 *
 * await mesh.emit(task`Fix the authentication bug`);
 * ```
 */

import { Mesh } from '../core/mesh.js';
import { Agent } from '../core/agent.js';
import { MeshBuilder } from '../core/builder.js';
import type { SemanticPattern, Task as TaskType, Event } from '../core/types.js';

// ============================================================================
// Singleton Mesh (auto-initialized)
// ============================================================================

let globalMesh: Mesh | null = null;
let meshInitPromise: Promise<Mesh> | null = null;

/**
 * Get or create the global mesh instance
 * Auto-initializes with sensible defaults
 */
export async function getMesh(): Promise<Mesh> {
  if (globalMesh) return globalMesh;

  if (!meshInitPromise) {
    meshInitPromise = MeshBuilder.create().then(m => {
      globalMesh = m;
      return m;
    });
  }

  return meshInitPromise;
}

/**
 * The magic singleton mesh 🪄
 *
 * @example
 * ```typescript
 * await mesh.emit({ type: 'task_pending', payload: { ... } });
 * const state = await mesh.health();
 * ```
 */
export const mesh = {
  /**
   * Emit a task to the mesh
   */
  async emit(event: Partial<Event> & { type: Event['type']; payload: any }): Promise<string> {
    const m = await getMesh();
    return m.emit(event);
  },

  /**
   * Query the database
   */
  async query(sql: string, params: any[] = []): Promise<any> {
    const m = await getMesh();
    return m.query(sql, params);
  },

  /**
   * Get system state
   */
  async health() {
    const m = await getMesh();
    return m.getSystemState();
  },

  /**
   * Get the underlying mesh instance
   */
  async raw(): Promise<Mesh> {
    return getMesh();
  },

  /**
   * Close the mesh
   */
  async close(): Promise<void> {
    if (globalMesh) {
      await globalMesh.close();
      globalMesh = null;
      meshInitPromise = null;
    }
  }
};

// ============================================================================
// @agent Decorator
// ============================================================================

export interface AgentOptions {
  /** Agent capabilities (what it's good at) */
  capabilities: string[];
  /** Agent name (optional, defaults to function name) */
  name?: string;
  /** Agent personality/style (optional) */
  style?: string;
}

/**
 * Decorator that automatically registers an agent function
 *
 * @example
 * ```typescript
 * @agent({ capabilities: ['coding', 'debugging'] })
 * async function codingBot() {
 *   // Agent logic here
 * }
 * ```
 */
export function agent(options: AgentOptions) {
  return function (target: any, propertyKey?: string, descriptor?: PropertyDescriptor) {
    const originalMethod = descriptor ? descriptor.value : target;
    const agentName = options.name || propertyKey || target.name || 'anonymous';

    const wrappedMethod = async function (...args: any[]) {
      const m = await getMesh();
      const agentInstance = new Agent(m, options.capabilities);

      // Store agent name for logging
      (agentInstance as any).__name = agentName;
      (agentInstance as any).__style = options.style;

      await agentInstance.register();

      console.log(`🤖 Agent "${agentName}" registered with capabilities: ${options.capabilities.join(', ')}`);

      // Call original function with agent instance available
      return originalMethod.apply({ agent: agentInstance, mesh: m }, args);
    };

    if (descriptor) {
      descriptor.value = wrappedMethod;
      return descriptor;
    }

    return wrappedMethod as any;
  };
}

// ============================================================================
// @watch Helper
// ============================================================================

/**
 * Watch for tasks matching semantic patterns
 *
 * @example
 * ```typescript
 * for await (const task of watch('code', 'bug', 'fix')) {
 *   console.log('Found matching task:', task.description);
 *   await task.complete({ result: 'fixed!' });
 * }
 * ```
 */
export async function* watch(...keywords: string[]): AsyncIterableIterator<EnhancedTask> {
  const m = await getMesh();

  // Get embedding for keywords
  const query = keywords.join(' ');
  const embedding = await m.getEmbedding(query);

  // Create semantic pattern
  const pattern: SemanticPattern = {
    semantic: {
      embedding,
      threshold: 0.7
    },
    types: ['task_pending']
  };

  // Subscribe to matching tasks
  const subscription = await m.liveQuery<TaskType>(
    `
    SELECT * FROM events
    WHERE type = 'task_pending'
      AND claimed_by IS NULL
      AND embedding IS NOT NULL
      AND (1 - (embedding <-> $1::vector)) > $2
    ORDER BY created_at DESC
    `,
    [JSON.stringify(embedding), pattern.semantic!.threshold]
  );

  // Yield enhanced tasks
  for await (const results of subscription) {
    for (const task of results.rows) {
      yield enhanceTask(task, m);
    }
  }
}

/**
 * Enhanced task with helper methods
 */
export interface EnhancedTask extends TaskType {
  /**
   * Complete the task
   */
  complete(result: any): Promise<void>;

  /**
   * Fail the task
   */
  fail(error: Error | string): Promise<void>;

  /**
   * Spawn a subtask
   */
  spawn(description: string, payload?: any): Promise<string>;
}

function enhanceTask(task: TaskType, mesh: Mesh): EnhancedTask {
  return {
    ...task,

    async complete(result: any) {
      await mesh.emit({
        type: 'task_completed',
        parent_id: task.id,
        payload: { result, task_id: task.id }
      });
    },

    async fail(error: Error | string) {
      await mesh.emit({
        type: 'task_failed',
        parent_id: task.id,
        payload: {
          error: typeof error === 'string' ? error : error.message,
          task_id: task.id
        }
      });
    },

    async spawn(description: string, payload: any = {}) {
      return mesh.emit({
        type: 'task_pending',
        parent_id: task.id,
        payload: { description, ...payload }
      });
    }
  };
}

// ============================================================================
// task Template Tag
// ============================================================================

/**
 * Tagged template for creating tasks
 *
 * @example
 * ```typescript
 * await mesh.emit(task`Fix the authentication bug`);
 *
 * const priority = 10;
 * await mesh.emit(task`High priority: ${priority} - Refactor database`);
 * ```
 */
export function task(strings: TemplateStringsArray, ...values: any[]): Partial<Event> {
  const description = strings.reduce((acc, str, i) => {
    return acc + str + (values[i] || '');
  }, '');

  return {
    type: 'task_pending',
    payload: {
      description,
      created_via: 'magic_api'
    }
  };
}

// ============================================================================
// Quick Helpers
// ============================================================================

/**
 * Emit a task with natural language
 */
export async function emitTask(description: string, options: {
  priority?: number;
  parent?: string;
  metadata?: Record<string, any>;
} = {}): Promise<string> {
  const m = await getMesh();
  return m.emit({
    type: 'task_pending',
    payload: {
      description,
      priority: options.priority,
      ...options.metadata
    },
    parent_id: options.parent
  });
}

/**
 * Get all active agents
 */
export async function getAgents(): Promise<any[]> {
  const m = await getMesh();
  const result = await m.query(`
    SELECT * FROM agents
    WHERE last_heartbeat > NOW() - INTERVAL '30 seconds'
    ORDER BY created_at DESC
  `);
  return result.rows;
}

/**
 * Get all tasks
 */
export async function getTasks(filter: 'all' | 'pending' | 'claimed' | 'completed' = 'all'): Promise<TaskType[]> {
  const m = await getMesh();

  const where = {
    all: '',
    pending: "WHERE type = 'task_pending' AND claimed_by IS NULL",
    claimed: "WHERE type = 'task_claimed'",
    completed: "WHERE type = 'task_completed'"
  }[filter];

  const result = await m.query(`
    SELECT * FROM events
    ${where}
    ORDER BY created_at DESC
    LIMIT 100
  `);

  return result.rows;
}

// ============================================================================
// Magic Moments Manager
// ============================================================================

import { MagicManager } from './manager.js';

/**
 * Global magic manager instance
 */
export const magic = new MagicManager();

// ============================================================================
// Exports
// ============================================================================

export { MagicManager } from './manager.js';
export { OptimizerNotifications } from './optimizer-notifications.js';
export { SkillSuggestions } from './skill-suggestions.js';
export { PerformanceInsights } from './performance-insights.js';
export { LearningFeedbackManager } from './learning-feedback.js';
export { ErrorRecoveryManager } from './error-recovery.js';
export * from './types.js';
