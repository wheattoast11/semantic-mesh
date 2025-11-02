// Rate limiting for LLM API calls
import { v4 as uuidv4 } from 'uuid';

/**
 * Rate limit configuration
 */
export interface RateLimitConfig {
  tokensPerMinute?: number;
  requestsPerMinute?: number;
  tokensPerHour?: number;
  requestsPerHour?: number;
  tokensPerDay?: number;
  requestsPerDay?: number;
}

/**
 * Rate limit status
 */
export interface RateLimitStatus {
  allowed: boolean;
  reason?: string;
  current: {
    tokens_per_minute: number;
    requests_per_minute: number;
    tokens_per_hour: number;
    requests_per_hour: number;
    tokens_per_day: number;
    requests_per_day: number;
  };
  limits: RateLimitConfig;
  resetAt: {
    minute: Date;
    hour: Date;
    day: Date;
  };
}

/**
 * Request in queue
 */
interface QueuedRequest {
  id: string;
  tokens: number;
  resolve: () => void;
  reject: (error: Error) => void;
  enqueuedAt: Date;
  timeout?: NodeJS.Timeout;
}

/**
 * Usage window for tracking
 */
interface UsageWindow {
  tokens: number;
  requests: number;
  startTime: Date;
}

/**
 * Rate limiter using sliding window algorithm
 */
export class RateLimiter {
  private config: Required<RateLimitConfig>;
  private minuteWindow: UsageWindow;
  private hourWindow: UsageWindow;
  private dayWindow: UsageWindow;
  private queue: QueuedRequest[] = [];
  private processing: boolean = false;

  constructor(config: RateLimitConfig) {
    // Set defaults to very high values if not specified
    this.config = {
      tokensPerMinute: config.tokensPerMinute || Infinity,
      requestsPerMinute: config.requestsPerMinute || Infinity,
      tokensPerHour: config.tokensPerHour || Infinity,
      requestsPerHour: config.requestsPerHour || Infinity,
      tokensPerDay: config.tokensPerDay || Infinity,
      requestsPerDay: config.requestsPerDay || Infinity,
    };

    const now = new Date();
    this.minuteWindow = { tokens: 0, requests: 0, startTime: now };
    this.hourWindow = { tokens: 0, requests: 0, startTime: now };
    this.dayWindow = { tokens: 0, requests: 0, startTime: now };

    // Start background processing
    this.startProcessing();
  }

  /**
   * Check if request is allowed under current limits
   */
  check(tokens: number): RateLimitStatus {
    this.resetWindowsIfNeeded();

    const status: RateLimitStatus = {
      allowed: true,
      current: {
        tokens_per_minute: this.minuteWindow.tokens,
        requests_per_minute: this.minuteWindow.requests,
        tokens_per_hour: this.hourWindow.tokens,
        requests_per_hour: this.hourWindow.requests,
        tokens_per_day: this.dayWindow.tokens,
        requests_per_day: this.dayWindow.requests,
      },
      limits: this.config,
      resetAt: {
        minute: new Date(this.minuteWindow.startTime.getTime() + 60000),
        hour: new Date(this.hourWindow.startTime.getTime() + 3600000),
        day: new Date(this.dayWindow.startTime.getTime() + 86400000),
      },
    };

    // Check minute limits
    if (
      this.minuteWindow.tokens + tokens > this.config.tokensPerMinute ||
      this.minuteWindow.requests + 1 > this.config.requestsPerMinute
    ) {
      status.allowed = false;
      status.reason = 'Minute rate limit exceeded';
      return status;
    }

    // Check hour limits
    if (
      this.hourWindow.tokens + tokens > this.config.tokensPerHour ||
      this.hourWindow.requests + 1 > this.config.requestsPerHour
    ) {
      status.allowed = false;
      status.reason = 'Hour rate limit exceeded';
      return status;
    }

    // Check day limits
    if (
      this.dayWindow.tokens + tokens > this.config.tokensPerDay ||
      this.dayWindow.requests + 1 > this.config.requestsPerDay
    ) {
      status.allowed = false;
      status.reason = 'Day rate limit exceeded';
      return status;
    }

    return status;
  }

  /**
   * Acquire permission to make a request
   * Returns immediately if allowed, or queues and waits if rate limited
   */
  async acquire(tokens: number, timeoutMs: number = 60000): Promise<void> {
    const status = this.check(tokens);

    if (status.allowed) {
      this.recordUsage(tokens);
      return;
    }

    // Queue the request
    return new Promise((resolve, reject) => {
      const request: QueuedRequest = {
        id: uuidv4(),
        tokens,
        resolve,
        reject,
        enqueuedAt: new Date(),
      };

      // Set timeout
      if (timeoutMs > 0) {
        request.timeout = setTimeout(() => {
          this.removeFromQueue(request.id);
          reject(new RateLimitError(`Rate limit timeout after ${timeoutMs}ms`, status));
        }, timeoutMs);
      }

      this.queue.push(request);
    });
  }

  /**
   * Record usage for a request
   */
  private recordUsage(tokens: number): void {
    this.resetWindowsIfNeeded();

    this.minuteWindow.tokens += tokens;
    this.minuteWindow.requests += 1;

    this.hourWindow.tokens += tokens;
    this.hourWindow.requests += 1;

    this.dayWindow.tokens += tokens;
    this.dayWindow.requests += 1;
  }

  /**
   * Reset windows that have expired
   */
  private resetWindowsIfNeeded(): void {
    const now = new Date();

    // Reset minute window
    if (now.getTime() - this.minuteWindow.startTime.getTime() >= 60000) {
      this.minuteWindow = { tokens: 0, requests: 0, startTime: now };
    }

    // Reset hour window
    if (now.getTime() - this.hourWindow.startTime.getTime() >= 3600000) {
      this.hourWindow = { tokens: 0, requests: 0, startTime: now };
    }

    // Reset day window
    if (now.getTime() - this.dayWindow.startTime.getTime() >= 86400000) {
      this.dayWindow = { tokens: 0, requests: 0, startTime: now };
    }
  }

  /**
   * Remove request from queue
   */
  private removeFromQueue(id: string): void {
    const index = this.queue.findIndex(r => r.id === id);
    if (index > -1) {
      const request = this.queue[index];
      if (request.timeout) {
        clearTimeout(request.timeout);
      }
      this.queue.splice(index, 1);
    }
  }

  /**
   * Process queued requests
   */
  private async processQueue(): Promise<void> {
    if (this.processing || this.queue.length === 0) {
      return;
    }

    this.processing = true;

    while (this.queue.length > 0) {
      const request = this.queue[0];
      const status = this.check(request.tokens);

      if (status.allowed) {
        this.recordUsage(request.tokens);
        this.queue.shift();
        if (request.timeout) {
          clearTimeout(request.timeout);
        }
        request.resolve();
      } else {
        // Wait until next window reset
        const now = Date.now();
        const waitTime = Math.min(
          status.resetAt.minute.getTime() - now,
          status.resetAt.hour.getTime() - now,
          status.resetAt.day.getTime() - now
        );

        if (waitTime > 0) {
          await new Promise(resolve => setTimeout(resolve, Math.min(waitTime, 1000)));
        }
      }
    }

    this.processing = false;
  }

  /**
   * Start background processing of queue
   */
  private startProcessing(): void {
    setInterval(() => {
      this.processQueue().catch(error => {
        console.error('Error processing rate limit queue:', error);
      });
    }, 100); // Check every 100ms
  }

  /**
   * Get current status
   */
  getStatus(): RateLimitStatus {
    return this.check(0);
  }

  /**
   * Get queue length
   */
  getQueueLength(): number {
    return this.queue.length;
  }

  /**
   * Get queue wait time estimate
   */
  getEstimatedWaitTime(): number {
    if (this.queue.length === 0) {
      return 0;
    }

    const status = this.getStatus();
    const now = Date.now();

    return Math.min(
      status.resetAt.minute.getTime() - now,
      status.resetAt.hour.getTime() - now,
      status.resetAt.day.getTime() - now
    );
  }
}

/**
 * Rate limit error
 */
export class RateLimitError extends Error {
  constructor(message: string, public status: RateLimitStatus) {
    super(message);
    this.name = 'RateLimitError';
  }
}

/**
 * Multi-entity rate limiter
 * Tracks separate limits for different entities (agents, tasks, system)
 */
export class MultiEntityRateLimiter {
  private limiters: Map<string, RateLimiter> = new Map();
  private defaultConfig: RateLimitConfig;

  constructor(defaultConfig: RateLimitConfig) {
    this.defaultConfig = defaultConfig;
  }

  /**
   * Get or create rate limiter for entity
   */
  private getLimiter(entityId: string): RateLimiter {
    if (!this.limiters.has(entityId)) {
      this.limiters.set(entityId, new RateLimiter(this.defaultConfig));
    }
    return this.limiters.get(entityId)!;
  }

  /**
   * Set custom config for specific entity
   */
  setEntityConfig(entityId: string, config: RateLimitConfig): void {
    this.limiters.set(entityId, new RateLimiter(config));
  }

  /**
   * Check rate limit for entity
   */
  check(entityId: string, tokens: number): RateLimitStatus {
    return this.getLimiter(entityId).check(tokens);
  }

  /**
   * Acquire permission for entity
   */
  async acquire(entityId: string, tokens: number, timeoutMs?: number): Promise<void> {
    return this.getLimiter(entityId).acquire(tokens, timeoutMs);
  }

  /**
   * Get status for entity
   */
  getStatus(entityId: string): RateLimitStatus {
    return this.getLimiter(entityId).getStatus();
  }

  /**
   * Get all entity statuses
   */
  getAllStatuses(): Record<string, RateLimitStatus> {
    const statuses: Record<string, RateLimitStatus> = {};
    this.limiters.forEach((limiter, entityId) => {
      statuses[entityId] = limiter.getStatus();
    });
    return statuses;
  }
}
