/**
 * Runtime Agent Supervision - Type definitions
 *
 * Erlang-style supervision tree for fault-tolerant agent lifecycle management
 */

/**
 * Restart strategy determines when/how an agent restarts after failure
 */
export type RestartStrategy =
  | 'permanent'   // Always restart (critical agents like ModelRouter)
  | 'transient'   // Restart only if crashed (not normal shutdown)
  | 'temporary';  // Never restart (one-time tasks)

/**
 * Agent status in the supervision tree
 */
export type AgentStatus =
  | 'running'     // Agent is active and healthy
  | 'crashed'     // Agent has crashed and needs restart
  | 'restarting'  // Agent is being restarted
  | 'failed'      // Agent exceeded max restarts, marked as failed
  | 'stopped';    // Agent stopped normally (not restarted)

/**
 * Supervision strategy configuration
 */
export interface SupervisionStrategy {
  restart: RestartStrategy;
  maxRestarts: number;      // Max restart attempts
  withinSeconds: number;    // Time window for restart counting
  heartbeatInterval?: number; // Heartbeat check interval (ms), default: 5000
  restartDelayMs?: number;   // Initial restart delay (ms), default: 1000
  maxRestartDelayMs?: number; // Max exponential backoff delay (ms), default: 30000
}

/**
 * Agent reference for supervised agents
 */
export interface AgentRef {
  id: string;
  name: string;
  type: string; // 'ModelRouter', 'SkillLoader', 'PromptEvolver', etc.
  strategy: SupervisionStrategy;
  instance: any; // Actual agent instance
  started: Date;
}

/**
 * Agent state tracked by supervisor
 */
export interface AgentState {
  id: string;
  name: string;
  type: string;
  status: AgentStatus;
  restartCount: number;
  lastError: Error | null;
  lastHeartbeat: Date;
  lastRestart: Date | null;
  startTime: Date;
  crashHistory: CrashRecord[];
}

/**
 * Crash record for debugging
 */
export interface CrashRecord {
  timestamp: Date;
  error: Error;
  restartNumber: number;
}

/**
 * Supervision statistics
 */
export interface SupervisionStats {
  totalAgents: number;
  runningAgents: number;
  crashedAgents: number;
  failedAgents: number;
  totalRestarts: number;
  agentStats: Map<string, AgentState>;
}

/**
 * Agent factory function - creates agent instance
 */
export type AgentFactory<T = any> = () => Promise<T> | T;

/**
 * Agent lifecycle hook - called before start
 */
export type AgentInitHook<T = any> = (instance: T) => Promise<void> | void;

/**
 * Agent lifecycle hook - called after stop
 */
export type AgentCleanupHook<T = any> = (instance: T, error?: Error) => Promise<void> | void;

/**
 * Supervision options when spawning an agent
 */
export interface SpawnOptions<T = any> {
  name: string;
  type: string;
  factory: AgentFactory<T>;
  strategy: SupervisionStrategy;
  onInit?: AgentInitHook<T>;
  onCleanup?: AgentCleanupHook<T>;
  healthCheck?: (instance: T) => Promise<boolean> | boolean;
}

/**
 * Circuit breaker state for cascade protection
 */
export interface CircuitBreakerState {
  isOpen: boolean;
  failures: number;
  lastFailure: Date | null;
  openUntil: Date | null;
}

/**
 * Default supervision strategies for common agent types
 */
export const DEFAULT_STRATEGIES: Record<string, SupervisionStrategy> = {
  ModelRouter: {
    restart: 'permanent',
    maxRestarts: 5,
    withinSeconds: 60,
    heartbeatInterval: 10000,
    restartDelayMs: 1000,
    maxRestartDelayMs: 30000,
  },
  SkillLoader: {
    restart: 'permanent',
    maxRestarts: 5,
    withinSeconds: 60,
    heartbeatInterval: 5000,
    restartDelayMs: 1000,
    maxRestartDelayMs: 30000,
  },
  PromptEvolver: {
    restart: 'transient',
    maxRestarts: 3,
    withinSeconds: 60,
    heartbeatInterval: 10000,
    restartDelayMs: 2000,
    maxRestartDelayMs: 30000,
  },
  TaskAgent: {
    restart: 'temporary',
    maxRestarts: 0,
    withinSeconds: 60,
    heartbeatInterval: 5000,
    restartDelayMs: 1000,
    maxRestartDelayMs: 10000,
  },
};
