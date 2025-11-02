/**
 * AgentLifecycleManager - High-level lifecycle management with supervision trees
 *
 * Provides hierarchical supervision trees with:
 * - RootSupervisor -> CoreAgentsSupervisor + TaskAgentsSupervisor + SkillAgentsSupervisor
 * - Automatic restart on failure with configurable strategies
 * - Circuit breaker protection against cascade failures
 * - Agent health monitoring and crash tracking
 *
 * Usage:
 *   const manager = new AgentLifecycleManager(mesh);
 *   await manager.initialize();
 *
 *   // Spawn core agent
 *   const router = await manager.spawnCoreAgent({
 *     name: 'model-router',
 *     type: 'ModelRouter',
 *     factory: () => new ModelRouter(config)
 *   });
 *
 *   // Spawn task agent
 *   const taskAgent = await manager.spawnTaskAgent({
 *     name: 'data-processor',
 *     capabilities: ['data-processing', 'etl']
 *   });
 */

import { Mesh } from '../core/mesh.js';
import { Agent } from '../core/agent.js';
import { AgentSupervisor } from './agent-supervisor.js';
import type {
  AgentRef,
  AgentState,
  SupervisionStrategy,
  SupervisionStats,
} from './types.js';
import { ValidationError, AgentError } from '../core/errors.js';
import { SemanticScheduler } from './semantic-scheduler.js';
import type { SchedulerStats } from './semantic-scheduler.js';

/**
 * Agent lifecycle manager configuration
 */
export interface LifecycleManagerConfig {
  /** Enable automatic registration of spawned agents in mesh */
  autoRegister?: boolean;
  /** Enable heartbeat for spawned agents */
  enableHeartbeat?: boolean;
  /** Default heartbeat interval (ms) */
  heartbeatInterval?: number;
  /** Notify user on critical agent failure */
  notifyOnCriticalFailure?: boolean;
  /** Custom notification handler */
  notificationHandler?: (message: string, level: 'info' | 'warning' | 'error') => void;
  /** Enable semantic scheduling (default: true) */
  enableSemanticScheduling?: boolean;
}

/**
 * Core agent spawn options
 */
export interface CoreAgentSpawnOptions {
  name: string;
  type: string;
  factory: () => Promise<any> | any;
  strategy?: SupervisionStrategy;
  healthCheck?: (instance: any) => Promise<boolean> | boolean;
}

/**
 * Task agent spawn options
 */
export interface TaskAgentSpawnOptions {
  name: string;
  capabilities: string[];
  strategy?: SupervisionStrategy;
  onTask?: (agent: Agent, task: any) => Promise<void>;
}

/**
 * Skill agent spawn options
 */
export interface SkillAgentSpawnOptions {
  name: string;
  skillPath: string;
  strategy?: SupervisionStrategy;
}

/**
 * Hierarchical agent lifecycle manager with supervision trees
 */
export class AgentLifecycleManager {
  private mesh: Mesh;
  private config: LifecycleManagerConfig;

  // Supervision tree hierarchy
  // @ts-ignore - Root supervisor preserved for hierarchical supervision tree (not yet implemented)
  private _rootSupervisor: AgentSupervisor;
  private coreAgentsSupervisor: AgentSupervisor;
  private taskAgentsSupervisor: AgentSupervisor;
  private skillAgentsSupervisor: AgentSupervisor;

  // Agent tracking by supervisor
  private coreAgents: Map<string, AgentRef> = new Map();
  private taskAgents: Map<string, { ref: AgentRef; agent: Agent }> = new Map();
  private skillAgents: Map<string, AgentRef> = new Map();

  // Semantic scheduler
  private scheduler: SemanticScheduler | null = null;

  // Agent context tracking (for semantic scheduling)
  private agentContexts: Map<string, number[]> = new Map();

  private isInitialized = false;
  private isShuttingDown = false;

  constructor(mesh: Mesh, config: LifecycleManagerConfig = {}) {
    this.mesh = mesh;
    this.config = {
      autoRegister: true,
      enableHeartbeat: true,
      heartbeatInterval: 30000,
      notifyOnCriticalFailure: true,
      enableSemanticScheduling: true,
      ...config,
    };

    // Initialize supervision tree hierarchy
    this._rootSupervisor = new AgentSupervisor();
    this.coreAgentsSupervisor = new AgentSupervisor();
    this.taskAgentsSupervisor = new AgentSupervisor();
    this.skillAgentsSupervisor = new AgentSupervisor();

    // Initialize scheduler if enabled
    if (this.config.enableSemanticScheduling) {
      this.scheduler = new SemanticScheduler(mesh);
    }
  }

  /**
   * Initialize lifecycle manager and supervision trees
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) {
      console.warn('[LifecycleManager] Already initialized');
      return;
    }

    console.log('[LifecycleManager] Initializing supervision tree hierarchy');

    // Setup notification handler
    if (this.config.notifyOnCriticalFailure && !this.config.notificationHandler) {
      this.config.notificationHandler = (message, level) => {
        const logMethod = level === 'error' ? 'error' : level === 'warning' ? 'warn' : 'log';
        console[logMethod](`[LifecycleManager Notification] ${message}`);
      };
    }

    // Initialize scheduler
    if (this.scheduler) {
      await this.scheduler.initialize();
      console.log('[LifecycleManager] Semantic scheduler initialized');
    }

    this.isInitialized = true;
    console.log('[LifecycleManager] Initialization complete');
  }

  /**
   * Spawn a core agent (permanent restart strategy)
   * Core agents are critical system components that should always restart
   */
  async spawnCoreAgent(options: CoreAgentSpawnOptions): Promise<AgentRef> {
    this.ensureInitialized();

    console.log(`[LifecycleManager] Spawning core agent: ${options.name} (${options.type})`);

    // Use default strategy for core agents if not provided
    const strategy: SupervisionStrategy = options.strategy || {
      restart: 'permanent',
      maxRestarts: 5,
      withinSeconds: 60,
      heartbeatInterval: 10000,
      restartDelayMs: 1000,
      maxRestartDelayMs: 30000,
    };

    const ref = await this.coreAgentsSupervisor.spawn({
      name: options.name,
      type: options.type,
      factory: options.factory,
      strategy,
      healthCheck: options.healthCheck,
      onInit: async (instance) => {
        console.log(`[LifecycleManager] Core agent initialized: ${options.name}`);

        // Register with mesh if it's an Agent instance
        if (instance instanceof Agent && this.config.autoRegister) {
          try {
            await instance.register();
            if (this.config.enableHeartbeat) {
              instance.startHeartbeat(this.config.heartbeatInterval);
            }
          } catch (error) {
            console.error(`[LifecycleManager] Failed to register core agent: ${options.name}`, error);
          }
        }
      },
    });

    this.coreAgents.set(ref.id, ref);
    return ref;
  }

  /**
   * Spawn a task agent (transient restart strategy)
   * Task agents restart only on abnormal exit
   */
  async spawnTaskAgent(options: TaskAgentSpawnOptions): Promise<{ ref: AgentRef; agent: Agent }> {
    this.ensureInitialized();

    console.log(`[LifecycleManager] Spawning task agent: ${options.name}`);

    // Use default strategy for task agents if not provided
    const strategy: SupervisionStrategy = options.strategy || {
      restart: 'transient',
      maxRestarts: 3,
      withinSeconds: 60,
      heartbeatInterval: 5000,
      restartDelayMs: 2000,
      maxRestartDelayMs: 30000,
    };

    let agentInstance: Agent;

    const ref = await this.taskAgentsSupervisor.spawn({
      name: options.name,
      type: 'TaskAgent',
      factory: () => {
        agentInstance = new Agent(this.mesh, options.capabilities);
        return agentInstance;
      },
      strategy,
      healthCheck: (instance: Agent) => {
        // Check if agent is registered and has capability embedding
        return instance.id !== null && instance.id !== undefined;
      },
      onInit: async (instance: Agent) => {
        console.log(`[LifecycleManager] Task agent initialized: ${options.name}`);

        if (this.config.autoRegister) {
          try {
            await instance.register();
            if (this.config.enableHeartbeat) {
              instance.startHeartbeat(this.config.heartbeatInterval);
            }

            // Start task subscription if handler provided
            if (options.onTask) {
              this.startTaskSubscription(instance, options.onTask);
            }
          } catch (error) {
            console.error(`[LifecycleManager] Failed to register task agent: ${options.name}`, error);
            throw error; // Re-throw to trigger restart
          }
        }
      },
    });

    const entry = { ref, agent: agentInstance! };
    this.taskAgents.set(ref.id, entry);
    return entry;
  }

  /**
   * Spawn a skill agent (temporary restart strategy)
   * Skill agents never restart - they're one-time execution
   */
  async spawnSkillAgent(options: SkillAgentSpawnOptions): Promise<AgentRef> {
    this.ensureInitialized();

    console.log(`[LifecycleManager] Spawning skill agent: ${options.name}`);

    // Use default strategy for skill agents if not provided
    const strategy: SupervisionStrategy = options.strategy || {
      restart: 'temporary',
      maxRestarts: 0,
      withinSeconds: 60,
      heartbeatInterval: 10000,
    };

    const ref = await this.skillAgentsSupervisor.spawn({
      name: options.name,
      type: 'SkillAgent',
      factory: async () => {
        // Load skill dynamically
        try {
          const skillModule = await import(options.skillPath);
          return skillModule.default || skillModule;
        } catch (error) {
          throw new AgentError(`Failed to load skill: ${options.skillPath}`, { error });
        }
      },
      strategy,
      onInit: async (_instance) => {
        console.log(`[LifecycleManager] Skill agent initialized: ${options.name}`);
      },
    });

    this.skillAgents.set(ref.id, ref);
    return ref;
  }

  /**
   * Start task subscription for an agent
   * Uses semantic scheduler if enabled, otherwise falls back to direct subscription
   */
  private async startTaskSubscription(
    agent: Agent,
    onTask: (agent: Agent, task: any) => Promise<void>
  ): Promise<void> {
    try {
      // If semantic scheduling enabled, use scheduler
      if (this.scheduler) {
        await this.startSemanticTaskSubscription(agent, onTask);
      } else {
        // Fallback to direct subscription
        await this.startDirectTaskSubscription(agent, onTask);
      }
    } catch (error) {
      console.error(`[LifecycleManager] Failed to start task subscription for agent ${agent.id}:`, error);
      throw error;
    }
  }

  /**
   * Start semantic task subscription using scheduler
   */
  private async startSemanticTaskSubscription(
    agent: Agent,
    onTask: (agent: Agent, task: any) => Promise<void>
  ): Promise<void> {
    // Get agent capabilities embedding for context
    const capabilities = agent.getCapabilities();
    const capabilitiesEmbedding = await this.mesh.getEmbedding(capabilities.join(', '));
    this.agentContexts.set(agent.id, capabilitiesEmbedding);

    // Process tasks in background using scheduler
    (async () => {
      try {
        while (!this.isShuttingDown) {
          // Get next task from scheduler (semantic-aware)
          const currentContext = this.agentContexts.get(agent.id);
          const task = await this.scheduler!.getNext(currentContext, agent.id);

          if (!task) {
            // No tasks available, wait briefly
            await new Promise((resolve) => setTimeout(resolve, 1000));
            continue;
          }

          try {
            // Claim task
            await agent.claim(task.id);

            // Execute task handler
            await onTask(agent, task);

            // Mark as completed in scheduler
            await this.scheduler!.complete(task.id);

            // Update agent context based on completed task
            if (task.embedding) {
              this.agentContexts.set(agent.id, task.embedding);
            }
          } catch (error) {
            console.error(`[LifecycleManager] Task handler failed for agent ${agent.id}:`, error);
            // Task claiming or execution failed, continue to next task
          }
        }
      } catch (error) {
        console.error(`[LifecycleManager] Semantic task subscription failed for agent ${agent.id}:`, error);
      }
    })();
  }

  /**
   * Start direct task subscription (fallback without scheduler)
   */
  private async startDirectTaskSubscription(
    agent: Agent,
    onTask: (agent: Agent, task: any) => Promise<void>
  ): Promise<void> {
    const subscription = await agent.subscribe({
      semanticThreshold: 0.3,
    });

    // Process tasks in background
    (async () => {
      try {
        for await (const task of subscription) {
          try {
            await onTask(agent, task);
          } catch (error) {
            console.error(`[LifecycleManager] Task handler failed for agent ${agent.id}:`, error);
          }
        }
      } catch (error) {
        console.error(`[LifecycleManager] Task subscription failed for agent ${agent.id}:`, error);
      }
    })();
  }

  /**
   * Get agent by ID across all supervisors
   */
  getAgent(agentId: string): AgentRef | null {
    return (
      this.coreAgents.get(agentId) ||
      this.taskAgents.get(agentId)?.ref ||
      this.skillAgents.get(agentId) ||
      null
    );
  }

  /**
   * Get task agent instance by ID
   */
  getTaskAgent(agentId: string): Agent | null {
    return this.taskAgents.get(agentId)?.agent || null;
  }

  /**
   * Monitor agent state by ID
   */
  monitorAgent(agentId: string): AgentState | null {
    // Check each supervisor
    let state =
      this.coreAgentsSupervisor.monitor(agentId) ||
      this.taskAgentsSupervisor.monitor(agentId) ||
      this.skillAgentsSupervisor.monitor(agentId);

    if (!state) {
      return null;
    }

    // Emit notification on critical failure
    if (state.status === 'failed' && this.config.notifyOnCriticalFailure) {
      this.notify(
        `Critical agent failure: ${state.name} (${state.type}) - exceeded max restarts`,
        'error'
      );
    }

    return state;
  }

  /**
   * Restart an agent manually
   */
  async restartAgent(agentId: string): Promise<void> {
    // Try each supervisor
    if (this.coreAgents.has(agentId)) {
      await this.coreAgentsSupervisor.restart(agentId);
    } else if (this.taskAgents.has(agentId)) {
      await this.taskAgentsSupervisor.restart(agentId);
    } else if (this.skillAgents.has(agentId)) {
      await this.skillAgentsSupervisor.restart(agentId);
    } else {
      throw new ValidationError('Agent not found', { agentId });
    }

    console.log(`[LifecycleManager] Agent restarted: ${agentId}`);
  }

  /**
   * Terminate an agent
   */
  async terminateAgent(agentId: string, graceful = true): Promise<void> {
    console.log(`[LifecycleManager] Terminating agent: ${agentId}`);

    // Try each supervisor
    if (this.coreAgents.has(agentId)) {
      await this.coreAgentsSupervisor.terminate(agentId, graceful);
      this.coreAgents.delete(agentId);
    } else if (this.taskAgents.has(agentId)) {
      const entry = this.taskAgents.get(agentId);
      if (entry) {
        // Cleanup agent resources
        if (graceful) {
          entry.agent.stopHeartbeat();
          await entry.agent.unregister();
        }
      }
      await this.taskAgentsSupervisor.terminate(agentId, graceful);
      this.taskAgents.delete(agentId);
    } else if (this.skillAgents.has(agentId)) {
      await this.skillAgentsSupervisor.terminate(agentId, graceful);
      this.skillAgents.delete(agentId);
    } else {
      throw new ValidationError('Agent not found', { agentId });
    }

    console.log(`[LifecycleManager] Agent terminated: ${agentId}`);
  }

  /**
   * Get comprehensive statistics across all supervisors
   */
  getStats(): {
    core: SupervisionStats;
    task: SupervisionStats;
    skill: SupervisionStats;
    scheduler?: SchedulerStats;
    total: {
      totalAgents: number;
      runningAgents: number;
      crashedAgents: number;
      failedAgents: number;
      totalRestarts: number;
    };
  } {
    const coreStats = this.coreAgentsSupervisor.getStats();
    const taskStats = this.taskAgentsSupervisor.getStats();
    const skillStats = this.skillAgentsSupervisor.getStats();

    const stats: any = {
      core: coreStats,
      task: taskStats,
      skill: skillStats,
      total: {
        totalAgents: coreStats.totalAgents + taskStats.totalAgents + skillStats.totalAgents,
        runningAgents: coreStats.runningAgents + taskStats.runningAgents + skillStats.runningAgents,
        crashedAgents: coreStats.crashedAgents + taskStats.crashedAgents + skillStats.crashedAgents,
        failedAgents: coreStats.failedAgents + taskStats.failedAgents + skillStats.failedAgents,
        totalRestarts: coreStats.totalRestarts + taskStats.totalRestarts + skillStats.totalRestarts,
      },
    };

    // Add scheduler stats if available
    if (this.scheduler) {
      stats.scheduler = this.scheduler.getStats();
    }

    return stats;
  }

  /**
   * Get scheduler statistics (if semantic scheduling enabled)
   */
  getSchedulerStats(): SchedulerStats | null {
    return this.scheduler ? this.scheduler.getStats() : null;
  }

  /**
   * Get scheduler instance (if enabled)
   */
  getScheduler(): SemanticScheduler | null {
    return this.scheduler;
  }

  /**
   * Get all agents across all supervisors
   */
  getAllAgents(): {
    core: AgentRef[];
    task: Array<{ ref: AgentRef; agent: Agent }>;
    skill: AgentRef[];
  } {
    return {
      core: Array.from(this.coreAgents.values()),
      task: Array.from(this.taskAgents.values()),
      skill: Array.from(this.skillAgents.values()),
    };
  }

  /**
   * Shutdown lifecycle manager and all supervisors
   */
  async shutdown(): Promise<void> {
    if (this.isShuttingDown) {
      console.warn('[LifecycleManager] Already shutting down');
      return;
    }

    console.log('[LifecycleManager] Shutting down...');
    this.isShuttingDown = true;

    // Shutdown scheduler first
    if (this.scheduler) {
      await this.scheduler.shutdown();
      console.log('[LifecycleManager] Scheduler shutdown complete');
    }

    // Shutdown supervisors in reverse order (leaf to root)
    await Promise.all([
      this.skillAgentsSupervisor.shutdown(),
      this.taskAgentsSupervisor.shutdown(),
      this.coreAgentsSupervisor.shutdown(),
    ]);

    // Cleanup tracking maps
    this.coreAgents.clear();
    this.taskAgents.clear();
    this.skillAgents.clear();
    this.agentContexts.clear();

    this.isInitialized = false;
    console.log('[LifecycleManager] Shutdown complete');
  }

  /**
   * Send notification via configured handler
   */
  private notify(message: string, level: 'info' | 'warning' | 'error'): void {
    if (this.config.notificationHandler) {
      this.config.notificationHandler(message, level);
    }
  }

  /**
   * Ensure lifecycle manager is initialized
   */
  private ensureInitialized(): void {
    if (!this.isInitialized) {
      throw new AgentError('LifecycleManager not initialized. Call initialize() first.');
    }

    if (this.isShuttingDown) {
      throw new AgentError('LifecycleManager is shutting down. Cannot spawn new agents.');
    }
  }
}

/**
 * Supervision tree hierarchy visualization
 *
 * ```
 * RootSupervisor
 * ├─ CoreAgentsSupervisor (permanent, restart always)
 * │  ├─ ModelRouter
 * │  ├─ SkillLoader
 * │  └─ PromptRegistry
 * ├─ TaskAgentsSupervisor (transient, restart on abnormal exit)
 * │  └─ [Dynamic task agents]
 * └─ SkillAgentsSupervisor (temporary, never restart)
 *    └─ [User skill agents]
 * ```
 *
 * Restart strategies:
 * - **permanent**: Always restart (core agents)
 * - **transient**: Restart on abnormal exit (task agents)
 * - **temporary**: Never restart (one-shot agents)
 *
 * Crash handling:
 * - Detect agent crashes via heartbeat timeout
 * - Log crash with stack trace
 * - Apply backoff strategy (exponential)
 * - Max restart threshold (stop if exceeds limit)
 * - Notify user if critical agent fails
 */
