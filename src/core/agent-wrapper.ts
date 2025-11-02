// Agent wrapper with retry logic for existing Agent class
// Extends Agent with production-ready retry behavior

import { Agent } from './agent.js';
import { Mesh } from './mesh.js';
import type { Task } from './types.js';
import { withRetry } from './retry.js';
import { AgentConfig, mergeAgentConfig } from './agent-retry.js';

/**
 * Production-ready agent wrapper with automatic retry logic
 *
 * Extends the base Agent class with retry policies for:
 * - Embedding generation
 * - Database operations
 * - Task claiming
 *
 * Usage:
 * ```typescript
 * const agent = new RetryableAgent(mesh, ['capability1', 'capability2']);
 * await agent.register(); // Automatically retries on transient failures
 * const task = await agent.claim(taskId); // Retries on claim conflicts
 * ```
 */
export class RetryableAgent extends Agent {
  private retryConfig: Required<AgentConfig>;

  constructor(
    mesh: Mesh,
    capabilities: string[],
    id?: string,
    config: AgentConfig = {}
  ) {
    super(mesh, capabilities, id);
    this.retryConfig = mergeAgentConfig(config);
  }

  /**
   * Register agent with retry logic for embedding and database operations
   */
  async register(): Promise<void> {
    return withRetry(
      () => super.register(),
      this.retryConfig.databaseRetryPolicy
    );
  }

  /**
   * Claim task with aggressive retry logic for handling claim conflicts
   */
  async claim(taskId: string): Promise<Task> {
    return withRetry(
      () => super.claim(taskId),
      this.retryConfig.taskClaimRetryPolicy
    );
  }

  /**
   * Complete task with retry logic for database operations
   */
  async complete(taskId: string, result: any): Promise<void> {
    return withRetry(
      () => super.complete(taskId, result),
      this.retryConfig.databaseRetryPolicy
    );
  }

  /**
   * Fail task with retry logic for database operations
   */
  async fail(taskId: string, error: any): Promise<void> {
    return withRetry(
      () => super.fail(taskId, error),
      this.retryConfig.databaseRetryPolicy
    );
  }

  /**
   * Update capabilities with retry logic for embedding and database operations
   */
  async updateCapabilities(newCapabilities: string[]): Promise<void> {
    return withRetry(
      () => super.updateCapabilities(newCapabilities),
      this.retryConfig.embeddingRetryPolicy
    );
  }

  /**
   * Destroy agent with retry logic to ensure cleanup
   */
  async destroy(): Promise<void> {
    return withRetry(
      () => super.destroy(),
      {
        ...this.retryConfig.databaseRetryPolicy,
        maxRetries: 1, // Only retry once for cleanup
      }
    );
  }
}
