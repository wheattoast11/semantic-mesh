/**
 * AgentSupervisor - Erlang-style supervision tree for fault-tolerant agent management
 *
 * Features:
 * - Spawn agents with restart strategies (permanent/transient/temporary)
 * - Monitor agent health via heartbeats
 * - Automatic restart with exponential backoff
 * - Circuit breaker to prevent cascade failures
 * - Comprehensive crash tracking and statistics
 *
 * Usage:
 *   const supervisor = new AgentSupervisor();
 *   const ref = await supervisor.spawn({
 *     name: 'model-router',
 *     type: 'ModelRouter',
 *     factory: () => new ModelRouter(config),
 *     strategy: { restart: 'permanent', maxRestarts: 5, withinSeconds: 60 }
 *   });
 */

import { v4 as uuidv4 } from 'uuid';
import type {
  AgentRef,
  AgentState,
  SpawnOptions,
  SupervisionStats,
  CircuitBreakerState,
  RestartStrategy,
} from './types.js';
import { AgentError, ValidationError } from '../core/errors.js';

export class AgentSupervisor {
  private agents: Map<string, AgentRef> = new Map();
  private agentStates: Map<string, AgentState> = new Map();
  private heartbeatTimers: Map<string, NodeJS.Timeout> = new Map();
  private circuitBreakers: Map<string, CircuitBreakerState> = new Map();
  private isShuttingDown = false;

  /**
   * Spawn a new supervised agent
   * @param options - Agent spawn configuration
   * @returns Agent reference
   */
  async spawn<T = any>(options: SpawnOptions<T>): Promise<AgentRef> {
    this.validateSpawnOptions(options);

    if (this.isShuttingDown) {
      throw new AgentError('Cannot spawn agent: supervisor is shutting down', { name: options.name });
    }

    const id = uuidv4();
    console.log(`[Supervisor] Spawning agent: ${options.name} (${options.type})`);

    try {
      // Create agent instance via factory
      const instance = await this.createInstance(options);

      // Initialize agent ref
      const ref: AgentRef = {
        id,
        name: options.name,
        type: options.type,
        strategy: options.strategy,
        instance,
        started: new Date(),
      };

      // Initialize agent state
      const state: AgentState = {
        id,
        name: options.name,
        type: options.type,
        status: 'running',
        restartCount: 0,
        lastError: null,
        lastHeartbeat: new Date(),
        lastRestart: null,
        startTime: new Date(),
        crashHistory: [],
      };

      // Store ref and state
      this.agents.set(id, ref);
      this.agentStates.set(id, state);

      // Initialize circuit breaker
      this.circuitBreakers.set(id, {
        isOpen: false,
        failures: 0,
        lastFailure: null,
        openUntil: null,
      });

      // Start heartbeat monitoring
      this.startHeartbeatMonitoring(id, ref, options);

      // Call init hook if provided
      if (options.onInit) {
        try {
          await options.onInit(instance);
        } catch (error) {
          console.error(`[Supervisor] Init hook failed for ${options.name}:`, error);
          // Non-fatal: agent already spawned
        }
      }

      console.log(`[Supervisor] Agent spawned successfully: ${options.name} (${id})`);
      return ref;
    } catch (error) {
      console.error(`[Supervisor] Failed to spawn agent ${options.name}:`, error);
      throw new AgentError(`Failed to spawn agent: ${options.name}`, {
        name: options.name,
        type: options.type,
        error,
      });
    }
  }

  /**
   * Monitor agent by ID - returns current state
   * @param agentId - Agent ID to monitor
   * @returns Current agent state or null if not found
   */
  monitor(agentId: string): AgentState | null {
    return this.agentStates.get(agentId) || null;
  }

  /**
   * Restart an agent (manual restart trigger)
   * @param agentId - Agent ID to restart
   */
  async restart(agentId: string): Promise<void> {
    const ref = this.agents.get(agentId);
    const state = this.agentStates.get(agentId);

    if (!ref || !state) {
      throw new ValidationError('Agent not found', { agentId });
    }

    console.log(`[Supervisor] Manual restart triggered for ${ref.name} (${agentId})`);

    await this.performRestart(agentId, ref, state, new Error('Manual restart'));
  }

  /**
   * Terminate an agent and remove from supervision
   * @param agentId - Agent ID to terminate
   * @param graceful - If true, calls cleanup hook (default: true)
   */
  async terminate(agentId: string, graceful = true): Promise<void> {
    const ref = this.agents.get(agentId);
    const state = this.agentStates.get(agentId);

    if (!ref || !state) {
      throw new ValidationError('Agent not found', { agentId });
    }

    console.log(`[Supervisor] Terminating agent: ${ref.name} (${agentId})`);

    // Stop heartbeat monitoring
    this.stopHeartbeatMonitoring(agentId);

    // Update state
    state.status = 'stopped';

    // Cleanup agent instance
    if (graceful) {
      await this.cleanupAgent(ref, state);
    }

    // Remove from tracking
    this.agents.delete(agentId);
    this.agentStates.delete(agentId);
    this.circuitBreakers.delete(agentId);

    console.log(`[Supervisor] Agent terminated: ${ref.name} (${agentId})`);
  }

  /**
   * Get supervision statistics
   * @returns Current supervision stats
   */
  getStats(): SupervisionStats {
    let runningAgents = 0;
    let crashedAgents = 0;
    let failedAgents = 0;
    let totalRestarts = 0;

    const stateValues = Array.from(this.agentStates.values());
    for (const state of stateValues) {
      if (state.status === 'running') runningAgents++;
      if (state.status === 'crashed') crashedAgents++;
      if (state.status === 'failed') failedAgents++;
      totalRestarts += state.restartCount;
    }

    return {
      totalAgents: this.agents.size,
      runningAgents,
      crashedAgents,
      failedAgents,
      totalRestarts,
      agentStats: new Map(this.agentStates),
    };
  }

  /**
   * Shutdown supervisor and all agents
   */
  async shutdown(): Promise<void> {
    console.log('[Supervisor] Shutting down...');
    this.isShuttingDown = true;

    // Stop all heartbeat timers
    const heartbeatAgentIds = Array.from(this.heartbeatTimers.keys());
    for (const agentId of heartbeatAgentIds) {
      this.stopHeartbeatMonitoring(agentId);
    }

    // Terminate all agents gracefully
    const terminationPromises: Promise<void>[] = [];
    const agentIds = Array.from(this.agents.keys());
    for (const agentId of agentIds) {
      terminationPromises.push(
        this.terminate(agentId, true).catch((error) => {
          console.error(`[Supervisor] Error terminating agent ${agentId}:`, error);
        })
      );
    }

    await Promise.all(terminationPromises);

    console.log('[Supervisor] Shutdown complete');
  }

  /**
   * Create agent instance from factory
   */
  private async createInstance<T>(options: SpawnOptions<T>): Promise<T> {
    try {
      const instance = await Promise.resolve(options.factory());
      return instance;
    } catch (error) {
      throw new AgentError('Agent factory failed', {
        name: options.name,
        error,
      });
    }
  }

  /**
   * Start heartbeat monitoring for an agent
   */
  private startHeartbeatMonitoring<T>(id: string, ref: AgentRef, options: SpawnOptions<T>): void {
    const interval = options.strategy.heartbeatInterval || 5000;
    const healthCheck = options.healthCheck;

    const timer = setInterval(async () => {
      const state = this.agentStates.get(id);
      if (!state || state.status === 'stopped') {
        this.stopHeartbeatMonitoring(id);
        return;
      }

      try {
        // Perform health check if provided
        if (healthCheck) {
          const isHealthy = await Promise.resolve(healthCheck(ref.instance));
          if (!isHealthy) {
            throw new Error('Health check failed');
          }
        }

        // Update last heartbeat
        state.lastHeartbeat = new Date();

        // If agent was crashed/restarting and is now healthy, mark as running
        if (state.status === 'restarting') {
          state.status = 'running';
          console.log(`[Supervisor] Agent recovered: ${ref.name} (${id})`);
        }
      } catch (error) {
        console.error(`[Supervisor] Heartbeat failed for ${ref.name}:`, error);
        await this.handleAgentCrash(id, ref, state, error as Error, options);
      }
    }, interval);

    this.heartbeatTimers.set(id, timer);
  }

  /**
   * Stop heartbeat monitoring for an agent
   */
  private stopHeartbeatMonitoring(agentId: string): void {
    const timer = this.heartbeatTimers.get(agentId);
    if (timer) {
      clearInterval(timer);
      this.heartbeatTimers.delete(agentId);
    }
  }

  /**
   * Handle agent crash and trigger restart if appropriate
   */
  private async handleAgentCrash<T>(
    agentId: string,
    ref: AgentRef,
    state: AgentState,
    error: Error,
    options: SpawnOptions<T>
  ): Promise<void> {
    console.error(`[Supervisor] Agent crashed: ${ref.name} (${agentId})`, error);

    // Update state
    state.status = 'crashed';
    state.lastError = error;

    // Record crash
    state.crashHistory.push({
      timestamp: new Date(),
      error,
      restartNumber: state.restartCount,
    });

    // Determine if should restart based on strategy
    const shouldRestart = this.shouldRestart(ref.strategy.restart, error);

    if (!shouldRestart) {
      console.log(`[Supervisor] Agent will not restart (strategy: ${ref.strategy.restart}): ${ref.name}`);
      state.status = 'stopped';
      await this.cleanupAgent(ref, state);
      return;
    }

    // Check circuit breaker
    if (this.isCircuitBreakerOpen(agentId, ref.strategy)) {
      console.error(`[Supervisor] Circuit breaker open for ${ref.name} - too many failures`);
      state.status = 'failed';
      await this.cleanupAgent(ref, state);
      return;
    }

    // Attempt restart
    await this.performRestart(agentId, ref, state, error, options);
  }

  /**
   * Determine if agent should restart based on strategy
   */
  private shouldRestart(strategy: RestartStrategy, error: Error): boolean {
    switch (strategy) {
      case 'permanent':
        return true; // Always restart
      case 'transient':
        // Restart only if crashed (not normal shutdown)
        // Check if error looks like normal shutdown
        const isNormalShutdown = error.message.includes('shutdown') || error.message.includes('closed');
        return !isNormalShutdown;
      case 'temporary':
        return false; // Never restart
      default:
        return false;
    }
  }

  /**
   * Check if circuit breaker should prevent restart
   */
  private isCircuitBreakerOpen(agentId: string, strategy: any): boolean {
    const breaker = this.circuitBreakers.get(agentId);
    if (!breaker) return false;

    const now = new Date();

    // Check if circuit is already open
    if (breaker.isOpen && breaker.openUntil) {
      if (now < breaker.openUntil) {
        return true; // Still open
      } else {
        // Reset circuit breaker (try again)
        breaker.isOpen = false;
        breaker.failures = 0;
        breaker.openUntil = null;
      }
    }

    // Count recent failures
    const state = this.agentStates.get(agentId);
    if (!state) return false;

    const withinSeconds = strategy.withinSeconds || 60;
    const cutoffTime = new Date(now.getTime() - withinSeconds * 1000);

    const recentCrashes = state.crashHistory.filter((crash) => crash.timestamp > cutoffTime);

    // If exceeded max restarts within time window, open circuit breaker
    if (recentCrashes.length >= strategy.maxRestarts) {
      console.warn(
        `[Supervisor] Opening circuit breaker for ${state.name}: ${recentCrashes.length} failures in ${withinSeconds}s`
      );
      breaker.isOpen = true;
      breaker.failures = recentCrashes.length;
      breaker.lastFailure = now;
      breaker.openUntil = new Date(now.getTime() + 60000); // Open for 1 minute
      return true;
    }

    return false;
  }

  /**
   * Perform agent restart with exponential backoff
   */
  private async performRestart<T>(
    agentId: string,
    ref: AgentRef,
    state: AgentState,
    _error: Error,
    options?: SpawnOptions<T>
  ): Promise<void> {
    state.status = 'restarting';
    state.restartCount++;
    state.lastRestart = new Date();

    // Calculate exponential backoff delay
    const baseDelay = ref.strategy.restartDelayMs || 1000;
    const maxDelay = ref.strategy.maxRestartDelayMs || 30000;
    const delay = Math.min(baseDelay * Math.pow(2, state.restartCount - 1), maxDelay);

    console.log(`[Supervisor] Restarting ${ref.name} in ${delay}ms (attempt ${state.restartCount})`);

    // Wait for backoff delay
    await this.sleep(delay);

    // Check if agent was terminated during backoff
    if (!this.agents.has(agentId)) {
      console.log(`[Supervisor] Agent ${ref.name} was terminated during restart backoff`);
      return;
    }

    try {
      // Cleanup old instance
      await this.cleanupAgent(ref, state);

      // Create new instance
      if (!options) {
        throw new Error('Cannot restart: spawn options not available');
      }

      const newInstance = await this.createInstance(options);

      // Update ref with new instance
      ref.instance = newInstance;
      ref.started = new Date();

      // Call init hook if provided
      if (options.onInit) {
        try {
          await options.onInit(newInstance);
        } catch (initError) {
          console.error(`[Supervisor] Init hook failed for ${ref.name} during restart:`, initError);
          // Non-fatal: instance created, continue
        }
      }

      // Update state
      state.status = 'running';
      state.lastHeartbeat = new Date();

      console.log(`[Supervisor] Agent restarted successfully: ${ref.name} (${agentId})`);
    } catch (restartError) {
      console.error(`[Supervisor] Restart failed for ${ref.name}:`, restartError);

      // Record failed restart as another crash
      state.crashHistory.push({
        timestamp: new Date(),
        error: restartError as Error,
        restartNumber: state.restartCount,
      });

      // Check circuit breaker again
      if (this.isCircuitBreakerOpen(agentId, ref.strategy)) {
        state.status = 'failed';
        console.error(`[Supervisor] Agent failed permanently: ${ref.name}`);
        await this.cleanupAgent(ref, state);
      } else {
        // Try again
        await this.performRestart(agentId, ref, state, restartError as Error, options);
      }
    }
  }

  /**
   * Cleanup agent instance
   */
  private async cleanupAgent(ref: AgentRef, _state: AgentState): Promise<void> {
    try {
      // Call destroy/close if available
      if (ref.instance && typeof ref.instance.destroy === 'function') {
        await ref.instance.destroy();
      } else if (ref.instance && typeof ref.instance.close === 'function') {
        await ref.instance.close();
      } else if (ref.instance && typeof ref.instance.shutdown === 'function') {
        await ref.instance.shutdown();
      }
    } catch (error) {
      console.error(`[Supervisor] Cleanup failed for ${ref.name}:`, error);
      // Non-fatal: continue cleanup
    }
  }

  /**
   * Validate spawn options
   */
  private validateSpawnOptions(options: SpawnOptions): void {
    if (!options.name || typeof options.name !== 'string') {
      throw new ValidationError('Agent name is required and must be a string', { options });
    }

    if (!options.type || typeof options.type !== 'string') {
      throw new ValidationError('Agent type is required and must be a string', { options });
    }

    if (!options.factory || typeof options.factory !== 'function') {
      throw new ValidationError('Agent factory must be a function', { options });
    }

    if (!options.strategy) {
      throw new ValidationError('Supervision strategy is required', { options });
    }

    if (!['permanent', 'transient', 'temporary'].includes(options.strategy.restart)) {
      throw new ValidationError('Invalid restart strategy', { strategy: options.strategy.restart });
    }

    if (typeof options.strategy.maxRestarts !== 'number' || options.strategy.maxRestarts < 0) {
      throw new ValidationError('maxRestarts must be a non-negative number', {
        maxRestarts: options.strategy.maxRestarts,
      });
    }

    if (typeof options.strategy.withinSeconds !== 'number' || options.strategy.withinSeconds <= 0) {
      throw new ValidationError('withinSeconds must be a positive number', {
        withinSeconds: options.strategy.withinSeconds,
      });
    }
  }

  /**
   * Sleep utility for backoff delays
   */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
