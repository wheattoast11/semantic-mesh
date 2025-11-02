// Production circuit breaker implementation for external API resilience
// Prevents cascading failures and enables graceful degradation

/**
 * Circuit breaker states
 */
export enum CircuitState {
  /** Circuit is closed, requests flow normally */
  CLOSED = 'CLOSED',
  /** Circuit is open, requests are rejected immediately */
  OPEN = 'OPEN',
  /** Circuit is testing if service has recovered */
  HALF_OPEN = 'HALF_OPEN',
}

/**
 * Circuit breaker configuration
 */
export interface CircuitBreakerConfig {
  /** Number of consecutive failures before opening circuit */
  failureThreshold: number;
  /** Number of consecutive successes in HALF_OPEN to close circuit */
  successThreshold: number;
  /** Time in ms to wait before attempting recovery (OPEN -> HALF_OPEN) */
  timeoutMs: number;
  /** Time window in ms for tracking failure rate (0 = count consecutive only) */
  windowMs?: number;
  /** Optional callback when circuit state changes */
  onStateChange?: (oldState: CircuitState, newState: CircuitState) => void;
  /** Optional callback when request is rejected */
  onReject?: (error: CircuitOpenError) => void;
  /** Optional callback for monitoring */
  onMetrics?: (metrics: CircuitMetrics) => void;
}

/**
 * Circuit breaker metrics
 */
export interface CircuitMetrics {
  state: CircuitState;
  failureCount: number;
  successCount: number;
  totalRequests: number;
  lastFailureTime: Date | null;
  lastSuccessTime: Date | null;
  openedAt: Date | null;
  halfOpenedAt: Date | null;
}

/**
 * Error thrown when circuit is open
 */
export class CircuitOpenError extends Error {
  constructor(
    message: string = 'Circuit breaker is OPEN',
    public readonly metrics: CircuitMetrics
  ) {
    super(message);
    this.name = 'CircuitOpenError';
  }
}

/**
 * Production-ready circuit breaker for external API calls
 *
 * Protects system from cascading failures by failing fast when
 * a dependency is unhealthy. Automatically tests for recovery.
 */
export class CircuitBreaker {
  private state: CircuitState = CircuitState.CLOSED;
  private failureCount: number = 0;
  private successCount: number = 0;
  private totalRequests: number = 0;
  private lastFailureTime: Date | null = null;
  private lastSuccessTime: Date | null = null;
  private openedAt: Date | null = null;
  private halfOpenedAt: Date | null = null;
  private nextAttemptAt: number = 0;
  private failures: Array<{ timestamp: number }> = [];

  constructor(
    private readonly name: string,
    private readonly config: CircuitBreakerConfig
  ) {
    // Validate configuration
    if (config.failureThreshold < 1) {
      throw new Error('failureThreshold must be >= 1');
    }
    if (config.successThreshold < 1) {
      throw new Error('successThreshold must be >= 1');
    }
    if (config.timeoutMs < 0) {
      throw new Error('timeoutMs must be >= 0');
    }
  }

  /**
   * Execute a function with circuit breaker protection
   *
   * @param fn - Async function to execute
   * @returns Promise resolving to function result
   * @throws CircuitOpenError if circuit is open
   * @throws Original error if function fails
   */
  async execute<T>(fn: () => Promise<T>): Promise<T> {
    // Check if circuit allows request
    this.beforeRequest();

    this.totalRequests++;

    try {
      const result = await fn();
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure(error instanceof Error ? error : new Error(String(error)));
      throw error;
    }
  }

  /**
   * Check circuit state before request
   * @throws CircuitOpenError if circuit is open and timeout not elapsed
   */
  private beforeRequest(): void {
    const now = Date.now();

    switch (this.state) {
      case CircuitState.CLOSED:
        // Circuit is closed, allow request
        return;

      case CircuitState.OPEN:
        // Check if timeout has elapsed
        if (now < this.nextAttemptAt) {
          const metrics = this.getMetrics();
          const error = new CircuitOpenError(
            `Circuit breaker '${this.name}' is OPEN. Next attempt in ${Math.ceil((this.nextAttemptAt - now) / 1000)}s`,
            metrics
          );
          if (this.config.onReject) {
            this.config.onReject(error);
          }
          throw error;
        }
        // Timeout elapsed, transition to HALF_OPEN
        this.transitionTo(CircuitState.HALF_OPEN);
        return;

      case CircuitState.HALF_OPEN:
        // Allow request to test if service recovered
        return;
    }
  }

  /**
   * Handle successful request
   */
  private onSuccess(): void {
    this.lastSuccessTime = new Date();
    this.successCount++;

    switch (this.state) {
      case CircuitState.CLOSED:
        // Reset failure count on success
        this.failureCount = 0;
        this.failures = [];
        break;

      case CircuitState.HALF_OPEN:
        // Check if we've had enough successes to close circuit
        if (this.successCount >= this.config.successThreshold) {
          this.transitionTo(CircuitState.CLOSED);
          this.failureCount = 0;
          this.successCount = 0;
          this.failures = [];
        }
        break;

      case CircuitState.OPEN:
        // Should not reach here, but handle gracefully
        console.warn(`Unexpected success in OPEN state for circuit '${this.name}'`);
        break;
    }

    this.emitMetrics();
  }

  /**
   * Handle failed request
   */
  private onFailure(error: Error): void {
    this.lastFailureTime = new Date();
    this.failureCount++;

    const now = Date.now();
    this.failures.push({ timestamp: now });

    // Clean old failures outside window
    if (this.config.windowMs) {
      const cutoff = now - this.config.windowMs;
      this.failures = this.failures.filter(f => f.timestamp > cutoff);
    }

    switch (this.state) {
      case CircuitState.CLOSED:
        // Check if we should open circuit
        const effectiveFailureCount = this.config.windowMs
          ? this.failures.length
          : this.failureCount;

        if (effectiveFailureCount >= this.config.failureThreshold) {
          this.transitionTo(CircuitState.OPEN);
          this.nextAttemptAt = now + this.config.timeoutMs;
        }
        break;

      case CircuitState.HALF_OPEN:
        // Any failure in HALF_OPEN reopens circuit
        this.transitionTo(CircuitState.OPEN);
        this.nextAttemptAt = now + this.config.timeoutMs;
        this.successCount = 0;
        break;

      case CircuitState.OPEN:
        // Already open, extend timeout if needed
        this.nextAttemptAt = Math.max(this.nextAttemptAt, now + this.config.timeoutMs);
        break;
    }

    this.emitMetrics();
  }

  /**
   * Transition to a new circuit state
   */
  private transitionTo(newState: CircuitState): void {
    const oldState = this.state;

    if (oldState === newState) {
      return;
    }

    this.state = newState;

    // Track state transition timestamps
    if (newState === CircuitState.OPEN) {
      this.openedAt = new Date();
      this.halfOpenedAt = null;
    } else if (newState === CircuitState.HALF_OPEN) {
      this.halfOpenedAt = new Date();
    } else if (newState === CircuitState.CLOSED) {
      this.openedAt = null;
      this.halfOpenedAt = null;
    }

    console.log(
      `Circuit breaker '${this.name}' transitioned: ${oldState} -> ${newState}`
    );

    if (this.config.onStateChange) {
      this.config.onStateChange(oldState, newState);
    }
  }

  /**
   * Get current circuit metrics
   */
  getMetrics(): CircuitMetrics {
    return {
      state: this.state,
      failureCount: this.failureCount,
      successCount: this.successCount,
      totalRequests: this.totalRequests,
      lastFailureTime: this.lastFailureTime,
      lastSuccessTime: this.lastSuccessTime,
      openedAt: this.openedAt,
      halfOpenedAt: this.halfOpenedAt,
    };
  }

  /**
   * Emit metrics to callback if configured
   */
  private emitMetrics(): void {
    if (this.config.onMetrics) {
      this.config.onMetrics(this.getMetrics());
    }
  }

  /**
   * Get current state
   */
  getState(): CircuitState {
    return this.state;
  }

  /**
   * Manually reset circuit breaker to CLOSED state
   * Use with caution - typically for testing or manual intervention
   */
  reset(): void {
    this.transitionTo(CircuitState.CLOSED);
    this.failureCount = 0;
    this.successCount = 0;
    this.totalRequests = 0;
    this.failures = [];
    this.lastFailureTime = null;
    this.lastSuccessTime = null;
    this.nextAttemptAt = 0;
    console.log(`Circuit breaker '${this.name}' manually reset`);
  }

  /**
   * Check if circuit is accepting requests
   */
  isAvailable(): boolean {
    if (this.state === CircuitState.CLOSED || this.state === CircuitState.HALF_OPEN) {
      return true;
    }
    if (this.state === CircuitState.OPEN) {
      return Date.now() >= this.nextAttemptAt;
    }
    return false;
  }
}

/**
 * Registry for managing multiple circuit breakers
 */
export class CircuitBreakerRegistry {
  private breakers = new Map<string, CircuitBreaker>();

  /**
   * Get or create a circuit breaker
   */
  getOrCreate(name: string, config: CircuitBreakerConfig): CircuitBreaker {
    if (!this.breakers.has(name)) {
      this.breakers.set(name, new CircuitBreaker(name, config));
    }
    return this.breakers.get(name)!;
  }

  /**
   * Get circuit breaker by name
   */
  get(name: string): CircuitBreaker | undefined {
    return this.breakers.get(name);
  }

  /**
   * Get all circuit breaker metrics
   */
  getAllMetrics(): Map<string, CircuitMetrics> {
    const metrics = new Map<string, CircuitMetrics>();
    for (const [name, breaker] of this.breakers) {
      metrics.set(name, breaker.getMetrics());
    }
    return metrics;
  }

  /**
   * Reset all circuit breakers
   */
  resetAll(): void {
    for (const breaker of this.breakers.values()) {
      breaker.reset();
    }
  }
}

/**
 * Default circuit breaker configurations
 */
export const DEFAULT_CIRCUIT_CONFIG: CircuitBreakerConfig = {
  failureThreshold: 5,
  successThreshold: 2,
  timeoutMs: 60000, // 1 minute
};

export const AGGRESSIVE_CIRCUIT_CONFIG: CircuitBreakerConfig = {
  failureThreshold: 3,
  successThreshold: 3,
  timeoutMs: 30000, // 30 seconds
};

export const CONSERVATIVE_CIRCUIT_CONFIG: CircuitBreakerConfig = {
  failureThreshold: 10,
  successThreshold: 5,
  timeoutMs: 120000, // 2 minutes
};
