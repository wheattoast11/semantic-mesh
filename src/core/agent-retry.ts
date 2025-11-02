// Agent retry configuration and utilities
// Provides specialized retry policies for agent operations

import { RetryPolicy, DEFAULT_RETRY_POLICY, shouldRetryImmediately } from './retry.js';

/**
 * Configuration for agent retry behavior
 */
export interface AgentConfig {
  /** Custom retry policy for general agent operations */
  retryPolicy?: RetryPolicy;
  /** Retry policy for embedding generation */
  embeddingRetryPolicy?: RetryPolicy;
  /** Retry policy for database operations */
  databaseRetryPolicy?: RetryPolicy;
  /** Retry policy for task claiming (more aggressive) */
  taskClaimRetryPolicy?: RetryPolicy;
}

/**
 * Default agent configuration with optimized retry policies
 */
export const DEFAULT_AGENT_CONFIG: AgentConfig = {
  retryPolicy: DEFAULT_RETRY_POLICY,

  embeddingRetryPolicy: {
    ...DEFAULT_RETRY_POLICY,
    maxRetries: 2,
    initialBackoffMs: 100,
    maxBackoffMs: 5000,
    retryableErrors: (error: Error) => {
      const message = error.message.toLowerCase();
      return (
        message.includes('fetch failed') ||
        message.includes('network') ||
        message.includes('timeout') ||
        message.includes('rate limit') ||
        message.includes('circuit breaker')
      );
    },
  },

  databaseRetryPolicy: {
    ...DEFAULT_RETRY_POLICY,
    maxRetries: 3,
    initialBackoffMs: 50,
    maxBackoffMs: 2000,
    retryableErrors: (error: Error) => {
      return shouldRetryImmediately(error) ||
        error.message.includes('connection') ||
        error.message.includes('deadlock') ||
        error.message.includes('lock timeout') ||
        error.message.includes('database');
    },
  },

  taskClaimRetryPolicy: {
    maxRetries: 5,
    initialBackoffMs: 10,
    maxBackoffMs: 500,
    backoffMultiplier: 1.5,
    jitterFactor: 0.2,
    retryableErrors: (error: Error) => {
      // Task claiming is highly competitive - retry on conflicts
      return (
        error.message.includes('already claimed') ||
        error.message.includes('deadlock') ||
        error.message.includes('lock timeout') ||
        shouldRetryImmediately(error)
      );
    },
  },
};

/**
 * Merge user config with defaults
 */
export function mergeAgentConfig(userConfig: AgentConfig = {}): Required<AgentConfig> {
  return {
    retryPolicy: userConfig.retryPolicy || DEFAULT_AGENT_CONFIG.retryPolicy!,
    embeddingRetryPolicy: userConfig.embeddingRetryPolicy || DEFAULT_AGENT_CONFIG.embeddingRetryPolicy!,
    databaseRetryPolicy: userConfig.databaseRetryPolicy || DEFAULT_AGENT_CONFIG.databaseRetryPolicy!,
    taskClaimRetryPolicy: userConfig.taskClaimRetryPolicy || DEFAULT_AGENT_CONFIG.taskClaimRetryPolicy!,
  };
}
