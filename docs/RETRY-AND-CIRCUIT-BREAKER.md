# Retry Logic and Circuit Breaker Guide

Production-ready error recovery and resilience patterns for semantic-mesh.

## Table of Contents

1. [Overview](#overview)
2. [Retry Logic](#retry-logic)
3. [Circuit Breakers](#circuit-breakers)
4. [RetryableAgent](#retryableagent)
5. [Embedding Provider Resilience](#embedding-provider-resilience)
6. [Best Practices](#best-practices)
7. [Configuration Examples](#configuration-examples)

## Overview

The semantic-mesh implements enterprise-grade reliability features:

- **Exponential Backoff with Jitter**: Prevents thundering herd problems
- **Circuit Breakers**: Fails fast when dependencies are unhealthy
- **Automatic Fallbacks**: Graceful degradation for embedding services
- **Configurable Retry Policies**: Tune retry behavior per operation type
- **Production Monitoring**: Metrics and callbacks for observability

## Retry Logic

### Basic Usage

```typescript
import { withRetry, DEFAULT_RETRY_POLICY } from '@terminals-tech/semantic-mesh';

const result = await withRetry(
  async () => {
    // Your async operation
    return await fetchData();
  },
  DEFAULT_RETRY_POLICY
);
```

### Retry Policies

Three pre-configured policies are available:

#### DEFAULT_RETRY_POLICY

Balanced retry strategy for general operations:
- **maxRetries**: 3
- **initialBackoffMs**: 100ms
- **maxBackoffMs**: 10,000ms
- **backoffMultiplier**: 2x
- **jitterFactor**: 10%

```typescript
import { DEFAULT_RETRY_POLICY } from '@terminals-tech/semantic-mesh';
```

#### AGGRESSIVE_RETRY_POLICY

For critical operations that need quick recovery:
- **maxRetries**: 5
- **initialBackoffMs**: 50ms
- **maxBackoffMs**: 5,000ms
- **backoffMultiplier**: 1.5x
- **jitterFactor**: 20%

```typescript
import { AGGRESSIVE_RETRY_POLICY } from '@terminals-tech/semantic-mesh';
```

#### CONSERVATIVE_RETRY_POLICY

For expensive operations or rate-limited APIs:
- **maxRetries**: 2
- **initialBackoffMs**: 500ms
- **maxBackoffMs**: 30,000ms
- **backoffMultiplier**: 3x
- **jitterFactor**: 10%

```typescript
import { CONSERVATIVE_RETRY_POLICY } from '@terminals-tech/semantic-mesh';
```

### Custom Retry Policy

```typescript
import { withRetry, type RetryPolicy } from '@terminals-tech/semantic-mesh';

const customPolicy: RetryPolicy = {
  maxRetries: 3,
  initialBackoffMs: 200,
  maxBackoffMs: 10000,
  backoffMultiplier: 2,
  jitterFactor: 0.1,
  retryableErrors: (error: Error) => {
    // Only retry specific errors
    return error.message.includes('timeout') ||
           error.message.includes('rate limit');
  },
  onRetry: (error, attempt, delayMs) => {
    console.log(`Retry attempt ${attempt} after ${delayMs}ms: ${error.message}`);
  },
};

await withRetry(myOperation, customPolicy);
```

### Retryable Error Detection

The default `isRetryableError` function identifies:

- **Network errors**: fetch failed, connection reset, timeouts
- **Transient API errors**: 503, 502, 504, rate limits
- **Database errors**: deadlocks, lock timeouts, connection issues
- **Circuit breaker states**: Circuit breaker open (retryable after timeout)

### Creating Retryable Functions

```typescript
import { retryable } from '@terminals-tech/semantic-mesh';

// Wrap any async function
const fetchWithRetry = retryable(
  async (url: string) => {
    const response = await fetch(url);
    return response.json();
  },
  AGGRESSIVE_RETRY_POLICY
);

// Use it
const data = await fetchWithRetry('https://api.example.com/data');
```

### Decorator Pattern (TypeScript)

```typescript
import { Retry, DEFAULT_RETRY_POLICY } from '@terminals-tech/semantic-mesh';

class MyService {
  @Retry(DEFAULT_RETRY_POLICY)
  async fetchData() {
    // This method will automatically retry on failure
    return await this.http.get('/api/data');
  }
}
```

## Circuit Breakers

Circuit breakers prevent cascading failures by failing fast when a dependency is unhealthy.

### Circuit States

- **CLOSED**: Normal operation, requests flow through
- **OPEN**: Dependency unhealthy, requests fail immediately
- **HALF_OPEN**: Testing if dependency has recovered

### Basic Usage

```typescript
import { CircuitBreaker } from '@terminals-tech/semantic-mesh';

const breaker = new CircuitBreaker('my-service', {
  failureThreshold: 5,      // Open after 5 failures
  successThreshold: 2,       // Close after 2 successes in HALF_OPEN
  timeoutMs: 60000,         // Wait 60s before testing recovery
});

try {
  const result = await breaker.execute(async () => {
    return await externalApiCall();
  });
} catch (error) {
  if (error instanceof CircuitOpenError) {
    // Circuit is open, use fallback
    return fallbackValue;
  }
  throw error;
}
```

### Circuit Breaker Registry

Manage multiple circuit breakers:

```typescript
import { CircuitBreakerRegistry } from '@terminals-tech/semantic-mesh';

const registry = new CircuitBreakerRegistry();

// Get or create breakers
const apiBreaker = registry.getOrCreate('external-api', {
  failureThreshold: 5,
  successThreshold: 2,
  timeoutMs: 60000,
  onStateChange: (oldState, newState) => {
    console.log(`API circuit: ${oldState} -> ${newState}`);
  },
});

const dbBreaker = registry.getOrCreate('database', {
  failureThreshold: 3,
  successThreshold: 2,
  timeoutMs: 30000,
});

// Get metrics for all breakers
const metrics = registry.getAllMetrics();
for (const [name, metric] of metrics) {
  console.log(`${name}: ${metric.state}, ${metric.failureCount} failures`);
}
```

### Circuit Breaker Configurations

#### DEFAULT_CIRCUIT_CONFIG

```typescript
{
  failureThreshold: 5,
  successThreshold: 2,
  timeoutMs: 60000,
}
```

#### AGGRESSIVE_CIRCUIT_CONFIG

Opens quickly, recovers quickly:
```typescript
{
  failureThreshold: 3,
  successThreshold: 3,
  timeoutMs: 30000,
}
```

#### CONSERVATIVE_CIRCUIT_CONFIG

More tolerant of failures:
```typescript
{
  failureThreshold: 10,
  successThreshold: 5,
  timeoutMs: 120000,
}
```

### Monitoring Circuit Breakers

```typescript
const breaker = new CircuitBreaker('my-service', {
  failureThreshold: 5,
  successThreshold: 2,
  timeoutMs: 60000,
  onStateChange: (oldState, newState) => {
    // Log state transitions
    logger.warn(`Circuit breaker state change: ${oldState} -> ${newState}`);

    // Alert on-call if circuit opens
    if (newState === CircuitState.OPEN) {
      alerting.notify('Circuit breaker opened', { service: 'my-service' });
    }
  },
  onReject: (error) => {
    // Log rejected requests
    metrics.increment('circuit_breaker.rejected', { service: 'my-service' });
  },
  onMetrics: (metrics) => {
    // Export metrics
    prometheus.gauge('circuit_breaker.failures', metrics.failureCount);
    prometheus.gauge('circuit_breaker.successes', metrics.successCount);
  },
});
```

### Failure Rate Windows

Track failure rate over a time window:

```typescript
const breaker = new CircuitBreaker('rate-limited-api', {
  failureThreshold: 5,
  successThreshold: 2,
  timeoutMs: 60000,
  windowMs: 30000,  // Track failures in 30-second window
});
```

## RetryableAgent

The `RetryableAgent` class extends `Agent` with automatic retry logic for all operations.

### Basic Usage

```typescript
import { RetryableAgent, DEFAULT_AGENT_CONFIG } from '@terminals-tech/semantic-mesh';

const agent = new RetryableAgent(
  mesh,
  ['capability1', 'capability2'],
  undefined,
  DEFAULT_AGENT_CONFIG
);

await agent.register();  // Retries on transient failures
```

### Custom Agent Configuration

```typescript
import { RetryableAgent, type AgentConfig } from '@terminals-tech/semantic-mesh';

const config: AgentConfig = {
  // General operations
  retryPolicy: {
    maxRetries: 3,
    initialBackoffMs: 100,
    maxBackoffMs: 10000,
  },

  // Embedding generation
  embeddingRetryPolicy: {
    maxRetries: 2,
    initialBackoffMs: 100,
    maxBackoffMs: 5000,
  },

  // Database operations
  databaseRetryPolicy: {
    maxRetries: 3,
    initialBackoffMs: 50,
    maxBackoffMs: 2000,
    retryableErrors: (error) => {
      return error.message.includes('deadlock') ||
             error.message.includes('connection');
    },
  },

  // Task claiming (highly competitive)
  taskClaimRetryPolicy: {
    maxRetries: 5,
    initialBackoffMs: 10,
    maxBackoffMs: 500,
    backoffMultiplier: 1.5,
    jitterFactor: 0.2,
  },
};

const agent = new RetryableAgent(mesh, ['analytics'], undefined, config);
```

### RetryableAgent Methods

All agent operations automatically retry:

```typescript
// Registration with retry
await agent.register();

// Task claiming with aggressive retry
const task = await agent.claim(taskId);

// Task completion with retry
await agent.complete(taskId, result);

// Task failure with retry
await agent.fail(taskId, error);

// Update capabilities with retry
await agent.updateCapabilities(['new-capability']);

// Cleanup with retry
await agent.destroy();
```

## Embedding Provider Resilience

Embedding providers include built-in circuit breakers and fallback chains.

### LocalEmbeddings Fallback Chain

```
Transformers.js (with circuit breaker)
  ↓ (on failure or circuit open)
Hash-based embeddings (always available)
```

```typescript
import { LocalEmbeddings } from '@terminals-tech/semantic-mesh';

const embeddings = new LocalEmbeddings();
await embeddings.init();

// Automatically falls back to hash if transformers fail
const embedding = await embeddings.embed('text');
```

### OpenAI Embeddings with Retry

```typescript
import { OpenAIEmbeddings } from '@terminals-tech/semantic-mesh';

const embeddings = new OpenAIEmbeddings(process.env.OPENAI_API_KEY);
await embeddings.init();

// Automatically retries on rate limits and transient failures
// Circuit breaker prevents cascading failures
const embedding = await embeddings.embed('text');
```

The OpenAI provider:
- Retries on 429 (rate limit), 502, 503, 504
- Uses circuit breaker to fail fast during outages
- Implements conservative retry policy for API costs
- Tracks failures in 30-second windows

## Best Practices

### 1. Choose Appropriate Retry Policies

```typescript
// Fast, non-critical operations
await withRetry(fetchCache, AGGRESSIVE_RETRY_POLICY);

// Expensive API calls
await withRetry(callOpenAI, CONSERVATIVE_RETRY_POLICY);

// Database operations with deadlock handling
await withRetry(updateDatabase, {
  ...DEFAULT_RETRY_POLICY,
  retryableErrors: (error) => error.message.includes('deadlock'),
});
```

### 2. Combine Retry with Circuit Breakers

```typescript
const breaker = new CircuitBreaker('external-api', DEFAULT_CIRCUIT_CONFIG);

await withRetry(
  () => breaker.execute(() => externalApiCall()),
  CONSERVATIVE_RETRY_POLICY
);
```

### 3. Implement Fallback Chains

```typescript
async function getEmbedding(text: string): Promise<number[]> {
  try {
    // Try primary provider
    return await openaiEmbeddings.embed(text);
  } catch (error) {
    console.warn('OpenAI failed, falling back to local');
    try {
      // Try secondary provider
      return await localEmbeddings.embed(text);
    } catch (error) {
      console.warn('Local failed, using hash fallback');
      // Ultimate fallback
      return hashEmbedding(text);
    }
  }
}
```

### 4. Monitor Retry Metrics

```typescript
const policy: RetryPolicy = {
  ...DEFAULT_RETRY_POLICY,
  onRetry: (error, attempt, delayMs) => {
    metrics.increment('retry.attempt', {
      error_type: error.name,
      attempt: attempt.toString(),
    });

    logger.warn('Retrying operation', {
      error: error.message,
      attempt,
      delay: delayMs,
    });
  },
};
```

### 5. Use RetryableAgent for Production

```typescript
// Development: use base Agent
const devAgent = new Agent(mesh, capabilities);

// Production: use RetryableAgent
const prodAgent = new RetryableAgent(mesh, capabilities, undefined, {
  taskClaimRetryPolicy: {
    maxRetries: 5,
    initialBackoffMs: 10,
    maxBackoffMs: 500,
  },
});
```

### 6. Set Appropriate Timeouts

```typescript
// Fast operations
const fastPolicy: RetryPolicy = {
  maxRetries: 3,
  initialBackoffMs: 50,
  maxBackoffMs: 1000,
};

// Slow operations
const slowPolicy: RetryPolicy = {
  maxRetries: 2,
  initialBackoffMs: 1000,
  maxBackoffMs: 30000,
};
```

### 7. Handle Circuit Breaker States

```typescript
if (!breaker.isAvailable()) {
  console.log('Circuit breaker open, using cached data');
  return cachedData;
}

try {
  return await breaker.execute(fetchLiveData);
} catch (error) {
  if (error instanceof CircuitOpenError) {
    return cachedData;
  }
  throw error;
}
```

## Configuration Examples

### High-Throughput System

```typescript
const config: AgentConfig = {
  taskClaimRetryPolicy: {
    maxRetries: 10,
    initialBackoffMs: 5,
    maxBackoffMs: 200,
    backoffMultiplier: 1.3,
    jitterFactor: 0.3,
  },
  databaseRetryPolicy: {
    maxRetries: 5,
    initialBackoffMs: 10,
    maxBackoffMs: 500,
  },
};
```

### Low-Latency System

```typescript
const config: AgentConfig = {
  taskClaimRetryPolicy: {
    maxRetries: 2,
    initialBackoffMs: 5,
    maxBackoffMs: 100,
  },
  databaseRetryPolicy: {
    maxRetries: 1,
    initialBackoffMs: 10,
    maxBackoffMs: 50,
  },
};
```

### API-Heavy System

```typescript
const config: AgentConfig = {
  embeddingRetryPolicy: {
    maxRetries: 5,
    initialBackoffMs: 1000,
    maxBackoffMs: 60000,
    retryableErrors: (error) => {
      return error.message.includes('rate limit') ||
             error.message.includes('429');
    },
  },
};
```

## Error Types

### RetryError

Thrown when all retry attempts are exhausted:

```typescript
import { RetryError } from '@terminals-tech/semantic-mesh';

try {
  await withRetry(failingOperation, policy);
} catch (error) {
  if (error instanceof RetryError) {
    console.error(`Failed after ${error.attempts} attempts`);
    console.error(`Original error: ${error.cause.message}`);
  }
}
```

### CircuitOpenError

Thrown when circuit breaker is open:

```typescript
import { CircuitOpenError } from '@terminals-tech/semantic-mesh';

try {
  await breaker.execute(operation);
} catch (error) {
  if (error instanceof CircuitOpenError) {
    console.log(`Circuit open: ${error.metrics.failureCount} failures`);
    // Use fallback
  }
}
```

## Testing

### Simulating Failures

```typescript
let failureCount = 0;

const unreliableOperation = async () => {
  failureCount++;
  if (failureCount < 3) {
    throw new Error('Simulated failure');
  }
  return 'success';
};

const result = await withRetry(unreliableOperation, DEFAULT_RETRY_POLICY);
expect(result).toBe('success');
expect(failureCount).toBe(3);
```

### Testing Circuit Breakers

```typescript
const breaker = new CircuitBreaker('test', {
  failureThreshold: 2,
  successThreshold: 1,
  timeoutMs: 1000,
});

// Trigger failures
await breaker.execute(() => Promise.reject(new Error('fail'))).catch(() => {});
await breaker.execute(() => Promise.reject(new Error('fail'))).catch(() => {});

// Circuit should be open
expect(breaker.getState()).toBe(CircuitState.OPEN);

// Wait for timeout
await new Promise(resolve => setTimeout(resolve, 1100));

// Circuit should test recovery
expect(breaker.isAvailable()).toBe(true);
```

## See Also

- [Error Handling Guide](./ERROR-HANDLING.md)
- [Production Deployment Guide](./PRODUCTION.md)
- [Monitoring and Observability](./MONITORING.md)
- [Examples](../examples/retry-and-resilience.ts)
