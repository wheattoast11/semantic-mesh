// Test suite for retry logic and circuit breaker functionality
import {
  withRetry,
  retryable,
  RetryError,
  isRetryableError,
  shouldRetryImmediately,
  DEFAULT_RETRY_POLICY,
  AGGRESSIVE_RETRY_POLICY,
  CircuitBreaker,
  CircuitState,
  CircuitOpenError,
  CircuitBreakerRegistry,
  DEFAULT_CIRCUIT_CONFIG,
} from '../src/index.js';

describe('Retry Logic', () => {
  describe('withRetry', () => {
    it('should succeed on first attempt', async () => {
      let attempts = 0;
      const result = await withRetry(async () => {
        attempts++;
        return 'success';
      }, DEFAULT_RETRY_POLICY);

      expect(result).toBe('success');
      expect(attempts).toBe(1);
    });

    it('should retry on transient failure', async () => {
      let attempts = 0;
      const result = await withRetry(async () => {
        attempts++;
        if (attempts < 3) {
          throw new Error('network timeout');
        }
        return 'success';
      }, DEFAULT_RETRY_POLICY);

      expect(result).toBe('success');
      expect(attempts).toBe(3);
    });

    it('should throw RetryError after exhausting retries', async () => {
      let attempts = 0;
      await expect(
        withRetry(async () => {
          attempts++;
          throw new Error('network timeout');
        }, { ...DEFAULT_RETRY_POLICY, maxRetries: 2 })
      ).rejects.toThrow(RetryError);

      expect(attempts).toBe(3); // Initial + 2 retries
    });

    it('should respect retryableErrors predicate', async () => {
      let attempts = 0;
      const nonRetryableError = new Error('Non-retryable error');

      await expect(
        withRetry(async () => {
          attempts++;
          throw nonRetryableError;
        }, {
          maxRetries: 3,
          initialBackoffMs: 100,
          maxBackoffMs: 10000,
          retryableErrors: (error) => {
            const shouldRetry = error.message.includes('should-retry');
            return shouldRetry;
          },
        })
      ).rejects.toThrow('Non-retryable error');

      expect(attempts).toBe(1); // Should not retry
    });

    it('should call onRetry callback', async () => {
      const retries: number[] = [];
      let attempts = 0;

      await withRetry(async () => {
        attempts++;
        if (attempts < 3) {
          throw new Error('network timeout');
        }
        return 'success';
      }, {
        ...DEFAULT_RETRY_POLICY,
        onRetry: (error, attempt, delayMs) => {
          retries.push(attempt);
        },
      });

      expect(retries).toEqual([1, 2]);
    });

    it('should implement exponential backoff', async () => {
      const delays: number[] = [];
      let attempts = 0;

      await withRetry(async () => {
        attempts++;
        if (attempts < 4) {
          throw new Error('network timeout');
        }
        return 'success';
      }, {
        maxRetries: 3,
        initialBackoffMs: 100,
        maxBackoffMs: 10000,
        backoffMultiplier: 2,
        jitterFactor: 0,
        retryableErrors: () => true,
        onRetry: (error, attempt, delayMs) => {
          delays.push(delayMs);
        },
      });

      // Should be approximately 100, 200, 400 (without jitter)
      expect(delays[0]).toBeGreaterThanOrEqual(95);
      expect(delays[0]).toBeLessThanOrEqual(105);
      expect(delays[1]).toBeGreaterThanOrEqual(195);
      expect(delays[1]).toBeLessThanOrEqual(205);
      expect(delays[2]).toBeGreaterThanOrEqual(395);
      expect(delays[2]).toBeLessThanOrEqual(405);
    });
  });

  describe('retryable', () => {
    it('should create retryable function', async () => {
      let attempts = 0;
      const func = retryable(async (value: string) => {
        attempts++;
        if (attempts < 2) {
          throw new Error('network timeout');
        }
        return `Result: ${value}`;
      }, DEFAULT_RETRY_POLICY);

      const result = await func('test');
      expect(result).toBe('Result: test');
      expect(attempts).toBe(2);
    });
  });

  describe('isRetryableError', () => {
    it('should identify network errors', () => {
      expect(isRetryableError(new Error('fetch failed'))).toBe(true);
      expect(isRetryableError(new Error('network timeout'))).toBe(true);
      expect(isRetryableError(new Error('ECONNRESET'))).toBe(true);
    });

    it('should identify transient API errors', () => {
      expect(isRetryableError(new Error('503 Service Unavailable'))).toBe(true);
      expect(isRetryableError(new Error('rate limit exceeded'))).toBe(true);
    });

    it('should identify database errors', () => {
      expect(isRetryableError(new Error('deadlock detected'))).toBe(true);
      expect(isRetryableError(new Error('lock timeout'))).toBe(true);
    });

    it('should not retry permanent errors', () => {
      expect(isRetryableError(new Error('Invalid input'))).toBe(false);
      expect(isRetryableError(new Error('Unauthorized'))).toBe(false);
    });
  });

  describe('shouldRetryImmediately', () => {
    it('should identify immediate retry conditions', () => {
      expect(shouldRetryImmediately(new Error('deadlock'))).toBe(true);
      expect(shouldRetryImmediately(new Error('task already claimed'))).toBe(true);
    });
  });
});

describe('Circuit Breaker', () => {
  describe('Basic functionality', () => {
    it('should start in CLOSED state', () => {
      const breaker = new CircuitBreaker('test', DEFAULT_CIRCUIT_CONFIG);
      expect(breaker.getState()).toBe(CircuitState.CLOSED);
    });

    it('should execute function when CLOSED', async () => {
      const breaker = new CircuitBreaker('test', DEFAULT_CIRCUIT_CONFIG);
      const result = await breaker.execute(async () => 'success');
      expect(result).toBe('success');
    });

    it('should open after threshold failures', async () => {
      const breaker = new CircuitBreaker('test', {
        failureThreshold: 2,
        successThreshold: 1,
        timeoutMs: 1000,
      });

      // Trigger failures
      await breaker.execute(() => Promise.reject(new Error('fail'))).catch(() => {});
      await breaker.execute(() => Promise.reject(new Error('fail'))).catch(() => {});

      expect(breaker.getState()).toBe(CircuitState.OPEN);
    });

    it('should reject requests when OPEN', async () => {
      const breaker = new CircuitBreaker('test', {
        failureThreshold: 1,
        successThreshold: 1,
        timeoutMs: 5000,
      });

      // Open circuit
      await breaker.execute(() => Promise.reject(new Error('fail'))).catch(() => {});

      // Should reject immediately
      await expect(
        breaker.execute(() => Promise.resolve('success'))
      ).rejects.toThrow(CircuitOpenError);
    });

    it('should transition to HALF_OPEN after timeout', async () => {
      const breaker = new CircuitBreaker('test', {
        failureThreshold: 1,
        successThreshold: 1,
        timeoutMs: 100,
      });

      // Open circuit
      await breaker.execute(() => Promise.reject(new Error('fail'))).catch(() => {});
      expect(breaker.getState()).toBe(CircuitState.OPEN);

      // Wait for timeout
      await new Promise(resolve => setTimeout(resolve, 150));

      // Next call should test recovery
      expect(breaker.isAvailable()).toBe(true);
    });

    it('should close after successful recovery', async () => {
      const breaker = new CircuitBreaker('test', {
        failureThreshold: 1,
        successThreshold: 2,
        timeoutMs: 100,
      });

      // Open circuit
      await breaker.execute(() => Promise.reject(new Error('fail'))).catch(() => {});

      // Wait for timeout
      await new Promise(resolve => setTimeout(resolve, 150));

      // Successful recoveries
      await breaker.execute(() => Promise.resolve('success'));
      await breaker.execute(() => Promise.resolve('success'));

      expect(breaker.getState()).toBe(CircuitState.CLOSED);
    });

    it('should reopen on failure in HALF_OPEN', async () => {
      const breaker = new CircuitBreaker('test', {
        failureThreshold: 1,
        successThreshold: 1,
        timeoutMs: 100,
      });

      // Open circuit
      await breaker.execute(() => Promise.reject(new Error('fail'))).catch(() => {});

      // Wait for timeout
      await new Promise(resolve => setTimeout(resolve, 150));

      // Fail during recovery
      await breaker.execute(() => Promise.reject(new Error('fail'))).catch(() => {});

      expect(breaker.getState()).toBe(CircuitState.OPEN);
    });
  });

  describe('Metrics', () => {
    it('should track failures and successes', async () => {
      const breaker = new CircuitBreaker('test', DEFAULT_CIRCUIT_CONFIG);

      await breaker.execute(() => Promise.resolve('success'));
      await breaker.execute(() => Promise.reject(new Error('fail'))).catch(() => {});

      const metrics = breaker.getMetrics();
      expect(metrics.successCount).toBe(1);
      expect(metrics.failureCount).toBe(1);
      expect(metrics.totalRequests).toBe(2);
    });

    it('should track state transitions', async () => {
      let transitions: Array<[CircuitState, CircuitState]> = [];

      const breaker = new CircuitBreaker('test', {
        failureThreshold: 1,
        successThreshold: 1,
        timeoutMs: 100,
        onStateChange: (oldState, newState) => {
          transitions.push([oldState, newState]);
        },
      });

      // Open circuit
      await breaker.execute(() => Promise.reject(new Error('fail'))).catch(() => {});

      // Wait and recover
      await new Promise(resolve => setTimeout(resolve, 150));
      await breaker.execute(() => Promise.resolve('success'));

      expect(transitions).toContainEqual([CircuitState.CLOSED, CircuitState.OPEN]);
      expect(transitions).toContainEqual([CircuitState.OPEN, CircuitState.HALF_OPEN]);
      expect(transitions).toContainEqual([CircuitState.HALF_OPEN, CircuitState.CLOSED]);
    });
  });

  describe('Window-based failure tracking', () => {
    it('should track failures within time window', async () => {
      const breaker = new CircuitBreaker('test', {
        failureThreshold: 3,
        successThreshold: 1,
        timeoutMs: 1000,
        windowMs: 500,
      });

      // First failure
      await breaker.execute(() => Promise.reject(new Error('fail'))).catch(() => {});

      // Wait for window to expire
      await new Promise(resolve => setTimeout(resolve, 600));

      // Two more failures (old failure outside window)
      await breaker.execute(() => Promise.reject(new Error('fail'))).catch(() => {});
      await breaker.execute(() => Promise.reject(new Error('fail'))).catch(() => {});

      // Should still be closed (only 2 failures in window)
      expect(breaker.getState()).toBe(CircuitState.CLOSED);
    });
  });
});

describe('CircuitBreakerRegistry', () => {
  it('should create and retrieve breakers', () => {
    const registry = new CircuitBreakerRegistry();
    const breaker1 = registry.getOrCreate('service1', DEFAULT_CIRCUIT_CONFIG);
    const breaker2 = registry.getOrCreate('service1', DEFAULT_CIRCUIT_CONFIG);

    expect(breaker1).toBe(breaker2); // Same instance
  });

  it('should get all metrics', async () => {
    const registry = new CircuitBreakerRegistry();
    const breaker1 = registry.getOrCreate('service1', DEFAULT_CIRCUIT_CONFIG);
    const breaker2 = registry.getOrCreate('service2', DEFAULT_CIRCUIT_CONFIG);

    await breaker1.execute(() => Promise.resolve('success'));
    await breaker2.execute(() => Promise.resolve('success'));

    const metrics = registry.getAllMetrics();
    expect(metrics.size).toBe(2);
    expect(metrics.get('service1')?.successCount).toBe(1);
    expect(metrics.get('service2')?.successCount).toBe(1);
  });

  it('should reset all breakers', async () => {
    const registry = new CircuitBreakerRegistry();
    const breaker = registry.getOrCreate('service1', {
      failureThreshold: 1,
      successThreshold: 1,
      timeoutMs: 1000,
    });

    // Open circuit
    await breaker.execute(() => Promise.reject(new Error('fail'))).catch(() => {});
    expect(breaker.getState()).toBe(CircuitState.OPEN);

    // Reset
    registry.resetAll();
    expect(breaker.getState()).toBe(CircuitState.CLOSED);
  });
});

describe('Integration: Retry + Circuit Breaker', () => {
  it('should retry when circuit is closed', async () => {
    const breaker = new CircuitBreaker('test', DEFAULT_CIRCUIT_CONFIG);
    let attempts = 0;

    const result = await withRetry(
      () => breaker.execute(async () => {
        attempts++;
        if (attempts < 3) {
          throw new Error('network timeout');
        }
        return 'success';
      }),
      DEFAULT_RETRY_POLICY
    );

    expect(result).toBe('success');
    expect(attempts).toBe(3);
  });

  it('should fail fast when circuit is open', async () => {
    const breaker = new CircuitBreaker('test', {
      failureThreshold: 1,
      successThreshold: 1,
      timeoutMs: 5000,
    });

    // Open circuit
    await breaker.execute(() => Promise.reject(new Error('fail'))).catch(() => {});

    // Retry should fail immediately
    let attempts = 0;
    await expect(
      withRetry(
        () => breaker.execute(async () => {
          attempts++;
          return 'success';
        }),
        DEFAULT_RETRY_POLICY
      )
    ).rejects.toThrow(CircuitOpenError);

    expect(attempts).toBe(0); // Should not execute
  });
});
